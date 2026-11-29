import { promises as fs, constants as fsConstants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import { checkpointAndCloseDb, openDb } from '../db/db.js';
import { putSetting } from '../db/repos.js';
import { AppError, type CoreContext } from '../types.js';

export function homePaths(
  homeDir: string,
): Pick<
  import('../types.js').Config,
  'homeDir' | 'libraryDir' | 'inboxDir' | 'trashDir' | 'backupsDir' | 'toolsDir'
> {
  return {
    homeDir,
    libraryDir: path.join(homeDir, 'library'),
    inboxDir: path.join(homeDir, 'inbox'),
    trashDir: path.join(homeDir, '.trash'),
    backupsDir: path.join(homeDir, 'backups'),
    toolsDir: path.join(homeDir, 'tools'),
  };
}

/**
 * Fresh-user library location: `<pointer base>/.inspiring-agent/Inspiring-Labs`.
 * A saved pointer (`home.json`) and INSPIRING_AGENT_HOME / `--home` always win —
 * they are resolved in config.ts, which calls this only as the final fallback.
 * This helper never reads or writes the pointer, so an existing library is
 * never redirected by a default change.
 */
export function defaultHomeDir(
  baseDir: string = process.env.INSPIRING_AGENT_POINTER_DIR ?? os.homedir(),
): string {
  return path.join(baseDir, '.inspiring-agent', 'Inspiring-Labs');
}

function pathError(part: string): AppError {
  const basename = path.basename(part) || 'path';
  return new AppError(
    'VALIDATION_ERROR',
    400,
    `Path must be inside the Inspiring Agent library. Got: '${basename}'.`,
  );
}

/** Resolve user-influenced path parts and assert the result stays inside homeDir. */
export function safeJoin(homeDir: string, ...parts: string[]): string {
  const root = path.resolve(homeDir);
  const resolved = path.resolve(root, ...parts);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw pathError(parts.join(path.sep));
  }
  return resolved;
}

export function isInside(homeDir: string, target: string): boolean {
  const root = path.resolve(homeDir);
  const resolved = path.resolve(target);
  return resolved === root || resolved.startsWith(root + path.sep);
}

/** Reject traversal, separators, NUL/control characters; bounded, trimmed name. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\]/g, '')
    .trim()
    .slice(0, 180);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Invalid name. Use a non-empty name without / or \\.',
    );
  }
  return cleaned;
}

/** Folder/item slug: lowercase, unicode letters/numbers kept, runs of others collapsed. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EBUSY' && code !== 'EPERM') throw error;
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  throw lastError;
}

/** Write a file atomically: temp file in the same directory + fsync + rename. */
export async function atomicWriteFile(target: string, data: string | Buffer): Promise<void> {
  const dir = path.dirname(target);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${target}.tmp-${process.pid}`;
  const handle = await fs.open(tmp, 'w');
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await renameWithRetry(tmp, target);
}

export async function atomicWriteJson(target: string, value: unknown): Promise<void> {
  await atomicWriteFile(target, `${JSON.stringify(value, null, 2)}\n`);
}

export async function readJsonFile<T>(target: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(target, 'utf8')) as T;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return null;
    throw error;
  }
}

/** Append -2, -3, … before the extension so the type stays intact. Never overwrite. */
export async function uniqueFilePath(target: string): Promise<string> {
  let candidate = target;
  if (!(await exists(target))) return candidate;
  const ext = path.extname(target);
  const stem = ext ? target.slice(0, -ext.length) : target;
  for (let n = 2; n < 10000; n += 1) {
    candidate = `${stem}-${n}${ext}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new AppError('CONFLICT', 409, `Too many files with the name '${path.basename(target)}'.`);
}

export async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

/** Resolve realpaths and reject a symlink that escapes homeDir. */
export async function realpathSafe(homeDir: string, target: string): Promise<string> {
  const safe = safeJoin(homeDir, target);
  const real = await fs.realpath(safe);
  if (!isInside(homeDir, real)) throw pathError(target);
  return real;
}

/** Pretty filename → human title (used when upload omits title). */
export function deriveTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove a directory/file, tolerating Windows EBUSY/EPERM with retries. */
export async function removeWithRetry(target: string, recursive = false): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await fs.rm(target, { recursive, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EBUSY' && code !== 'EPERM') throw error;
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  throw lastError;
}

// ------------------------------------------------------------ home pointer ---

function pointerBaseDir(): string {
  return process.env.INSPIRING_AGENT_POINTER_DIR ?? os.homedir();
}

/** Same location/format as config.ts's homePointerPath, kept here so db moves
 * can be completed without importing the server config module. */
export function homePointerPath(baseDir: string = pointerBaseDir()): string {
  return path.join(baseDir, '.inspiring-agent', 'home.json');
}

/** Persist the chosen library location atomically (mirrors config.ts). */
export async function setHomePointer(homeDir: string, baseDir?: string): Promise<void> {
  const file = homePointerPath(baseDir ?? pointerBaseDir());
  await fs.mkdir(path.dirname(file), { recursive: true });
  await atomicWriteFile(file, `${JSON.stringify({ homeDir }, null, 2)}\n`);
}

/**
 * Move the running library to a new home and reopen the database there.
 *
 * Order matters: the WAL is checkpointed before index.db is copied, the old
 * handle is closed only after every file has been copied successfully, and the
 * pointer is rolled back if the new database cannot be opened. After this
 * resolves, `ctx.db` and `ctx.config` both reference the new home, so the next
 * `/api/settings` or MCP call reads the new index.db without a restart.
 *
 * Note for the REST layer: if `deps.db` is a separate field on AppDeps, assign
 * the returned handle to it as well (`deps.db = returnedHandle`).
 */
export async function reopenDatabaseAtNewHome(
  ctx: CoreContext,
  newHomeDir: string,
): Promise<Database> {
  const newHome = path.resolve(newHomeDir);
  const oldHome = path.resolve(ctx.config.homeDir);
  if (newHome === oldHome) {
    throw new AppError('VALIDATION_ERROR', 400, 'The library is already at this location.');
  }
  if (isInside(oldHome, newHome) || isInside(newHome, oldHome)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'The new library path cannot be inside the current library, or contain it.',
    );
  }
  const stat = await fs.stat(newHome).catch(() => null);
  if (!stat?.isDirectory()) {
    throw new AppError('VALIDATION_ERROR', 400, 'Choose an existing folder for the library.');
  }
  await fs.access(newHome, fsConstants.W_OK);
  const existing = await fs.readdir(safeJoin(newHome, 'library')).catch(() => []);
  if (existing.some((entry) => entry !== 'taste.md' && entry !== '.folder.json')) {
    throw new AppError(
      'CONFLICT',
      409,
      'The chosen folder already contains a library. Pick an empty folder or move its contents first.',
    );
  }

  // Flush WAL so the copied index.db is complete; -wal/-shm are intentionally
  // not copied — the reopened database creates fresh ones.
  ctx.db.pragma('wal_checkpoint(TRUNCATE)');
  for (const name of ['library', 'inbox', '.trash', 'backups', 'tools']) {
    const source = path.join(oldHome, name);
    if (!(await exists(source))) continue;
    await fs.cp(source, path.join(newHome, name), { recursive: true, force: true });
  }
  await fs.copyFile(path.join(oldHome, 'index.db'), path.join(newHome, 'index.db'));
  for (const name of ['settings.json', 'visual-dna.json']) {
    const source = path.join(oldHome, name);
    if (await exists(source)) await fs.copyFile(source, path.join(newHome, name));
  }

  await setHomePointer(newHome);
  const oldDb = ctx.db;
  let next: Database;
  try {
    checkpointAndCloseDb(oldDb);
    next = openDb(newHome);
  } catch (error) {
    // Keep the process usable: restore the pointer and the old handle.
    await setHomePointer(oldHome);
    try {
      ctx.db = openDb(oldHome);
    } catch {
      ctx.db = oldDb;
    }
    throw error;
  }
  ctx.db = next;
  Object.assign(ctx.config, homePaths(newHome));
  putSetting(next, 'library_location', newHome);
  return next;
}
