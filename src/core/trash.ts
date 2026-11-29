import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  allFolders,
  deleteFolderRow,
  deleteItemRow,
  getFolderById,
  getFolderByPathInsensitive,
  getItemById,
  listItems,
  rebuildFts,
  rewriteFolderPaths,
  rewriteItemPaths,
  updateFolderRow,
  updateItemRow,
} from '../db/repos.js';
import { AppError, type CoreContext } from '../types.js';
import {
  exists,
  readJsonFile,
  removeWithRetry,
  safeJoin,
  slugify,
  uniqueFilePath,
} from './paths.js';
import { analysisDir, sidecarPath, writeSidecar } from './items.js';

interface TrashMeta {
  kind: 'item' | 'folder';
  id: string;
  /** Human-readable label shown in the Settings trash list. */
  name: string;
  originalPath: string;
  trashedAt: string;
  [key: string]: unknown;
}

async function trashEntry(ctx: CoreContext, meta: TrashMeta): Promise<string> {
  const dir = safeJoin(ctx.config.trashDir, `${Date.now()}-${slugify(meta.id).slice(0, 40)}`);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  return dir;
}

async function findMeta(
  ctx: CoreContext,
  kind: TrashMeta['kind'],
  id: string,
): Promise<{ dir: string; meta: TrashMeta } | null> {
  const entries = await fs.readdir(ctx.config.trashDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = safeJoin(ctx.config.trashDir, entry.name);
    const meta = await readJsonFile<TrashMeta>(path.join(dir, 'meta.json'));
    if (meta?.kind === kind && meta.id === id) return { dir, meta };
  }
  return null;
}

async function moveIfExists(source: string, destination: string): Promise<void> {
  if (await exists(source)) await fs.rename(source, await uniqueFilePath(destination));
}

export async function trashItem(ctx: CoreContext, id: string): Promise<void> {
  const item = getItemById(ctx.db, id);
  if (!item) throw new AppError('NOT_FOUND', 404, `Item '${id}' not found.`);
  if (item.trashed) throw new AppError('CONFLICT', 409, 'This item is already in the trash.');
  const dir = await trashEntry(ctx, {
    kind: 'item',
    id,
    name: item.title || (item.filePath ? path.basename(item.filePath) : id),
    originalPath: item.filePath ?? '',
    trashedAt: new Date().toISOString(),
  });
  if (item.filePath) {
    const file = safeJoin(ctx.config.homeDir, item.filePath);
    await moveIfExists(file, path.join(dir, path.basename(file)));
    await moveIfExists(
      safeJoin(ctx.config.homeDir, sidecarPath(item.filePath)),
      path.join(dir, path.basename(sidecarPath(item.filePath))),
    );
    await moveIfExists(
      safeJoin(ctx.config.homeDir, analysisDir(item.filePath)),
      path.join(dir, path.basename(analysisDir(item.filePath))),
    );
  }
  updateItemRow(ctx.db, id, { trashed: true });
  ctx.events.emit('item.deleted', { id });
}

export async function restoreItem(ctx: CoreContext, id: string): Promise<void> {
  const found = await findMeta(ctx, 'item', id);
  if (!found) throw new AppError('NOT_FOUND', 404, `Trashed item '${id}' not found.`);
  const item = getItemById(ctx.db, id);
  if (!item) throw new AppError('NOT_FOUND', 404, `Item '${id}' no longer exists.`);
  const original = found.meta.originalPath as string;
  if (original) {
    const destinationDir = path.dirname(safeJoin(ctx.config.homeDir, original));
    await fs.mkdir(destinationDir, { recursive: true });
    for (const entry of await fs.readdir(found.dir)) {
      if (entry === 'meta.json') continue;
      const target = await uniqueFilePath(path.join(destinationDir, entry));
      await fs.rename(path.join(found.dir, entry), target);
      if (entry === path.basename(original)) {
        updateItemRow(ctx.db, id, { filePath: path.relative(ctx.config.homeDir, target) });
      }
    }
    const updated = getItemById(ctx.db, id);
    if (updated) await writeSidecar(ctx, updated);
  }
  updateItemRow(ctx.db, id, { trashed: false });
  await removeWithRetry(found.dir, true);
  ctx.events.emit('item.updated', { id, status: item.status });
}

export async function permanentDeleteItem(ctx: CoreContext, id: string): Promise<void> {
  const found = await findMeta(ctx, 'item', id);
  if (found) await removeWithRetry(found.dir, true);
  deleteItemRow(ctx.db, id);
  ctx.events.emit('item.deleted', { id });
}

export async function trashFolder(ctx: CoreContext, id: string): Promise<void> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw new AppError('NOT_FOUND', 404, `Folder '${id}' not found.`);
  const dir = await trashEntry(ctx, {
    kind: 'folder',
    id,
    name: folder.name,
    originalPath: folder.path,
    trashedAt: new Date().toISOString(),
    parentId: folder.parentId,
  });
  await fs.rename(safeJoin(ctx.config.libraryDir, folder.path), path.join(dir, folder.name));

  const affected = allFolders(ctx.db, true).filter(
    (candidate) => candidate.path === folder.path || candidate.path.startsWith(`${folder.path}/`),
  );
  const affectedIds = new Set(affected.map((candidate) => candidate.id));
  for (const candidate of affected) updateFolderRow(ctx.db, candidate.id, { trashed: true });
  for (const item of listItems(ctx.db, { includeTrashed: false, limit: 100000 })) {
    if (item.folderId && affectedIds.has(item.folderId))
      updateItemRow(ctx.db, item.id, { trashed: true });
  }
  ctx.events.emit('folder.changed', { id, path: folder.path });
}

/**
 * Find a free sibling when the original path was taken while the folder was in
 * the trash: "<name> (Restored)", then "<name> (Restored) 2", "3", …
 * Checks the filesystem and case-insensitive DB paths (Windows/macOS).
 */
async function restoredSiblingPath(
  ctx: CoreContext,
  originalPath: string,
): Promise<{ path: string; name: string }> {
  const segments = originalPath.split('/');
  const leaf = segments.pop() ?? '';
  const parent = segments.join('/');
  const candidates = [`${leaf} (Restored)`];
  for (let n = 2; n < 10000; n += 1) candidates.push(`${leaf} (Restored) ${n}`);
  for (const name of candidates) {
    const fullPath = parent ? `${parent}/${name}` : name;
    const onDisk = await exists(safeJoin(ctx.config.libraryDir, fullPath));
    const row = getFolderByPathInsensitive(ctx.db, fullPath);
    if (!onDisk && !(row && !row.trashed)) return { path: fullPath, name };
  }
  throw new AppError(
    'CONFLICT',
    409,
    `Could not find a free restored name for '${leaf}'. Rename or remove the conflicting folder and try again.`,
  );
}

export async function restoreFolder(ctx: CoreContext, id: string): Promise<void> {
  const found = await findMeta(ctx, 'folder', id);
  if (!found) throw new AppError('NOT_FOUND', 404, `Trashed folder '${id}' not found.`);
  const originalPath = found.meta.originalPath as string;
  const occupant = getFolderByPathInsensitive(ctx.db, originalPath);
  let targetPath = originalPath;
  let restoredName: string | null = null;
  if ((await exists(safeJoin(ctx.config.libraryDir, originalPath))) || (occupant && !occupant.trashed)) {
    const sibling = await restoredSiblingPath(ctx, originalPath);
    targetPath = sibling.path;
    restoredName = sibling.name;
  }
  const target = safeJoin(ctx.config.libraryDir, targetPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const entries = await fs.readdir(found.dir);
  const folderEntry = entries.find((entry) => entry !== 'meta.json');
  if (!folderEntry) throw new AppError('INTERNAL', 500, 'Trash entry is missing its folder.');
  await fs.rename(path.join(found.dir, folderEntry), target);

  const affected = allFolders(ctx.db, true).filter(
    (candidate) =>
      candidate.path === originalPath || candidate.path.startsWith(`${originalPath}/`),
  );
  const affectedIds = new Set(affected.map((candidate) => candidate.id));
  // One transaction: untrash rows, rename the colliding root, rewrite every
  // descendant path (and the files that live under those paths), then resync FTS.
  ctx.db.transaction(() => {
    for (const candidate of affected) updateFolderRow(ctx.db, candidate.id, { trashed: false });
    if (restoredName) {
      const root = affected.find((candidate) => candidate.path === originalPath);
      if (root) {
        updateFolderRow(ctx.db, root.id, { name: restoredName, slug: slugify(restoredName) });
      }
      rewriteFolderPaths(ctx.db, originalPath, targetPath);
      // Files moved with the directory; keep stored item/frame paths in sync.
      rewriteItemPaths(ctx.db, `library/${originalPath}`, `library/${targetPath}`);
      rebuildFts(ctx.db);
    }
    for (const item of listItems(ctx.db, { includeTrashed: true, limit: 100000 })) {
      if (item.folderId && affectedIds.has(item.folderId))
        updateItemRow(ctx.db, item.id, { trashed: false });
    }
  })();
  await removeWithRetry(found.dir, true);
  ctx.events.emit('folder.changed', { id, path: targetPath });
}

export async function permanentDeleteFolder(ctx: CoreContext, id: string): Promise<void> {
  const found = await findMeta(ctx, 'folder', id);
  if (found) await removeWithRetry(found.dir, true);
  const affected = allFolders(ctx.db, true).filter(
    (candidate) =>
      candidate.path === (found?.meta.originalPath as string) ||
      candidate.path.startsWith(`${found?.meta.originalPath as string}/`),
  );
  for (const candidate of affected) deleteFolderRow(ctx.db, candidate.id);
  ctx.events.emit('folder.changed', { id });
}

export async function listTrash(ctx: CoreContext): Promise<TrashMeta[]> {
  const entries = await fs.readdir(ctx.config.trashDir, { withFileTypes: true });
  const result: TrashMeta[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const meta = await readJsonFile<TrashMeta>(
      safeJoin(ctx.config.trashDir, entry.name, 'meta.json'),
    );
    if (meta) {
      // Older trash entries predate the `name` field; derive a label so the
      // Settings list never shows "undefined" and Restore stays discoverable.
      if (!meta.name) {
        const original = typeof meta.originalPath === 'string' ? meta.originalPath : '';
        meta.name = original.split(/[\\/]/).filter(Boolean).pop() || meta.id;
      }
      result.push(meta);
    }
  }
  return result;
}
