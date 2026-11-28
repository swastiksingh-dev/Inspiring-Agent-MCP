import { z } from 'zod';
import { getFolderById, getItemById, updateItemRow } from '../db/repos.js';
import { addComment, removeComment, updateItem } from '../core/items.js';
import { readFolderTaste, writeFolderTaste } from '../core/folders.js';
import { saveAgentItem } from '../core/inbox.js';
import { permanentDeleteItem } from '../core/trash.js';
import { AppError, type CoreContext } from '../types.js';
import { recordUndo, takeUndo } from './apply-log.js';

const schema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('taste'), folderId: z.string().min(1), content: z.string().max(200_000) }),
  z.object({
    kind: z.literal('item'),
    itemId: z.string().min(1),
    patch: z.object({
      title: z.string().min(1).optional(),
      description: z.string().optional(),
      whyILike: z.string().optional(),
    }),
  }),
  z.object({ kind: z.literal('tags'), itemId: z.string().min(1), tags: z.array(z.string()).max(50) }),
  z.object({
    kind: z.literal('comment'),
    itemId: z.string().min(1),
    text: z.string().min(1).max(4000),
    timestampSec: z.number().min(0).optional(),
  }),
  z.object({
    kind: z.literal('note'),
    title: z.string().min(1).max(200),
    text: z.string().min(1).max(1_000_000),
    folderPath: z.string().optional(),
  }),
]);

export interface ApplyResult {
  ok: true;
  id?: string;
  status?: string;
  undoToken: string;
}

/** Apply only a proposal the user explicitly accepted. Always returns a one-shot undo token. */
export async function applyProposal(ctx: CoreContext, input: unknown): Promise<ApplyResult> {
  const proposal = schema.parse(input);
  switch (proposal.kind) {
    case 'taste': {
      const folder = getFolderById(ctx.db, proposal.folderId);
      if (!folder) throw new AppError('NOT_FOUND', 404, 'That folder no longer exists.');
      const before = (await readFolderTaste(ctx, proposal.folderId)).content;
      await writeFolderTaste(ctx, proposal.folderId, proposal.content);
      return {
        ok: true,
        undoToken: recordUndo({ kind: 'taste', folderId: proposal.folderId, before }),
      };
    }
    case 'item':
    case 'tags': {
      const item = getItemById(ctx.db, proposal.itemId);
      if (!item) throw new AppError('NOT_FOUND', 404, 'That reference no longer exists.');
      if (proposal.kind === 'item') {
        const before: Record<string, unknown> = {};
        for (const key of ['title', 'description', 'whyILike'] as const) {
          if (proposal.patch[key] !== undefined) before[key] = item[key];
        }
        const updated = await updateItem(ctx, proposal.itemId, proposal.patch);
        updateItemRow(ctx.db, proposal.itemId, { agentWritten: true });
        return {
          ok: true,
          id: updated.id,
          undoToken: recordUndo({ kind: 'item', itemId: proposal.itemId, before }),
        };
      }
      const before = [...item.tags];
      const updated = await updateItem(ctx, proposal.itemId, { tags: proposal.tags });
      updateItemRow(ctx.db, proposal.itemId, { agentWritten: true });
      return {
        ok: true,
        id: updated.id,
        undoToken: recordUndo({ kind: 'tags', itemId: proposal.itemId, before }),
      };
    }
    case 'comment': {
      const comment = await addComment(ctx, proposal.itemId, proposal.text, 'ai', proposal.timestampSec ?? null);
      return {
        ok: true,
        id: comment.id,
        undoToken: recordUndo({ kind: 'comment', itemId: proposal.itemId, commentId: comment.id }),
      };
    }
    case 'note': {
      const saved = await saveAgentItem(
        ctx,
        {
          kind: 'textNote',
          title: proposal.title,
          text: proposal.text,
          folderPath: proposal.folderPath,
        },
        'in-app-ai',
      );
      return {
        ok: true,
        id: saved.id,
        status: saved.status,
        undoToken: recordUndo({ kind: 'note', itemId: saved.id }),
      };
    }
  }
}

/** Reverse one applied proposal. The token is consumed, so it can only be used once. */
export async function revertProposal(ctx: CoreContext, token: string): Promise<{ ok: true; reverted: string }> {
  const entry = takeUndo(token);
  if (!entry) throw new AppError('NOT_FOUND', 404, 'That change can no longer be reverted. Restart the server or re-apply it.');
  switch (entry.kind) {
    case 'taste':
      await writeFolderTaste(ctx, entry.folderId, entry.before);
      break;
    case 'item':
    case 'tags':
      await updateItem(ctx, entry.itemId, entry.before as Parameters<typeof updateItem>[2]);
      break;
    case 'comment':
      await removeComment(ctx, entry.itemId, entry.commentId);
      break;
    case 'note':
      await permanentDeleteItem(ctx, entry.itemId);
      break;
  }
  return { ok: true, reverted: entry.kind };
}
