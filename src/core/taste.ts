import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getFolderById, getFolderByPath } from '../db/repos.js';
import { AppError, type CoreContext, type Folder, type TasteLevel } from '../types.js';
import { atomicWriteFile, safeJoin } from './paths.js';

/** Exact template from STORAGE_AND_FILESYSTEM.md §3 (FR-LIB-04). */
export function tasteTemplate(folderName: string): string {
  return `# Taste: ${folderName}

## What I like here
-

## What I dislike
-

## Rules for the agent
-

## Keywords
`;
}

async function writeIfMissing(file: string, content: string): Promise<void> {
  try {
    await fs.access(file);
  } catch {
    await atomicWriteFile(file, content);
  }
}

export async function ensureTasteFile(dir: string, folderName: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await writeIfMissing(path.join(dir, 'taste.md'), tasteTemplate(folderName));
}

export async function ensureRootTaste(libraryDir: string): Promise<void> {
  await ensureTasteFile(libraryDir, libraryDir.split(path.sep).pop() ?? 'Library');
}

export async function readTasteFile(file: string): Promise<string> {
  return fs.readFile(file, 'utf8');
}

export async function writeTasteFile(file: string, content: string): Promise<void> {
  await atomicWriteFile(file, content);
}

/** Root → parents → this folder, each labelled (FR-LIB-05). */
export async function getInheritedTaste(ctx: CoreContext, folderId: string): Promise<TasteLevel[]> {
  const chain: Array<{ id: string | null; path: string; name: string }> = [];
  const current = getFolderById(ctx.db, folderId);
  if (!current) {
    chain.push({
      id: null,
      path: '',
      name: ctx.config.libraryDir.split(path.sep).pop() ?? 'Library',
    });
  } else {
    const ancestors: Array<{ id: string; path: string; name: string }> = [];
    let cursor: Folder | undefined = current;
    while (cursor) {
      ancestors.unshift({ id: cursor.id, path: cursor.path, name: cursor.name });
      cursor = cursor.parentId ? (getFolderById(ctx.db, cursor.parentId) ?? undefined) : undefined;
    }
    chain.push({
      id: null,
      path: '',
      name: ctx.config.libraryDir.split(path.sep).pop() ?? 'Library',
    });
    chain.push(...ancestors);
  }

  const levels: TasteLevel[] = [];
  for (let index = 0; index < chain.length; index += 1) {
    const node = chain[index];
    const level: TasteLevel['level'] =
      index === 0 ? 'root' : index === chain.length - 1 ? 'child' : 'parent';
    const file = node.path
      ? safeJoin(ctx.config.libraryDir, node.path, 'taste.md')
      : path.join(ctx.config.libraryDir, 'taste.md');
    await writeIfMissing(file, tasteTemplate(node.name));
    levels.push({ level, path: node.path, content: await readTasteFile(file) });
  }
  return levels;
}

export async function getInheritedTasteByPath(
  ctx: CoreContext,
  folderPath: string,
): Promise<TasteLevel[]> {
  const folder = getFolderByPath(ctx.db, folderPath);
  if (!folder) {
    throw new AppError(
      'NOT_FOUND',
      404,
      `Folder '${folderPath}' not found. Use list_folders or get_taste_profile to find a valid path.`,
    );
  }
  return getInheritedTaste(ctx, folder.id);
}
