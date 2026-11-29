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

/**
 * Browser history stores tool calls as chips on the assistant entry but does
 * not persist the matching tool result. Strict providers reject a tool_use /
 * tool_call with no result, so we reconstruct a neutral result in that case.
 */
const PLACEHOLDER_RESULT =
  'The result from this tool call is no longer in the chat history. Call the library tools again if you need it.';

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

/** Every assistant tool call must be followed by its result before the next request. */
function reconcileToolResults(messages: NormalizedMessage[]): NormalizedMessage[] {
  const out: NormalizedMessage[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    out.push(message);
    if (message.role !== 'assistant' || !message.toolCalls?.length) continue;
    const present = new Set<string>();
    for (let j = i + 1; j < messages.length; j += 1) {
      const next = messages[j];
      if (next.role !== 'tool') break;
      present.add(next.id);
    }
    for (const call of message.toolCalls) {
      if (!present.has(call.id)) {
        out.push({ role: 'tool', id: call.id, name: call.name, content: PLACEHOLDER_RESULT });
      }
    }
  }
  return out;
}

/**
 * The answer to ask_question belongs to the matching tool call, not to a new
 * orphan tool message. If the call is no longer in the history, send it as
 * ordinary user text instead — strict providers reject orphan tool results.
 */
function injectAnswer(
  messages: NormalizedMessage[],
  answer: ChatInput['answer'],
): NormalizedMessage[] {
  if (!answer) return messages;
  const content = `The user chose: ${answer.values.join(', ')}`;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === 'tool' && message.id === answer.questionId) {
      return messages.map((item, index) => (index === i ? { ...item, content } : item));
    }
  }
  return [...messages, { role: 'user', content }];
}

interface MessageUnit {
  items: NormalizedMessage[];
}

/** Keep an assistant tool-call message and all of its tool results together. */
function toUnits(messages: NormalizedMessage[]): MessageUnit[] {
  const units: MessageUnit[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (message.role === 'assistant' && message.toolCalls?.length) {
      const items: NormalizedMessage[] = [message];
      while (i + 1 < messages.length && messages[i + 1].role === 'tool') {
        items.push(messages[i + 1]);
        i += 1;
      }
      units.push({ items });
    } else {
      units.push({ items: [message] });
    }
  }
  return units;
}

/** Auto-compact without ever splitting a tool-call/tool-result pair. */
function compactMessages(
  full: NormalizedMessage[],
  maxContextMessages: number,
  emit: Emitter,
): NormalizedMessage[] {
  const tooLarge = JSON.stringify(full).length > 60_000;
  const limit = tooLarge ? Math.max(4, Math.floor(maxContextMessages / 2)) : maxContextMessages;
  if (full.length <= limit && !tooLarge) return full;
  const units = toUnits(full);
  const head = units[0]?.items ?? [];
  const tail: MessageUnit[] = [];
  let count = head.length;
  for (let i = units.length - 1; i >= 1; i -= 1) {
    const size = units[i].items.length;
    if (count + size > limit) break;
    tail.unshift(units[i]);
    count += size;
  }
  const omitted = full.length - count;
  if (omitted <= 0) return full;
  emit({ type: 'compacted', omitted });
  return [
    ...head,
    {
      role: 'user',
      content: `[Auto-compact: ${omitted} earlier messages were omitted to keep this run focused and cheap. Ask the user if you need them.]`,
    },
    ...tail.flatMap((unit) => unit.items),
  ];
}

/** One chat turn: stream tokens, execute read tools, stop at the first user-facing interaction. */
export async function runChat(ctx: CoreContext, input: ChatInput, emit: Emitter): Promise<void> {
  // requireAi resolves the key exactly once and carries it in this turn context.
  const { settings, key } = await requireAi(ctx);
  const full: NormalizedMessage[] = reconcileToolResults([
    ...(await contextMessages(ctx, settings.supportsImages, input.context)),
    ...input.messages.map(toNormalized).filter((m): m is NormalizedMessage => m !== null),
  ]);
  const withAnswer = injectAnswer(full, input.answer);
  const messages = settings.autoCompact
    ? compactMessages(withAnswer, settings.maxContextMessages, emit)
    : withAnswer;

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
        allowPrivate: settings.allowPrivate,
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
    const results: NormalizedMessage[] = [];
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
      }
      // Every call gets a result, including interactive ones: an assistant
      // tool_calls/tool_use turn must never end without its results.
      results.push({
        role: 'tool',
        id: call.id,
        name: call.name,
        content: result.content,
        ...(result.images?.length ? { images: result.images } : {}),
      });
    }
    messages.push(...results);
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
      allowPrivate: settings.allowPrivate,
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
