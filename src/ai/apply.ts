import { z } from 'zod';
import { getFolderById, getItemById, updateItemRow } from '../db/repos.js';
import { updateItem, addComment } from '../core/items.js';
import { writeFolderTaste } from '../core/folders.js';
import { saveAgentItem } from '../core/inbox.js';
import { AppError, type CoreContext } from '../types.js';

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

/** Apply only a proposal the user explicitly accepted. AI has no direct write tool. */
export async function applyProposal(ctx: CoreContext, input: unknown): Promise<{ ok: true; id?: string; status?: string }> {
  const proposal = schema.parse(input);
  switch (proposal.kind) {
    case 'taste': {
      if (!getFolderById(ctx.db, proposal.folderId)) {
        throw new AppError('NOT_FOUND', 404, 'That folder no longer exists.');
      }
      await writeFolderTaste(ctx, proposal.folderId, proposal.content);
      return { ok: true };
    }
    case 'item':
    case 'tags': {
      if (!getItemById(ctx.db, proposal.itemId)) {
        throw new AppError('NOT_FOUND', 404, 'That reference no longer exists.');
      }
      const patch = proposal.kind === 'item' ? proposal.patch : { tags: proposal.tags };
      const updated = await updateItem(ctx, proposal.itemId, patch);
      // Mark the edit as AI-written until a human confirms it in the editor.
      updateItemRow(ctx.db, proposal.itemId, { agentWritten: true });
      return { ok: true, id: updated.id };
    }
    case 'comment': {
      const comment = await addComment(ctx, proposal.itemId, proposal.text, 'ai', proposal.timestampSec ?? null);
      return { ok: true, id: comment.id };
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
      return { ok: true, id: saved.id, status: saved.status };
    }
  }
}
