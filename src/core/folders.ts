import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  allFolders,
  countItems,
  listItems,
  getFolderById,
  getFolderByPath,
  getFolderByPathInsensitive,
  insertFolder,
  listFolders,
  rebuildFts,
  rewriteFolderPaths,
  rewriteItemPaths,
  siblingFolderNames,
  updateFolderRow,
} from '../db/repos.js';
import { AppError, type CoreContext, type Folder, type ItemSummary } from '../types.js';
import { atomicWriteJson, exists, safeJoin, sanitizeFileName, slugify } from './paths.js';
import { ensureTasteFile, getInheritedTaste, readTasteFile, writeTasteFile } from './taste.js';

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[b.length] ?? 0;
}

export function suggestFolder(ctx: CoreContext, name: string): string[] {
  const query = name.toLowerCase();
  return allFolders(ctx.db)
    .map((folder) => ({
      name: folder.name,
      distance:
        folder.name.toLowerCase().startsWith(query) || query.startsWith(folder.name.toLowerCase())
          ? 1
          : levenshtein(query, folder.name.toLowerCase()),
    }))
    .filter((entry) => entry.distance <= Math.max(3, Math.floor(entry.name.length / 2)))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
    .map((entry) => entry.name);
}

export function folderNotFoundError(ctx: CoreContext, name: string): AppError {
  const suggestions = suggestFolder(ctx, name);
  const suffix =
    suggestions.length > 0 ? ` Did you mean: ${suggestions.map((s) => `'${s}'`).join(', ')}?` : '';
  return new AppError('NOT_FOUND', 404, `Folder '${name}' not found.${suffix}`, {
    suggestions,
  });
}

/** Resolve a folder path; empty string means the library root. */
export function resolveFolder(ctx: CoreContext, folderPath: string): Folder | null {
  const normalized = folderPath.replace(/^\/+|\/+$/g, '');
  if (!normalized) return null;
  return getFolderByPath(ctx.db, normalized);
}

function parentPath(ctx: CoreContext, parentId: string | null): string {
  if (!parentId) return '';
  const parent = getFolderById(ctx.db, parentId);
  if (!parent) throw folderNotFoundError(ctx, parentId);
  return parent.path;
}

function withCounts(ctx: CoreContext, folder: Folder): Folder {
  return {
    ...folder,
    itemCount: countItems(ctx.db, { folderId: folder.id }),
    childCount: listFolders(ctx.db, { parentId: folder.id }).length,
  };
}

export interface CreateFolderInput {
  name: string;
  parentId?: string | null;
  emoji?: string | null;
  color?: string | null;
  agentCreated?: boolean;
}

export async function createFolder(ctx: CoreContext, input: CreateFolderInput): Promise<Folder> {
  const name = sanitizeFileName(input.name);
  const parentId = input.parentId ?? null;
  const basePath = parentPath(ctx, parentId);
  const fullPath = basePath ? `${basePath}/${name}` : name;
  if (
    getFolderByPathInsensitive(ctx.db, fullPath) ||
    siblingFolderNames(ctx.db, parentId).some(
      (sibling) => sibling.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new AppError('CONFLICT', 409, `A folder named '${name}' already exists here.`);
  }
  const dir = safeJoin(ctx.config.libraryDir, fullPath);
  if (await exists(dir)) {
    throw new AppError('CONFLICT', 409, `A directory named '${name}' already exists here.`);
  }
  const parentDir = basePath ? safeJoin(ctx.config.libraryDir, basePath) : ctx.config.libraryDir;
  await fs.mkdir(parentDir, { recursive: true });
  await ensureTasteFile(dir, name);

  const now = new Date().toISOString();
  const folderId = randomUUID();
  await atomicWriteJson(path.join(dir, '.folder.json'), { id: folderId, name });
  const folder: Folder = {
    id: folderId,
    parentId,
    name,
    slug: slugify(name),
    path: fullPath,
    emoji: input.emoji ?? null,
    color: input.color ?? null,
    sortOrder: 0,
    agentCreated: input.agentCreated === true,
    trashed: false,
    createdAt: now,
    updatedAt: now,
  };
  insertFolder(ctx.db, folder);
  ctx.events.emit('folder.changed', { id: folder.id, path: folder.path });
  return withCounts(ctx, folder);
}

async function changePath(ctx: CoreContext, folder: Folder, newPath: string): Promise<Folder> {
  const oldDir = safeJoin(ctx.config.libraryDir, folder.path);
  const newDir = safeJoin(ctx.config.libraryDir, newPath);
  if (await exists(newDir)) {
    throw new AppError(
      'CONFLICT',
      409,
      `A folder named '${path.basename(newPath)}' already exists here.`,
    );
  }
  await fs.mkdir(path.dirname(newDir), { recursive: true });
  await fs.rename(oldDir, newDir);
  ctx.db.transaction(() => {
    rewriteFolderPaths(ctx.db, folder.path, newPath);
    // Files moved with the directory; keep item and key-frame paths in sync.
    rewriteItemPaths(ctx.db, `library/${folder.path}`, `library/${newPath}`);
    rebuildFts(ctx.db);
  })();
  ctx.events.emit('folder.changed', { id: folder.id, path: newPath });
  return withCounts(ctx, getFolderById(ctx.db, folder.id) ?? folder);
}

export async function renameFolder(ctx: CoreContext, id: string, newName: string): Promise<Folder> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw folderNotFoundError(ctx, id);
  const name = sanitizeFileName(newName);
  const basePath = folder.parentId ? parentPath(ctx, folder.parentId) : '';
  const newPath = basePath ? `${basePath}/${name}` : name;
  if (getFolderByPathInsensitive(ctx.db, newPath)) {
    throw new AppError('CONFLICT', 409, `A folder named '${name}' already exists here.`);
  }
  updateFolderRow(ctx.db, id, { name, slug: slugify(name) });
  try {
    return await changePath(ctx, { ...folder, name, slug: slugify(name) }, newPath);
  } catch (error) {
    updateFolderRow(ctx.db, id, { name: folder.name, slug: folder.slug });
    throw error;
  }
}

export async function moveFolder(
  ctx: CoreContext,
  id: string,
  newParentId: string | null,
): Promise<Folder> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw folderNotFoundError(ctx, id);
  if (newParentId === id) {
    throw new AppError('CONFLICT', 409, 'A folder cannot be moved into itself.');
  }
  const basePath = parentPath(ctx, newParentId);
  if (basePath === folder.path || basePath.startsWith(`${folder.path}/`)) {
    throw new AppError('CONFLICT', 409, 'A folder cannot be moved into its own subtree.');
  }
  const newPath = basePath ? `${basePath}/${folder.name}` : folder.name;
  if (getFolderByPathInsensitive(ctx.db, newPath)) {
    throw new AppError('CONFLICT', 409, `A folder named '${folder.name}' already exists here.`);
  }
  updateFolderRow(ctx.db, id, { parentId: newParentId });
  try {
    return await changePath(ctx, { ...folder, parentId: newParentId }, newPath);
  } catch (error) {
    updateFolderRow(ctx.db, id, { parentId: folder.parentId });
    throw error;
  }
}

export function setFolderMeta(
  ctx: CoreContext,
  id: string,
  patch: Partial<Pick<Folder, 'emoji' | 'color' | 'sortOrder'>>,
): Folder {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw folderNotFoundError(ctx, id);
  updateFolderRow(ctx.db, id, patch);
  ctx.events.emit('folder.changed', { id, path: folder.path });
  return withCounts(ctx, getFolderById(ctx.db, id) ?? folder);
}

export function getFolderTree(
  ctx: CoreContext,
  parentId: string | null = null,
  depth = 1,
): Folder[] {
  const output: Folder[] = [];
  const walk = (parent: string | null, level: number): void => {
    if (level > depth) return;
    for (const folder of listFolders(ctx.db, { parentId: parent })) {
      output.push(folder);
      if (level < depth) walk(folder.id, level + 1);
    }
  };
  walk(parentId, 1);
  return output;
}

export function getBreadcrumbs(
  ctx: CoreContext,
  folder: Folder,
): Array<{ id: string | null; path: string; name: string }> {
  const parts = folder.path.split('/');
  const crumbs: Array<{ id: string | null; path: string; name: string }> = [
    { id: null, path: '', name: 'Library' },
  ];
  let accumulated = '';
  for (const part of parts) {
    accumulated = accumulated ? `${accumulated}/${part}` : part;
    const row = getFolderByPath(ctx.db, accumulated);
    crumbs.push({ id: row?.id ?? null, path: accumulated, name: part });
  }
  return crumbs;
}

function toSummary(item: import('../types.js').Item): ItemSummary {
  return {
    id: item.id,
    folderId: item.folderId,
    type: item.type,
    title: item.title,
    description: item.description,
    sourceUrl: item.sourceUrl,
    tags: item.tags,
    rating: item.rating,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    thumbnailPath:
      item.filePath && item.analysisStatus === 'done'
        ? `${item.filePath}.analysis/thumb.jpg`
        : null,
    width: item.width,
    height: item.height,
    durationSec: item.durationSec,
    dominantColors: item.dominantColors,
    analysisStatus: item.analysisStatus,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function getFolderDetail(
  ctx: CoreContext,
  folderPath: string,
): Promise<{
  folder: Folder;
  inheritedTaste: Awaited<ReturnType<typeof getInheritedTaste>>;
  items: ItemSummary[];
  subfolders: Array<{ id: string; path: string; name: string; itemCount: number }>;
}> {
  const normalized = folderPath.replace(/^\/+|\/+$/g, '');
  const folder = normalized ? getFolderByPath(ctx.db, normalized) : null;
  if (normalized && !folder) throw folderNotFoundError(ctx, normalized);
  const items = normalized
    ? listItems(ctx.db, { folderId: folder?.id ?? null, status: 'approved', limit: 20 }).map(
        (item) => toSummary(item),
      )
    : [];
  const subfolders = listFolders(ctx.db, { parentId: folder?.id ?? null }).map((child) => ({
    id: child.id,
    path: child.path,
    name: child.name,
    itemCount: child.itemCount ?? 0,
  }));
  const placeholderFolder: Folder = {
    id: '',
    parentId: null,
    name: ctx.config.libraryDir.split(path.sep).pop() ?? 'Library',
    slug: '',
    path: '',
    emoji: null,
    color: null,
    sortOrder: 0,
    agentCreated: false,
    trashed: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  return {
    folder: folder ?? placeholderFolder,
    inheritedTaste: await getInheritedTaste(ctx, folder?.id ?? ''),
    items,
    subfolders,
  };
}

export async function readFolderTaste(
  ctx: CoreContext,
  id: string,
): Promise<{ content: string; updatedAt: string }> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw folderNotFoundError(ctx, id);
  const file = safeJoin(ctx.config.libraryDir, folder.path, 'taste.md');
  await ensureTasteFile(path.dirname(file), folder.name);
  const stat = await fs.stat(file);
  return { content: await readTasteFile(file), updatedAt: stat.mtime.toISOString() };
}

export async function writeFolderTaste(
  ctx: CoreContext,
  id: string,
  content: string,
): Promise<{ content: string; updatedAt: string }> {
  const folder = getFolderById(ctx.db, id);
  if (!folder) throw folderNotFoundError(ctx, id);
  const file = safeJoin(ctx.config.libraryDir, folder.path, 'taste.md');
  await writeTasteFile(file, content);
  ctx.events.emit('taste.updated', { id, path: folder.path });
  const stat = await fs.stat(file);
  return { content, updatedAt: stat.mtime.toISOString() };
}
