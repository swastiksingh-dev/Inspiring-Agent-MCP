import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  allFolders,
  deleteFolderRow,
  deleteItemRow,
  getFolderById,
  getItemById,
  listItems,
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

export async function restoreFolder(ctx: CoreContext, id: string): Promise<void> {
  const found = await findMeta(ctx, 'folder', id);
  if (!found) throw new AppError('NOT_FOUND', 404, `Trashed folder '${id}' not found.`);
  const target = safeJoin(ctx.config.libraryDir, found.meta.originalPath as string);
  if (await exists(target)) {
    throw new AppError('CONFLICT', 409, `A folder already exists at '${found.meta.originalPath}'.`);
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  const entries = await fs.readdir(found.dir);
  const folderEntry = entries.find((entry) => entry !== 'meta.json');
  if (!folderEntry) throw new AppError('INTERNAL', 500, 'Trash entry is missing its folder.');
  await fs.rename(path.join(found.dir, folderEntry), target);
  const affected = allFolders(ctx.db, true).filter(
    (candidate) =>
      candidate.path === found.meta.originalPath ||
      candidate.path.startsWith(`${found.meta.originalPath}/`),
  );
  const affectedIds = new Set(affected.map((candidate) => candidate.id));
  for (const candidate of affected) updateFolderRow(ctx.db, candidate.id, { trashed: false });
  for (const item of listItems(ctx.db, { includeTrashed: true, limit: 100000 })) {
    if (item.folderId && affectedIds.has(item.folderId))
      updateItemRow(ctx.db, item.id, { trashed: false });
  }
  await removeWithRetry(found.dir, true);
  ctx.events.emit('folder.changed', { id });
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
    if (meta) result.push(meta);
  }
  return result;
}
