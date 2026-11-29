import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  countItems,
  getFolderById,
  getItemById,
  insertItem,
  listFrames,
  listItems,
  searchItems as searchItemRows,
  updateItemRow,
  usageStats,
} from '../db/repos.js';
import {
  AppError,
  type AiComment,
  type AnalysisJson,
  type AudioAnalysis,
  type CoreContext,
  type Item,
  type ItemSummary,
} from '../types.js';
import { atomicWriteJson, readJsonFile, safeJoin, uniqueFilePath } from './paths.js';

export interface CreateItemInput {
  type: Item['type'];
  title: string;
  description?: string;
  whyILike?: string;
  tags?: string[];
  rating?: number | null;
  sourceUrl?: string | null;
  filePath: string | null;
  folderId?: string | null;
  status?: Item['status'];
  createdBy?: Item['createdBy'];
  agentName?: string | null;
  sizeBytes?: number | null;
  width?: number | null;
  height?: number | null;
  originalName?: string | null;
  analysisStatus?: Item['analysisStatus'];
}

export function sidecarPath(filePath: string): string {
  return `${filePath.replace(/\.[^.]+$/, '')}.item.json`;
}

export function analysisDir(filePath: string): string {
  return `${filePath}.analysis`;
}

export async function writeSidecar(
  ctx: CoreContext,
  item: Item,
  originalName?: string | null,
): Promise<void> {
  if (!item.filePath) return;
  const target = safeJoin(ctx.config.homeDir, sidecarPath(item.filePath));
  await atomicWriteJson(target, {
    id: item.id,
    type: item.type,
    title: item.title,
    description: item.description,
    whyILike: item.whyILike,
    tags: item.tags,
    rating: item.rating,
    sourceUrl: item.sourceUrl,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    agentWritten: item.agentWritten,
    comments: item.comments ?? [],
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    originalName: originalName ?? item.originalName ?? null,
  });
}

export async function readSidecar(
  ctx: CoreContext,
  filePath: string,
): Promise<Record<string, unknown> | null> {
  return readJsonFile<Record<string, unknown>>(safeJoin(ctx.config.homeDir, sidecarPath(filePath)));
}

export function makeItem(input: CreateItemInput): Item {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    folderId: input.folderId ?? null,
    type: input.type,
    title: input.title,
    description: input.description ?? '',
    whyILike: input.whyILike ?? '',
    tags: input.tags ?? [],
    rating: input.rating ?? null,
    sourceUrl: input.sourceUrl ?? null,
    filePath: input.filePath,
    status: input.status ?? 'approved',
    createdBy: input.createdBy ?? 'user',
    agentName: input.agentName ?? null,
    agentWritten: false,
    sizeBytes: input.sizeBytes ?? null,
    width: input.width ?? null,
    height: input.height ?? null,
    durationSec: null,
    dominantColors: [],
    analysisStatus: input.analysisStatus ?? 'pending',
    analysisError: null,
    comments: [],
    trashed: false,
    createdAt: now,
    updatedAt: now,
    originalName: input.originalName ?? null,
  };
}

export async function createItem(ctx: CoreContext, input: CreateItemInput): Promise<Item> {
  const item = makeItem(input);
  insertItem(ctx.db, item);
  await writeSidecar(ctx, item, input.originalName);
  ctx.events.emit('item.created', { id: item.id, folderId: item.folderId, status: item.status });
  return item;
}

export function itemNotFound(id: string): AppError {
  return new AppError(
    'NOT_FOUND',
    404,
    `Item '${id}' not found. Use search_items or list_items to find it.`,
  );
}

export async function updateItem(
  ctx: CoreContext,
  id: string,
  patch: Partial<
    Pick<
      Item,
      | 'title'
      | 'description'
      | 'whyILike'
      | 'tags'
      | 'rating'
      | 'folderId'
      | 'status'
      | 'agentWritten'
    >
  >,
  options: { userEdit?: boolean } = {},
): Promise<Item> {
  const item = getItemById(ctx.db, id);
  if (!item) throw itemNotFound(id);
  const effective: Partial<Item> = { ...patch };
  if (options.userEdit) effective.agentWritten = false;
  updateItemRow(ctx.db, id, effective);
  const updated = getItemById(ctx.db, id) ?? item;
  await writeSidecar(ctx, updated);
  ctx.events.emit('item.updated', { id, folderId: updated.folderId, status: updated.status });
  return updated;
}

export function toAbsolute(ctx: CoreContext, relative: string | null): string | null {
  return relative ? safeJoin(ctx.config.homeDir, relative) : null;
}

export async function readAnalysis(
  ctx: CoreContext,
  item: { filePath: string | null },
): Promise<AnalysisJson | null> {
  if (!item.filePath) return null;
  return readJsonFile<AnalysisJson>(
    safeJoin(ctx.config.homeDir, analysisDir(item.filePath), 'analysis.json'),
  );
}

function toSummary(item: Item): ItemSummary {
  return {
    id: item.id,
    folderId: item.folderId,
    type: item.type,
    title: item.title,
    description: item.description,
    tags: item.tags,
    rating: item.rating,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    sourceUrl: item.sourceUrl,
    // Notes/links/PDFs never get a generated thumbnail — advertising one
    // makes the dashboard request a missing /files/* URL (console 404).
    thumbnailPath:
      item.filePath &&
      ['video', 'image', 'gif'].includes(item.type) &&
      item.analysisStatus === 'done'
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

export interface ItemQueryFilters {
  folderId?: string | null;
  /** Exact display path; combine with includeSubfolders for a subtree. */
  folderPath?: string;
  /** Recursive folder filtering (`folder_path = ? OR folder_path LIKE ? || '/%'`). */
  includeSubfolders?: boolean;
  type?: Item['type'];
  tag?: string;
  minRating?: number;
  status?: Item['status'];
  createdBy?: Item['createdBy'];
  sort?: 'newest' | 'rating' | 'mostUsed';
  limit?: number;
  offset?: number;
}

export function listItemSummaries(
  ctx: CoreContext,
  filters: ItemQueryFilters,
): { items: ItemSummary[]; total: number } {
  return {
    items: listItems(ctx.db, filters).map(toSummary),
    total: countItems(ctx.db, filters),
  };
}

/** FTS5 query sanitisation: quote terms, strip operators; LIKE fallback on invalid query. */
export function sanitizeFtsQuery(raw: string): string {
  const terms = raw
    .replace(/["*^(){}[\]:-]/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((term) => `"${term}"`);
  return terms.join(' ');
}

export function searchItemSummaries(
  ctx: CoreContext,
  query: string,
  filters: ItemQueryFilters,
): { items: ItemSummary[]; total: number } {
  const match = sanitizeFtsQuery(query);
  if (!match) return { items: [], total: 0 };
  try {
    const rows = searchItemRows(ctx.db, match, filters);
    const total = searchItemRows(ctx.db, match, { ...filters, limit: 100000, offset: 0 }).length;
    return { items: rows.map(toSummary), total };
  } catch {
    const all = listItems(ctx.db, { ...filters, limit: 100000, offset: 0 });
    const lowered = query.toLowerCase();
    const filtered = all.filter(
      (item) =>
        item.title.toLowerCase().includes(lowered) ||
        item.description.toLowerCase().includes(lowered) ||
        item.whyILike.toLowerCase().includes(lowered),
    );
    return {
      items: filtered
        .slice(filters.offset ?? 0, (filters.offset ?? 0) + (filters.limit ?? 20))
        .map(toSummary),
      total: filtered.length,
    };
  }
}

export async function getItemDetail(
  ctx: CoreContext,
  id: string,
): Promise<Record<string, unknown>> {
  const item = getItemById(ctx.db, id);
  if (!item) throw itemNotFound(id);
  const analysis = await readAnalysis(ctx, item);
  const reasons = analysis?.frameReasons ?? [];
  const frames = listFrames(ctx.db, id).map((frame) => ({
    index: frame.frameIndex,
    timestampSec: frame.timestampSec,
    filePath: toAbsolute(ctx, frame.filePath),
    isSceneCut: frame.isSceneCut,
    reason: reasons[frame.frameIndex]?.reason ?? (frame.isSceneCut ? 'cut' : 'checkpoint'),
  }));
  const contactSheetInfo = frames.length
    ? {
        frameCount: frames.length,
        firstSec: Math.min(...frames.map((frame) => frame.timestampSec)),
        lastSec: Math.max(...frames.map((frame) => frame.timestampSec)),
        durationSec: analysis?.durationSec ?? item.durationSec ?? null,
      }
    : null;
  const folder = item.folderId ? getFolderById(ctx.db, item.folderId) : null;
  const audio = item.filePath
    ? await readJsonFile<AudioAnalysis>(
        safeJoin(ctx.config.homeDir, `${analysisDir(item.filePath)}/audio.json`),
      )
    : null;
  return {
    ...toSummary(item),
    whyILike: item.whyILike,
    tags: item.tags,
    rating: item.rating,
    sourceUrl: item.sourceUrl,
    filePath: toAbsolute(ctx, item.filePath),
    sizeBytes: item.sizeBytes,
    width: item.width,
    height: item.height,
    durationSec: item.durationSec,
    dominantColors: item.dominantColors,
    analysisStatus: item.analysisStatus,
    analysisError: item.analysisError,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    agentWritten: item.agentWritten,
    comments: item.comments,
    frames,
    contactSheetInfo,
    contactSheetPath: item.filePath
      ? toAbsolute(ctx, `${analysisDir(item.filePath)}/contact-sheet.jpg`)
      : null,
    soundMapPath: item.filePath
      ? toAbsolute(ctx, `${analysisDir(item.filePath)}/sound-map.jpg`)
      : null,
    // The UI consumes `peakMoments`; the analysis cache stores the same list as `peaks`.
    audio: audio ? { ...audio, peakMoments: audio.peaks ?? [] } : null,
    analysis,
    usage: usageStats(ctx.db, id),
    folderPath: folder?.path ?? null,
  };
}

export interface SavedItemLocator {
  relativePath: string;
  absolutePath: string;
}

export async function copyIntoLibrary(
  ctx: CoreContext,
  source: string,
  destinationDir: string,
  desiredName: string,
): Promise<SavedItemLocator> {
  const target = await uniqueFilePath(safeJoin(destinationDir, desiredName));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(source, target);
  return { relativePath: path.relative(ctx.config.homeDir, target), absolutePath: target };
}

/** Add a comment (optionally pinned to a video moment) and persist the sidecar. */
export async function addComment(
  ctx: CoreContext,
  itemId: string,
  text: string,
  authorType: AiComment['authorType'] = 'ai',
  timestampSec?: number | null,
  author = authorType === 'ai' ? 'in-app-ai' : 'user',
): Promise<AiComment> {
  const item = getItemById(ctx.db, itemId);
  if (!item) throw itemNotFound(itemId);
  const comment: AiComment = {
    id: randomUUID(),
    author,
    authorType,
    text: text.trim().slice(0, 4000),
    timestampSec: timestampSec ?? null,
    createdAt: new Date().toISOString(),
  };
  if (!comment.text) throw new AppError('VALIDATION_ERROR', 400, 'A comment cannot be empty.');
  updateItemRow(ctx.db, itemId, { comments: [...item.comments, comment] });
  const updated = getItemById(ctx.db, itemId) as Item;
  await writeSidecar(ctx, updated);
  ctx.events.emit('item.updated', { id: itemId, comment: comment.id });
  return comment;
}

/** Remove a comment (used by the AI revert action). */
export async function removeComment(ctx: CoreContext, itemId: string, commentId: string): Promise<void> {
  const item = getItemById(ctx.db, itemId);
  if (!item) throw itemNotFound(itemId);
  const remaining = item.comments.filter((comment) => comment.id !== commentId);
  if (remaining.length === item.comments.length) return;
  updateItemRow(ctx.db, itemId, { comments: remaining });
  await writeSidecar(ctx, getItemById(ctx.db, itemId) as Item);
  ctx.events.emit('item.updated', { id: itemId, comment: commentId, removed: true });
}
