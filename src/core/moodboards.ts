import { randomUUID } from 'node:crypto';
import {
  addBoardItem,
  boardItemExists,
  deleteBoard,
  getBoard,
  getItemById,
  insertBoard,
  listBoardItems,
  listBoards,
  removeBoardItem,
  reorderBoardItems,
  updateBoard,
  updateMoodboardItemNote,
} from '../db/repos.js';
import { AppError, type CoreContext, type Moodboard } from '../types.js';

function boardNotFound(id: string): AppError {
  return new AppError(
    'NOT_FOUND',
    404,
    `Moodboard '${id}' not found. Use list_moodboards to find it.`,
  );
}

export function createBoard(ctx: CoreContext, name: string, description = ''): Moodboard {
  const board: Moodboard = {
    id: randomUUID(),
    name,
    description,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  insertBoard(ctx.db, board);
  ctx.events.emit('moodboard.changed', { id: board.id });
  return getBoard(ctx.db, board.id) ?? board;
}

export function getBoards(ctx: CoreContext): Moodboard[] {
  return listBoards(ctx.db);
}

export function getBoardDetail(ctx: CoreContext, id: string): Record<string, unknown> {
  const board = getBoard(ctx.db, id);
  if (!board) throw boardNotFound(id);
  const items = listBoardItems(ctx.db, id).map((item) => ({
    itemId: item.itemId,
    title: item.title,
    type: item.type,
    note: item.note,
    thumbnailPath:
      item.filePath &&
      item.type !== undefined &&
      ['video', 'image', 'gif'].includes(item.type)
        ? `${item.filePath}.analysis/thumb.jpg`
        : null,
    filePath: item.filePath,
  }));
  return { id: board.id, name: board.name, description: board.description, items };
}

export function renameBoard(
  ctx: CoreContext,
  id: string,
  patch: Partial<Pick<Moodboard, 'name' | 'description'>>,
): Moodboard {
  if (!getBoard(ctx.db, id)) throw boardNotFound(id);
  updateBoard(ctx.db, id, patch);
  ctx.events.emit('moodboard.changed', { id });
  return getBoard(ctx.db, id) as Moodboard;
}

export function deleteBoardById(ctx: CoreContext, id: string): void {
  if (!getBoard(ctx.db, id)) throw boardNotFound(id);
  deleteBoard(ctx.db, id);
  ctx.events.emit('moodboard.changed', { id });
}

export function addItemToBoard(ctx: CoreContext, boardId: string, itemId: string, note = ''): void {
  if (!getBoard(ctx.db, boardId)) throw boardNotFound(boardId);
  if (!getItemById(ctx.db, itemId)) {
    throw new AppError('NOT_FOUND', 404, `Item '${itemId}' not found.`);
  }
  if (boardItemExists(ctx.db, boardId, itemId)) {
    throw new AppError('CONFLICT', 409, 'That item is already on this moodboard.');
  }
  const nextOrder = listBoardItems(ctx.db, boardId).length;
  addBoardItem(ctx.db, boardId, itemId, note, nextOrder);
  ctx.events.emit('moodboard.changed', { id: boardId });
}

export function removeItemFromBoard(ctx: CoreContext, boardId: string, itemId: string): void {
  removeBoardItem(ctx.db, boardId, itemId);
  ctx.events.emit('moodboard.changed', { id: boardId });
}

/** Edit the note attached to one item on a board (bounded, plain text). */
export function setBoardItemNote(
  ctx: CoreContext,
  boardId: string,
  itemId: string,
  note: string,
): { ok: true; note: string } {
  if (!getBoard(ctx.db, boardId)) throw boardNotFound(boardId);
  if (typeof note !== 'string') {
    throw new AppError('VALIDATION_ERROR', 400, 'note must be a string.');
  }
  const clean = note.slice(0, 4000);
  if (!boardItemExists(ctx.db, boardId, itemId)) {
    throw new AppError(
      'NOT_FOUND',
      404,
      `Item '${itemId}' is not on moodboard '${boardId}'. Use get_moodboard to see its items.`,
    );
  }
  updateMoodboardItemNote(ctx.db, boardId, itemId, clean);
  ctx.events.emit('moodboard.changed', { id: boardId, itemId });
  return { ok: true, note: clean };
}

export function reorderBoard(ctx: CoreContext, boardId: string, itemIds: string[]): void {
  if (!getBoard(ctx.db, boardId)) throw boardNotFound(boardId);
  reorderBoardItems(ctx.db, boardId, itemIds);
  ctx.events.emit('moodboard.changed', { id: boardId });
}
