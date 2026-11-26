import { createWriteStream, existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import * as archiverModule from 'archiver';
import unzipper from 'unzipper';
import { finished } from 'node:stream/promises';
import { getFolderById, getItemById, listBoardItems } from '../db/repos.js';
import { AppError, type CoreContext } from '../types.js';
import { exists, removeWithRetry, safeJoin } from './paths.js';
import { rescanLibrary } from './rescan.js';

type Archive = archiverModule.Archiver;
const createArchive = (options?: { zlib?: { level: number } }): Archive =>
  new archiverModule.ZipArchive(options);

function stamp(): string {
  return new Date().toISOString().replace(/\D/g, '').slice(0, 14);
}

async function zipInto(
  ctx: CoreContext,
  fileName: string,
  add: (archive: Archive) => void,
): Promise<{ path: string; sizeBytes: number }> {
  const target = safeJoin(ctx.config.backupsDir, fileName);
  const tmp = `${target}.tmp-${process.pid}`;
  const output = createWriteStream(tmp);
  const archive = createArchive({ zlib: { level: 6 } });
  archive.pipe(output);
  add(archive);
  await archive.finalize();
  await finished(output);
  await fs.rename(tmp, target);
  const stat = await fs.stat(target);
  return {
    path: path.relative(ctx.config.homeDir, target).split(path.sep).join('/'),
    sizeBytes: stat.size,
  };
}

export async function createBackup(ctx: CoreContext): Promise<{ path: string; sizeBytes: number }> {
  await fs.mkdir(ctx.config.backupsDir, { recursive: true });
  ctx.db.pragma('wal_checkpoint(TRUNCATE)');
  const result = await zipInto(ctx, `inspiring-agent-${stamp()}.zip`, (archive) => {
    archive.directory(ctx.config.libraryDir, 'library');
    archive.directory(ctx.config.inboxDir, 'inbox');
    archive.file(safeJoin(ctx.config.homeDir, 'index.db'), { name: 'index.db' });
    archive.append(JSON.stringify({ backedUpAt: new Date().toISOString() }), {
      name: 'backup-meta.json',
    });
  });
  ctx.events.emit('backup.completed', { path: result.path });
  return result;
}

export async function listBackups(
  ctx: CoreContext,
): Promise<Array<{ path: string; sizeBytes: number; createdAt: string }>> {
  const entries = await fs.readdir(ctx.config.backupsDir, { withFileTypes: true });
  const result: Array<{ path: string; sizeBytes: number; createdAt: string }> = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.zip')) continue;
    const file = safeJoin(ctx.config.backupsDir, entry.name);
    const stat = await fs.stat(file);
    result.push({
      path: path.relative(ctx.config.homeDir, file).split(path.sep).join('/'),
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function restoreBackup(
  ctx: CoreContext,
  relativePath: string,
  confirmed: boolean,
): Promise<{ ok: true; folders: number; items: number }> {
  if (!confirmed) {
    throw new AppError('VALIDATION_ERROR', 400, 'Restore requires { confirmed: true }.');
  }
  const zipPath = safeJoin(ctx.config.homeDir, relativePath);
  if (!isInsideDir(ctx.config.backupsDir, zipPath) || !(await exists(zipPath))) {
    throw new AppError('NOT_FOUND', 404, 'Backup not found inside the backups folder.');
  }
  const tempDir = safeJoin(ctx.config.homeDir, `.restore-${process.pid}-${Date.now()}`);
  await fs.mkdir(tempDir, { recursive: true });
  try {
    const directory = await unzipper.Open.file(zipPath);
    for (const entry of directory.files) {
      const normalized = entry.path.replace(/\\/g, '/');
      if (normalized.includes('\0') || path.isAbsolute(normalized)) {
        throw new AppError(
          'VALIDATION_ERROR',
          400,
          'Backup contains an unsafe path. Restore aborted.',
        );
      }
      const destination = path.resolve(tempDir, normalized);
      if (!isInsideDir(tempDir, destination) || String(entry.type) === 'SymbolicLink') {
        throw new AppError(
          'VALIDATION_ERROR',
          400,
          'Backup contains an unsafe path. Restore aborted.',
        );
      }
    }
    await directory.extract({ path: tempDir, concurrency: 1 });
    const newLibrary = path.join(tempDir, 'library');
    const newInbox = path.join(tempDir, 'inbox');
    if (!(await exists(newLibrary))) {
      throw new AppError('VALIDATION_ERROR', 400, 'Backup is missing the library folder.');
    }
    // Empty directories are not stored in zip files; recreate the empty inbox.
    await fs.mkdir(newInbox, { recursive: true });
    await removeWithRetry(ctx.config.libraryDir, true);
    await removeWithRetry(ctx.config.inboxDir, true);
    await fs.rename(newLibrary, ctx.config.libraryDir);
    await fs.rename(newInbox, ctx.config.inboxDir);
    const result = await rescanLibrary(ctx);
    ctx.events.emit('backup.completed', { restored: true });
    return { ok: true, folders: result.folders, items: result.items };
  } finally {
    await removeWithRetry(tempDir, true);
  }
}

function isInsideDir(root: string, target: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

export async function exportFolder(
  ctx: CoreContext,
  id: string,
): Promise<{ path: string; sizeBytes: number }> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw new AppError('NOT_FOUND', 404, `Folder '${id}' not found.`);
  const source = safeJoin(ctx.config.libraryDir, folder.path);
  return zipInto(ctx, `export-${folder.slug || 'folder'}-${stamp()}.zip`, (archive) => {
    archive.directory(source, folder.name);
  });
}

export async function exportMoodboard(
  ctx: CoreContext,
  id: string,
): Promise<{ path: string; sizeBytes: number }> {
  const items = listBoardItems(ctx.db, id);
  return zipInto(ctx, `export-moodboard-${id.slice(0, 8)}-${stamp()}.zip`, (archive) => {
    for (const entry of items) {
      const item = getItemById(ctx.db, entry.itemId);
      if (!item?.filePath) continue;
      const file = safeJoin(ctx.config.homeDir, item.filePath);
      archive.file(file, { name: path.basename(file) });
      const sidecar = `${file.replace(/\.[^.]+$/, '')}.item.json`;
      if (existsSync(sidecar)) archive.file(sidecar, { name: path.basename(sidecar) });
    }
  });
}
