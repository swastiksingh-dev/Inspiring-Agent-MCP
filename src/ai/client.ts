import { promises as fs } from 'node:fs';
import { AppError, type AiChatMessage, type CoreContext } from '../types.js';
import { getItemDetail } from '../core/items.js';
import { getFolderById } from '../db/repos.js';
import { getFolderDetail } from '../core/folders.js';
import { requireAi } from './settings.js';
import { streamProvider, type NormalizedMessage, type ProviderEvent } from './providers.js';
import { AI_INSTRUCTIONS, executeTool, TOOLS } from './tools.js';

export interface ChatInput {
  messages: AiChatMessage[];
  context?: { folderId?: string; itemId?: string; itemIds?: string[] };
  answer?: { questionId: string; values: string[] };
  signal?: AbortSignal;
}

export type ChatEvent =
  | ProviderEvent
  | { type: 'tool_done'; name: string; id: string; input: Record<string, unknown> }
  | { type: 'plan'; steps: string[] }
  | { type: 'compacted'; omitted: number }
  | { type: 'question'; question: Record<string, unknown> }
  | { type: 'edit'; proposal: unknown }
  | { type: 'done'; stopReason: 'complete' | 'awaiting_answer' | 'limit' };

type Emitter = (event: ChatEvent) => void;

function toNormalized(message: AiChatMessage): NormalizedMessage | null {
  if (message.role === 'assistant') {
    return { role: 'assistant', content: message.content, toolCalls: message.toolCalls };
  }
  if (message.role === 'tool') {
    return {
      role: 'tool',
      id: message.toolCallId ?? message.toolName ?? 'tool',
      name: message.toolName ?? 'tool',
      content: message.content,
    };
  }
  return message.content ? { role: 'user', content: message.content } : null;
}

async function readImage(file: string | null): Promise<string | null> {
  if (!file) return null;
  try {
    const data = (await fs.readFile(file)).toString('base64');
    return data.length > 7_000_000 ? null : data;
  } catch {
    return null;
  }
}

/** Attach the selected item's contact sheet + up to 4 frames for vision endpoints. */
async function contextMessages(ctx: CoreContext, allowImages: boolean, context: ChatInput['context']): Promise<NormalizedMessage[]> {
  const output: NormalizedMessage[] = [];
  if (context?.itemId) {
    try {
      const detail = (await getItemDetail(ctx, context.itemId)) as {
        title: string;
        filePath: string | null;
        frames: Array<{ filePath: string | null }>;
        contactSheetPath: string | null;
        description: string;
        whyILike: string;
        comments: Array<{ text: string; timestampSec?: number | null }>;
      };
      const images: string[] = [];
      if (allowImages) {
        const sheet = await readImage(detail.contactSheetPath);
        if (sheet) images.push(sheet);
        for (const frame of detail.frames.slice(0, 4)) {
          const data = await readImage(frame.filePath);
          if (data) images.push(data);
        }
      }
      output.push({
        role: 'user',
        content: `Selected reference: ${detail.title}\nDescription: ${detail.description || '(none)'}\nWhy I like it: ${detail.whyILike || '(none)'}\nComments: ${detail.comments.map((c) => c.text).join(' | ') || '(none)'}\n${images.length ? 'Attached: contact sheet and up to 4 key frames.' : 'No images attached (text-only mode).'}`,
        ...(images.length ? { images } : {}),
      });
    } catch {
      // A stale selection must never break the chat.
    }
  } else if (context?.folderId) {
    try {
      const folder = getFolderById(ctx.db, context.folderId ?? '');
      if (folder) {
        const detail = await getFolderDetail(ctx, folder.path);
        output.push({
          role: 'user',
          content: `Current folder: ${detail.folder.name}\nInherited taste:\n${detail.inheritedTaste.map((level) => `[${level.level}] ${level.content}`).join('\n\n')}\nItems: ${detail.items.map((item) => `- ${item.title} (${item.type})`).join('\n')}`,
        });
      }
    } catch {
      // Ignore an unavailable folder context.
    }
  }
    // @-mentioned references from the user, in addition to the route context.
    for (const itemId of (context?.itemIds ?? []).slice(0, 3)) {
      try {
        const detail = (await getItemDetail(ctx, itemId)) as {
          title: string;
          description: string;
          whyILike: string;
          frames: Array<{ filePath: string | null }>;
          contactSheetPath: string | null;
        };
        const images: string[] = [];
        if (allowImages) {
          const sheet = await readImage(detail.contactSheetPath);
          if (sheet) images.push(sheet);
          for (const frame of detail.frames.slice(0, 2)) {
            const data = await readImage(frame.filePath);
            if (data) images.push(data);
          }
        }
        output.push({
          role: 'user',
          content: `@-mentioned reference: ${detail.title}\nDescription: ${detail.description || '(none)'}\nWhy I like it: ${detail.whyILike || '(none)'}`,
          ...(images.length ? { images } : {}),
        });
      } catch {
        // A stale mention must never break the chat.
      }
    }
  return output;
}

/** One chat turn: stream tokens, execute read tools, stop at the first user-facing interaction. */
export async function runChat(ctx: CoreContext, input: ChatInput, emit: Emitter): Promise<void> {
  const { settings, key } = await requireAi(ctx);
  const full: NormalizedMessage[] = [
    ...(await contextMessages(ctx, settings.supportsImages, input.context)),
    ...input.messages.map(toNormalized).filter((m): m is NormalizedMessage => m !== null),
  ];
  let messages = full;
  if (
    settings.autoCompact &&
    (full.length > settings.maxContextMessages || JSON.stringify(full).length > 60_000)
  ) {
    const tail = full.slice(-settings.maxContextMessages);
    const omitted = full.length - tail.length;
    messages = [
      ...(full[0] ? [full[0]] : []),
      {
        role: 'user',
        content: `[Auto-compact: ${omitted} earlier messages were omitted to keep this run focused and cheap. Ask the user if you need them.]`,
      },
      ...tail,
    ];
    emit({ type: 'compacted', omitted });
  }
  if (input.answer) {
    messages.push({
      role: 'tool',
      id: input.answer.questionId,
      name: 'ask_question',
      content: `The user chose: ${input.answer.values.join(', ')}`,
    });
  }

  const MAX_TURNS = settings.agentSteps;
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const calls: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];
    let text = '';
    let streamedDone = false;
    await streamProvider(
      settings.protocol,
      {
        baseUrl: settings.baseUrl,
        model: settings.model,
        key,
        messages,
        tools: TOOLS,
        maxTokens: 4096,
        timeoutMs: settings.timeoutMs,
        system: AI_INSTRUCTIONS,
        signal: input.signal,
      },
      (event: ProviderEvent) => {
        if (input.signal?.aborted) {
          throw new AppError('AI_CANCELLED', 499, 'Stopped by the user.');
        }
        if (event.type === 'token') {
          text += event.text;
          emit({ type: 'token', text: event.text });
        } else if (event.type === 'tool') {
          calls.push(event.call);
        } else if (event.type === 'done') {
          streamedDone = true;
        }
      },
    );
    if (!streamedDone) throw new AppError('AI_UPSTREAM', 502, 'The AI stream ended before completion. Try again.');

    if (calls.length === 0) {
      emit({ type: 'done', stopReason: 'complete' });
      return;
    }
    messages.push({ role: 'assistant', content: text, toolCalls: calls });

    let interactive = false;
    for (const call of calls) {
      emit({ type: 'tool_done', name: call.name, id: call.id, input: call.input });
      const result = await executeTool(ctx, { id: call.id, name: call.name, input: call.input }, settings.supportsImages);
      if (result.plan) {
        emit({ type: 'plan', steps: result.plan });
      }
      if (result.interactive?.type === 'question') {
        emit({ type: 'question', question: result.interactive.question ?? {} });
        interactive = true;
      } else if (result.interactive?.type === 'edit' && result.interactive.proposal) {
        emit({ type: 'edit', proposal: result.interactive.proposal });
        interactive = true;
      } else if (result.images?.length) {
        messages.push({ role: 'user', content: result.content, images: result.images });
      } else {
        messages.push({
          role: 'tool',
          id: call.id,
          name: call.name,
          content: result.content,
        });
      }
    }
    if (interactive) {
      emit({ type: 'done', stopReason: 'awaiting_answer' });
      return;
    }
  }
  emit({ type: 'done', stopReason: 'limit' });
}

/** Minimal call used by Settings → Test connection. No tools, no library data. */
export async function testConnection(ctx: CoreContext): Promise<{ ok: true; model: string }> {
  const { settings, key } = await requireAi(ctx);
  let reply = '';
  await streamProvider(
    settings.protocol,
    {
      baseUrl: settings.baseUrl,
      model: settings.model,
      key,
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      tools: [],
      maxTokens: 512,
      timeoutMs: settings.timeoutMs,
      system: 'You are a connectivity test. Reply with exactly: OK',
    },
    (event) => {
      if (event.type === 'token' || event.type === 'thinking') reply += event.text;
    },
  );
  if (!reply.trim()) {
    throw new AppError('AI_UPSTREAM', 502, 'The endpoint responded but returned no text.');
  }
  return { ok: true, model: settings.model };
}
