import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AppError } from '../types.js';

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
