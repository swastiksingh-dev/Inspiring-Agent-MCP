import type { Database } from 'better-sqlite3';
import type {
  AiComment,
  AnalysisJob,
  AnalysisStatus,
  Folder,
  Item,
  ItemFrame,
  ItemStatus,
  ItemType,
  Moodboard,
  MoodboardItem,
  Outcome,
  Settings,
  UsageRow,
} from '../types.js';

interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  path: string;
  emoji: string | null;
  color: string | null;
  sort_order: number;
  agent_created: number;
  trashed: number;
  created_at: string;
  updated_at: string;
  item_count?: number;
  child_count?: number;
}

interface ItemRow {
  id: string;
  folder_id: string | null;
  type: ItemType;
  title: string;
  description: string;
  why_i_like: string;
  tags: string;
  rating: number | null;
  source_url: string | null;
  file_path: string | null;
  status: ItemStatus;
  created_by: 'user' | 'agent';
  agent_name: string | null;
  agent_written: number;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
  dominant_colors: string;
  analysis_status: AnalysisStatus;
  analysis_error: string | null;
  comments: string;
  trashed: number;
  created_at: string;
  updated_at: string;
  folder_path?: string | null;
}

function parseJsonArray<T>(value: string): T[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function toFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    slug: row.slug,
    path: row.path,
    emoji: row.emoji,
    color: row.color,
    sortOrder: row.sort_order,
    agentCreated: row.agent_created === 1,
    trashed: row.trashed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: row.item_count,
    childCount: row.child_count,
  };
}

function toItem(row: ItemRow): Item {
  return {
    id: row.id,
    folderId: row.folder_id,
    type: row.type,
    title: row.title,
    description: row.description,
    whyILike: row.why_i_like,
    tags: parseJsonArray<string>(row.tags),
    rating: row.rating,
    sourceUrl: row.source_url,
    filePath: row.file_path,
    status: row.status,
    createdBy: row.created_by,
    agentName: row.agent_name,
    agentWritten: row.agent_written === 1,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    durationSec: row.duration_sec,
    dominantColors: parseJsonArray<string>(row.dominant_colors),
    analysisStatus: row.analysis_status,
    analysisError: row.analysis_error,
    comments: parseJsonArray<AiComment>(row.comments ?? '[]'),
    trashed: row.trashed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    folderPath: row.folder_path ?? null,
  };
}

const ITEM_SELECT = `SELECT i.*, f.path AS folder_path FROM items i LEFT JOIN folders f ON f.id = i.folder_id`;

// ---------------------------------------------------------------- folders ---

export function getFolderById(db: Database, id: string): Folder | null {
  const row = db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as FolderRow | undefined;
  return row ? toFolder(row) : null;
}

export function getFolderByPath(db: Database, folderPath: string): Folder | null {
  const row = db.prepare('SELECT * FROM folders WHERE path = ?').get(folderPath) as
    FolderRow | undefined;
  return row ? toFolder(row) : null;
}

export function getFolderByPathInsensitive(db: Database, folderPath: string): Folder | null {
  const row = db.prepare('SELECT * FROM folders WHERE lower(path) = lower(?)').get(folderPath) as
    FolderRow | undefined;
  return row ? toFolder(row) : null;
}

export function listFolders(
  db: Database,
  opts: { parentId?: string | null; includeTrashed?: boolean } = {},
): Folder[] {
  const trashedClause = opts.includeTrashed ? '' : 'AND f.trashed = 0';
  const rows = db
    .prepare(
      `SELECT f.*,
        (SELECT COUNT(*) FROM items i WHERE i.folder_id = f.id AND i.trashed = 0) AS item_count,
        (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.trashed = 0) AS child_count
       FROM folders f
       WHERE f.parent_id IS ? ${trashedClause}
       ORDER BY f.sort_order ASC, f.name COLLATE NOCASE ASC`,
    )
    .all(opts.parentId ?? null) as FolderRow[];
  return rows.map(toFolder);
}

export function allFolders(db: Database, includeTrashed = false): Folder[] {
  const rows = db
    .prepare(
      `SELECT f.*,
        (SELECT COUNT(*) FROM items i WHERE i.folder_id = f.id AND i.trashed = 0) AS item_count,
        (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.trashed = 0) AS child_count
       FROM folders f ${includeTrashed ? '' : 'WHERE f.trashed = 0'}
       ORDER BY f.path COLLATE NOCASE ASC`,
    )
    .all() as FolderRow[];
  return rows.map(toFolder);
}

export function insertFolder(db: Database, folder: Folder): void {
  db.prepare(
    `INSERT INTO folders (id, parent_id, name, slug, path, emoji, color, sort_order, agent_created, trashed, created_at, updated_at)
     VALUES (@id, @parentId, @name, @slug, @path, @emoji, @color, @sortOrder, @agentCreated, @trashed, @createdAt, @updatedAt)`,
  ).run({
    id: folder.id,
    parentId: folder.parentId,
    name: folder.name,
    slug: folder.slug,
    path: folder.path,
    emoji: folder.emoji,
    color: folder.color,
    sortOrder: folder.sortOrder,
    agentCreated: folder.agentCreated ? 1 : 0,
    trashed: folder.trashed ? 1 : 0,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  });
}

const FOLDER_UPDATABLE: Record<string, string> = {
  parentId: 'parent_id',
  name: 'name',
  slug: 'slug',
  emoji: 'emoji',
  color: 'color',
  sortOrder: 'sort_order',
  agentCreated: 'agent_created',
  trashed: 'trashed',
};

export function updateFolderRow(db: Database, id: string, patch: Partial<Folder>): void {
  const keys = Object.keys(patch).filter(
    (key) => key in FOLDER_UPDATABLE && patch[key as keyof Folder] !== undefined,
  );
  if (keys.length === 0) return;
  const assignments = keys.map((key) => {
    const column = FOLDER_UPDATABLE[key];
    const value = patch[key as keyof Folder];
    return `${column} = ${typeof value === 'boolean' ? (value ? 1 : 0) : '?'}`;
  });
  const params = keys
    .map((key) => patch[key as keyof Folder])
    .filter((value) => typeof value !== 'boolean') as unknown[];
  db.prepare(
    `UPDATE folders SET ${assignments.join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).run(...params, id);
}

/**
 * Move item and key-frame paths when their files move on disk. Paths are
 * normalised to '/' because older rows may use either separator on Windows.
 */
export function rewriteItemPaths(
  db: Database,
  oldPrefix: string,
  newPrefix: string,
  itemId?: string,
): void {
  const from = oldPrefix.replace(/\\/g, '/').replace(/\/$/, '') + '/';
  const to = newPrefix.replace(/\\/g, '/').replace(/\/$/, '') + '/';
  if (from === to) return;
  const rewrite = (value: string): string | null =>
    value === from.slice(0, -1) || value.startsWith(from) ? to + value.slice(from.length) : null;
  const items = db
    .prepare(
      itemId
        ? 'SELECT id, file_path FROM items WHERE file_path IS NOT NULL AND id = ?'
        : 'SELECT id, file_path FROM items WHERE file_path IS NOT NULL',
    )
    .all(...(itemId ? [itemId] : [])) as Array<{ id: string; file_path: string }>;
  const updateItem = db.prepare('UPDATE items SET file_path = ? WHERE id = ?');
  for (const row of items) {
    const next = rewrite(row.file_path.replace(/\\/g, '/'));
    if (next) updateItem.run(next, row.id);
  }
  const frames = db
    .prepare(
      itemId
        ? 'SELECT id, file_path FROM item_frames WHERE item_id = ?'
        : 'SELECT id, file_path FROM item_frames',
    )
    .all(...(itemId ? [itemId] : [])) as Array<{ id: string; file_path: string }>;
  const updateFrame = db.prepare('UPDATE item_frames SET file_path = ? WHERE id = ?');
  for (const row of frames) {
    const next = rewrite(row.file_path.replace(/\\/g, '/'));
    if (next) updateFrame.run(next, row.id);
  }
}

/** Update path for a folder and all descendants; returns the affected rows. */
export function rewriteFolderPaths(
  db: Database,
  oldPath: string,
  newPath: string,
): Array<{ id: string; path: string }> {
  const rows = db
    .prepare('SELECT id, path FROM folders WHERE path = ? OR path LIKE ?')
    .all(oldPath, `${oldPath}/%`) as Array<{ id: string; path: string }>;
  const update = db.prepare(
    "UPDATE folders SET path = ?, updated_at = datetime('now') WHERE id = ?",
  );
  for (const row of rows) {
    update.run(newPath + row.path.slice(oldPath.length), row.id);
  }
  return rows;
}

export function deleteFolderRow(db: Database, id: string): void {
  db.prepare('DELETE FROM folders WHERE id = ?').run(id);
}

export function siblingFolderNames(db: Database, parentId: string | null): string[] {
  const rows = db
    .prepare('SELECT name FROM folders WHERE parent_id IS ? AND trashed = 0')
    .all(parentId ?? null) as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

// ------------------------------------------------------------------- items ---

export function insertItem(db: Database, item: Item): void {
  db.prepare(
    `INSERT INTO items (
      id, folder_id, type, title, description, why_i_like, tags, rating, source_url, file_path,
      status, created_by, agent_name, agent_written, size_bytes, width, height, duration_sec,
      dominant_colors, analysis_status, analysis_error, comments, trashed, created_at, updated_at
    ) VALUES (
      @id, @folderId, @type, @title, @description, @whyILike, @tags, @rating, @sourceUrl, @filePath,
      @status, @createdBy, @agentName, @agentWritten, @sizeBytes, @width, @height, @durationSec,
      @dominantColors, @analysisStatus, @analysisError, @comments, @trashed, @createdAt, @updatedAt
    )`,
  ).run({
    id: item.id,
    folderId: item.folderId,
    type: item.type,
    title: item.title,
    description: item.description,
    whyILike: item.whyILike,
    tags: JSON.stringify(item.tags),
    rating: item.rating,
    sourceUrl: item.sourceUrl,
    filePath: item.filePath,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    agentWritten: item.agentWritten ? 1 : 0,
    sizeBytes: item.sizeBytes,
    width: item.width,
    height: item.height,
    durationSec: item.durationSec,
    dominantColors: JSON.stringify(item.dominantColors),
    analysisStatus: item.analysisStatus,
    analysisError: item.analysisError,
    comments: JSON.stringify(item.comments ?? []),
    trashed: item.trashed ? 1 : 0,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
}

const ITEM_UPDATABLE: Record<string, string> = {
  folderId: 'folder_id',
  type: 'type',
  title: 'title',
  description: 'description',
  whyILike: 'why_i_like',
  tags: 'tags',
  rating: 'rating',
  sourceUrl: 'source_url',
  filePath: 'file_path',
  status: 'status',
  createdBy: 'created_by',
  agentName: 'agent_name',
  agentWritten: 'agent_written',
  sizeBytes: 'size_bytes',
  width: 'width',
  height: 'height',
  durationSec: 'duration_sec',
  dominantColors: 'dominant_colors',
  analysisStatus: 'analysis_status',
  analysisError: 'analysis_error',
  comments: 'comments',
  trashed: 'trashed',
};

function itemParam(key: string, value: unknown): unknown {
  if (key === 'tags' || key === 'dominantColors' || key === 'comments') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export function updateItemRow(db: Database, id: string, patch: Partial<Item>): void {
  const keys = Object.keys(patch).filter(
    (key) => key in ITEM_UPDATABLE && patch[key as keyof Item] !== undefined,
  );
  if (keys.length === 0) return;
  const assignments = keys.map((key) => `${ITEM_UPDATABLE[key]} = ?`);
  const params = keys.map((key) => itemParam(key, patch[key as keyof Item]));
  db.prepare(
    `UPDATE items SET ${assignments.join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).run(...params, id);
}

export function getItemById(db: Database, id: string): Item | null {
  const row = db.prepare(`${ITEM_SELECT} WHERE i.id = ?`).get(id) as ItemRow | undefined;
  return row ? toItem(row) : null;
}

export function getItemFilePathAndType(
  db: Database,
  id: string,
): { filePath: string | null; type: string } | null {
  const row = db.prepare('SELECT file_path, type FROM items WHERE id = ?').get(id) as
    { file_path: string | null; type: string } | undefined;
  return row ? { filePath: row.file_path, type: row.type } : null;
}

export interface ItemFilters {
  folderId?: string | null;
  /** Exact display path filter; pairs with `includeSubfolders`. */
  folderPath?: string;
  /** Match the folder and all of its descendants (root → leaf). */
  includeSubfolders?: boolean;
  folderPathPrefix?: string;
  type?: ItemType;
  tag?: string;
  minRating?: number;
  status?: ItemStatus;
  createdBy?: 'user' | 'agent';
  includeTrashed?: boolean;
  sort?: 'newest' | 'rating' | 'mostUsed';
  limit?: number;
  offset?: number;
  ids?: string[];
}

/**
 * When `includeSubfolders` is set with a folderId, resolve its display path and
 * drop the exact-id clause so descendants are not filtered out again.
 */
function withSubfolderPath(db: Database, filters: ItemFilters): ItemFilters {
  if (
    !filters.includeSubfolders ||
    filters.folderPath !== undefined ||
    filters.folderId === undefined ||
    filters.folderId === null
  ) {
    return filters;
  }
  const row = db.prepare('SELECT path FROM folders WHERE id = ?').get(filters.folderId) as
    | { path: string }
    | undefined;
  if (!row) return filters;
  const resolved: ItemFilters = { ...filters, folderPath: row.path };
  delete resolved.folderId;
  return resolved;
}

function itemWhere(filters: ItemFilters): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (!filters.includeTrashed) clauses.push('i.trashed = 0');
  if (filters.folderId !== undefined) {
    clauses.push('i.folder_id IS ?');
    params.push(filters.folderId ?? null);
  }
  if (filters.folderPath !== undefined) {
    if (filters.includeSubfolders) {
      // Parameterised on both sides: no user text is concatenated into SQL.
      clauses.push("(f.path = ? OR f.path LIKE ? || '/%')");
      params.push(filters.folderPath, filters.folderPath);
    } else {
      clauses.push('f.path = ?');
      params.push(filters.folderPath);
    }
  }
  if (filters.folderPathPrefix !== undefined) {
    clauses.push('(f.path = ? OR f.path LIKE ?)');
    params.push(filters.folderPathPrefix, `${filters.folderPathPrefix}/%`);
  }
  if (filters.type !== undefined) {
    clauses.push('i.type = ?');
    params.push(filters.type);
  }
  if (filters.tag !== undefined) {
    clauses.push('EXISTS (SELECT 1 FROM json_each(i.tags) WHERE value = ?)');
    params.push(filters.tag);
  }
  if (filters.minRating !== undefined) {
    clauses.push('i.rating >= ?');
    params.push(filters.minRating);
  }
  if (filters.status !== undefined) {
    clauses.push('i.status = ?');
    params.push(filters.status);
  }
  if (filters.createdBy !== undefined) {
    clauses.push('i.created_by = ?');
    params.push(filters.createdBy);
  }
  if (filters.ids !== undefined) {
    if (filters.ids.length === 0) clauses.push('0 = 1');
    else {
      clauses.push(`i.id IN (${filters.ids.map(() => '?').join(', ')})`);
      params.push(...filters.ids);
    }
  }
  return {
    sql: clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

function itemOrder(sort: ItemFilters['sort']): string {
  switch (sort) {
    case 'rating':
      return ' ORDER BY i.rating DESC, i.created_at DESC';
    case 'mostUsed':
      return ' ORDER BY usage_count DESC, i.created_at DESC';
    default:
      return ' ORDER BY i.created_at DESC';
  }
}

export function listItems(db: Database, filters: ItemFilters = {}): Item[] {
  const where = itemWhere(withSubfolderPath(db, filters));
  const sql =
    `${ITEM_SELECT} LEFT JOIN (SELECT item_id, COUNT(*) AS usage_count FROM usage_log GROUP BY item_id) uc ON uc.item_id = i.id` +
    `${where.sql}${itemOrder(filters.sort)} LIMIT ? OFFSET ?`;
  const rows = db
    .prepare(sql)
    .all(...where.params, filters.limit ?? 20, filters.offset ?? 0) as ItemRow[];
  return rows.map(toItem);
}

export function countItems(db: Database, filters: ItemFilters = {}): number {
  const where = itemWhere(withSubfolderPath(db, filters));
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total FROM items i LEFT JOIN folders f ON f.id = i.folder_id${where.sql}`,
    )
    .get(...where.params) as { total: number };
  return row.total;
}

/** FTS MATCH with sanitised query plus optional filters (DATA_MODEL.md §2). */
export function searchItems(db: Database, match: string, filters: ItemFilters = {}): Item[] {
  const where = itemWhere(withSubfolderPath(db, filters));
  const clauses = where.sql ? [where.sql.slice(' WHERE '.length)] : [];
  // FTS5 MATCH requires the real table name — an alias (`fts`) is rejected by
  // SQLite with "no such column: fts", which silently pushed every search into
  // the LIKE fallback (no tags/folder names, no multi-word queries).
  clauses.unshift('items_fts MATCH ?');
  const params = [match, ...where.params];
  const sql =
    `SELECT i.*, f.path AS folder_path FROM items_fts fts ` +
    `JOIN items i ON i.rowid = fts.rowid LEFT JOIN folders f ON f.id = i.folder_id ` +
    `WHERE ${clauses.join(' AND ')}${itemOrder(filters.sort)} LIMIT ? OFFSET ?`;
  const rows = db
    .prepare(sql)
    .all(...params, filters.limit ?? 20, filters.offset ?? 0) as ItemRow[];
  return rows.map(toItem);
}

export function rebuildFts(db: Database): void {
  db.transaction(() => {
    db.prepare('DELETE FROM items_fts').run();
    db.prepare(
      `INSERT INTO items_fts(rowid, title, description, why_i_like, tags_text, folder_path)
       SELECT i.rowid, i.title, i.description, i.why_i_like,
         COALESCE((SELECT group_concat(value, ' ') FROM json_each(i.tags)), ''),
         COALESCE(f.path, '')
       FROM items i LEFT JOIN folders f ON f.id = i.folder_id`,
    ).run();
  })();
}

export function deleteItemRow(db: Database, id: string): void {
  db.prepare('DELETE FROM items WHERE id = ?').run(id);
}

export function itemsForFolderIds(db: Database): Array<{ id: string; path: string }> {
  return db.prepare('SELECT id, path FROM folders').all() as Array<{ id: string; path: string }>;
}

// ------------------------------------------------------------------ frames ---

export function replaceFrames(db: Database, itemId: string, frames: ItemFrame[]): void {
  db.transaction(() => {
    db.prepare('DELETE FROM item_frames WHERE item_id = ?').run(itemId);
    const insert = db.prepare(
      `INSERT INTO item_frames (id, item_id, frame_index, timestamp_sec, file_path, is_scene_cut)
       VALUES (@id, @itemId, @frameIndex, @timestampSec, @filePath, @isSceneCut)`,
    );
    for (const frame of frames) {
      insert.run({
        id: frame.id,
        itemId,
        frameIndex: frame.frameIndex,
        timestampSec: frame.timestampSec,
        filePath: frame.filePath,
        isSceneCut: frame.isSceneCut ? 1 : 0,
      });
    }
  })();
}

export function getFrameByIndex(db: Database, itemId: string, frameIndex: number): string | null {
  const row = db
    .prepare('SELECT file_path FROM item_frames WHERE item_id = ? AND frame_index = ?')
    .get(itemId, frameIndex) as { file_path: string } | undefined;
  return row?.file_path ?? null;
}

export function countFrames(db: Database, itemId: string): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM item_frames WHERE item_id = ?').get(itemId) as {
    n: number;
  };
  return row.n;
}

export function listFrames(db: Database, itemId: string): ItemFrame[] {
  const rows = db
    .prepare('SELECT * FROM item_frames WHERE item_id = ? ORDER BY frame_index ASC')
    .all(itemId) as Array<{
    id: string;
    item_id: string;
    frame_index: number;
    timestamp_sec: number;
    file_path: string;
    is_scene_cut: number;
  }>;
  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    frameIndex: row.frame_index,
    timestampSec: row.timestamp_sec,
    filePath: row.file_path,
    isSceneCut: row.is_scene_cut === 1,
  }));
}

// -------------------------------------------------------------- moodboards ---

export function insertBoard(db: Database, board: Moodboard): void {
  db.prepare(
    `INSERT INTO moodboards (id, name, description, created_at, updated_at)
     VALUES (@id, @name, @description, @createdAt, @updatedAt)`,
  ).run(board);
}

export function getBoard(db: Database, id: string): Moodboard | null {
  const row = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM moodboard_items mi WHERE mi.moodboard_id = m.id) AS item_count
       FROM moodboards m WHERE m.id = ?`,
    )
    .get(id) as
    | (Omit<Moodboard, 'createdAt' | 'updatedAt'> & {
        created_at: string;
        updated_at: string;
        item_count: number;
      })
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    itemCount: row.item_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listBoards(db: Database): Moodboard[] {
  const rows = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM moodboard_items mi WHERE mi.moodboard_id = m.id) AS item_count
       FROM moodboards m ORDER BY m.name COLLATE NOCASE ASC`,
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    created_at: string;
    updated_at: string;
    item_count: number;
  }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    itemCount: row.item_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function updateBoard(db: Database, id: string, patch: Partial<Moodboard>): void {
  const keys = (['name', 'description'] as const).filter((key) => patch[key] !== undefined);
  if (keys.length === 0) return;
  db.prepare(
    `UPDATE moodboards SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).run(...keys.map((key) => patch[key]), id);
}

export function deleteBoard(db: Database, id: string): void {
  db.prepare('DELETE FROM moodboards WHERE id = ?').run(id);
}

export function addBoardItem(
  db: Database,
  boardId: string,
  itemId: string,
  note: string,
  sortOrder: number,
): void {
  db.prepare(
    `INSERT INTO moodboard_items (moodboard_id, item_id, note, sort_order) VALUES (?, ?, ?, ?)`,
  ).run(boardId, itemId, note, sortOrder);
}

export function removeBoardItem(db: Database, boardId: string, itemId: string): void {
  db.prepare('DELETE FROM moodboard_items WHERE moodboard_id = ? AND item_id = ?').run(
    boardId,
    itemId,
  );
}

export function listBoardItems(db: Database, boardId: string): MoodboardItem[] {
  return db
    .prepare(
      `SELECT mi.item_id AS itemId, mi.note, mi.sort_order AS sortOrder,
              i.title, i.type, i.file_path AS filePath
       FROM moodboard_items mi JOIN items i ON i.id = mi.item_id
       WHERE mi.moodboard_id = ? ORDER BY mi.sort_order ASC`,
    )
    .all(boardId) as MoodboardItem[];
}

export function boardItemExists(db: Database, boardId: string, itemId: string): boolean {
  return (
    db
      .prepare('SELECT 1 FROM moodboard_items WHERE moodboard_id = ? AND item_id = ?')
      .get(boardId, itemId) !== undefined
  );
}

/** Update a single item's note on a board; returns false when it is not on it. */
export function updateMoodboardItemNote(
  db: Database,
  boardId: string,
  itemId: string,
  note: string,
): boolean {
  const result = db
    .prepare(
      'UPDATE moodboard_items SET note = ? WHERE moodboard_id = ? AND item_id = ?',
    )
    .run(note, boardId, itemId);
  return result.changes > 0;
}

export function reorderBoardItems(db: Database, boardId: string, itemIds: string[]): void {
  const update = db.prepare(
    'UPDATE moodboard_items SET sort_order = ? WHERE moodboard_id = ? AND item_id = ?',
  );
  db.transaction(() => {
    itemIds.forEach((id, index) => update.run(index, boardId, id));
  })();
}

// ------------------------------------------------------------------- usage ---

export function insertUsage(db: Database, row: UsageRow): void {
  db.prepare(
    `INSERT INTO usage_log (id, item_id, agent_name, purpose, outcome, created_at)
     VALUES (@id, @itemId, @agentName, @purpose, @outcome, @createdAt)`,
  ).run({ ...row, outcome: row.outcome });
}

export function getLatestUnknownUsage(
  db: Database,
  itemId: string,
  agentName: string,
): UsageRow | null {
  const row = db
    .prepare(
      `SELECT * FROM usage_log WHERE item_id = ? AND agent_name = ? AND outcome = 'unknown'
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(itemId, agentName) as
    | {
        id: string;
        item_id: string;
        agent_name: string;
        purpose: string;
        outcome: Outcome;
        created_at: string;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        itemId: row.item_id,
        agentName: row.agent_name,
        purpose: row.purpose,
        outcome: row.outcome,
        createdAt: row.created_at,
      }
    : null;
}

export function updateUsagePurpose(db: Database, id: string, purpose: string): void {
  db.prepare('UPDATE usage_log SET purpose = ? WHERE id = ?').run(purpose, id);
}

export function updateUsageOutcome(db: Database, id: string, outcome: Outcome): void {
  db.prepare('UPDATE usage_log SET outcome = ? WHERE id = ?').run(outcome, id);
}

export function getUsageById(db: Database, id: string): UsageRow | null {
  const row = db.prepare('SELECT * FROM usage_log WHERE id = ?').get(id) as
    | {
        id: string;
        item_id: string;
        agent_name: string;
        purpose: string;
        outcome: Outcome;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    itemId: row.item_id,
    agentName: row.agent_name,
    purpose: row.purpose,
    outcome: row.outcome,
    createdAt: row.created_at,
  };
}

export function listUsage(db: Database, itemId: string): UsageRow[] {
  const rows = db
    .prepare('SELECT * FROM usage_log WHERE item_id = ? ORDER BY created_at DESC, rowid DESC')
    .all(itemId) as Array<{
    id: string;
    item_id: string;
    agent_name: string;
    purpose: string;
    outcome: Outcome;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    agentName: row.agent_name,
    purpose: row.purpose,
    outcome: row.outcome,
    createdAt: row.created_at,
  }));
}

export function usageStats(
  db: Database,
  itemId: string,
): { total: number; good: number; bad: number } {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN outcome = 'good' THEN 1 ELSE 0 END) AS good,
        SUM(CASE WHEN outcome = 'bad' THEN 1 ELSE 0 END) AS bad
       FROM usage_log WHERE item_id = ?`,
    )
    .get(itemId) as { total: number; good: number | null; bad: number | null };
  return { total: row.total, good: row.good ?? 0, bad: row.bad ?? 0 };
}

// -------------------------------------------------------------------- jobs ---

export function insertJob(db: Database, job: AnalysisJob): void {
  db.prepare(
    `INSERT INTO analysis_jobs (id, item_id, kind, status, attempts, last_error, created_at, updated_at)
     VALUES (@id, @itemId, @kind, @status, @attempts, @lastError, @createdAt, @updatedAt)`,
  ).run(job);
}

export function getJob(db: Database, id: string): AnalysisJob | null {
  const row = db.prepare('SELECT * FROM analysis_jobs WHERE id = ?').get(id) as
    Record<string, unknown> | undefined;
  return row ? toJob(row) : null;
}

export function getJobByItemId(db: Database, itemId: string): AnalysisJob | null {
  const row = db
    .prepare('SELECT * FROM analysis_jobs WHERE item_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(itemId) as Record<string, unknown> | undefined;
  return row ? toJob(row) : null;
}

function toJob(row: Record<string, unknown>): AnalysisJob {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    kind: String(row.kind),
    status: String(row.status) as AnalysisStatus,
    attempts: Number(row.attempts),
    lastError:
      row.last_error === null || row.last_error === undefined ? null : String(row.last_error),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listJobsByStatus(db: Database, status: AnalysisStatus): AnalysisJob[] {
  const rows = db
    .prepare('SELECT * FROM analysis_jobs WHERE status = ? ORDER BY created_at ASC')
    .all(status) as Array<Record<string, unknown>>;
  return rows.map(toJob);
}

export function updateJob(
  db: Database,
  id: string,
  patch: Partial<Pick<AnalysisJob, 'status' | 'attempts' | 'lastError'>>,
): void {
  const keys = Object.keys(patch) as Array<keyof typeof patch>;
  if (keys.length === 0) return;
  const columns: Record<string, string> = {
    status: 'status',
    attempts: 'attempts',
    lastError: 'last_error',
  };
  db.prepare(
    `UPDATE analysis_jobs SET ${keys.map((key) => `${columns[key]} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).run(...keys.map((key) => patch[key]), id);
}

export function resetRunningJobs(db: Database): void {
  db.prepare(
    "UPDATE analysis_jobs SET status = 'pending', updated_at = datetime('now') WHERE status = 'running'",
  ).run();
}

export function resetRunningItemAnalysis(db: Database): void {
  db.prepare(
    "UPDATE items SET analysis_status = 'pending', updated_at = datetime('now') WHERE analysis_status = 'running'",
  ).run();
}

export function deleteJob(db: Database, id: string): void {
  db.prepare('DELETE FROM analysis_jobs WHERE id = ?').run(id);
}

// ----------------------------------------------------------------- settings ---

export function getSettings(db: Database, homeDir: string): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const read = <T>(key: string, fallback: T): T => {
    const raw = values.get(key);
    if (raw === undefined) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    libraryLocation: read('library_location', homeDir),
    uploadLimitMb: read('upload_limit_mb', 2048),
    autoApprove: read('auto_approve', false),
    autoApproveFolderId: read('auto_approve_folder_id', null),
    theme: read('theme', 'dark'),
    reducedMotion: read('reduced_motion', false),
    analysisConcurrency: read('analysis_concurrency', 1),
    hideAgentBadge: read('hide_agent_badge', false),
    linksEnabled: read('links_enabled', true),
    aiProtocol: read('ai_protocol', 'openai'),
    aiBaseUrl: read('ai_base_url', ''),
    aiModel: read('ai_model', ''),
    aiSupportsImages: read('ai_supports_images', false),
    aiTimeoutMs: read('ai_timeout_ms', 180_000),
    aiAllowPrivate: read('ai_allow_private', false),
    aiAutoCompact: read('ai_auto_compact', true),
    aiMaxContextMessages: read('ai_max_context_messages', 12),
    aiAgentSteps: read('ai_agent_steps', 8),
  };
}

export function putSetting(db: Database, key: string, value: unknown): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, JSON.stringify(value));
}

export function wipeIndexData(db: Database): void {
  db.transaction(() => {
    db.prepare('DELETE FROM moodboard_items').run();
    db.prepare('DELETE FROM usage_log').run();
    db.prepare('DELETE FROM item_frames').run();
    db.prepare('DELETE FROM analysis_jobs').run();
    db.prepare('DELETE FROM items').run();
    db.prepare('DELETE FROM folders').run();
  })();
}
