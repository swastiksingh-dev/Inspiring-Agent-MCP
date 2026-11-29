import { AppError, type AiToolCall } from '../types.js';
import { assertEndpoint } from './endpoint.js';

/** Adapter-neutral request/response. No provider SDK, no extra dependency. */
export type NormalizedMessage =
  | { role: 'user'; content: string; images?: string[] }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | {
      role: 'tool';
      id: string;
      name: string;
      content: string;
      /** Images from a tool are carried INSIDE the tool result, never as a mid-turn user message. */
      images?: string[];
    };

type ToolMessage = Extract<NormalizedMessage, { role: 'tool' }>;

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ProviderRequest {
  baseUrl: string;
  model: string;
  key: string;
  messages: NormalizedMessage[];
  tools: ToolDefinition[];
  maxTokens: number;
  timeoutMs: number;
  system: string;
  /** Mirrors the Settings toggle. Re-checked on every request, not just on save. */
  allowPrivate?: boolean;
  signal?: AbortSignal;
}

export type ProviderEvent =
  | { type: 'token'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: AiToolCall }
  | { type: 'done' };

type Emitter = (event: ProviderEvent) => void;

function endpoint(baseUrl: string, protocol: 'openai' | 'anthropic', allowPrivate: boolean): string {
  const url = new URL(assertEndpoint(baseUrl, allowPrivate));
  const path = protocol === 'openai' ? '/chat/completions' : '/messages';
  // A user may paste either the host root or a full /v1 base. Build via URL so
  // query strings (e.g. Azure api-version) stay before the appended path.
  const versioned = /\/v\d+(\/|$)/.test(url.pathname);
  url.pathname = `${url.pathname.replace(/\/$/, '')}${versioned ? path : `/v1${path}`}`;
  return url.toString();
}

/**
 * Upstream text is untrusted: it can echo headers, the API key, a Windows path
 * or a stack trace. Only one sanitised line is ever passed to the UI.
 */
function safeDetail(text: unknown, max = 200): string {
  const first = String(text ?? '').split(/\r?\n/, 1)[0] ?? '';
  return first
    .replace(/\b(?:sk|rk|pk|api)-[A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9._-]{10,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/x-api-key\s*[:=]\s*\S+/gi, 'x-api-key: [redacted]')
    .replace(/[A-Za-z]:\\[^\s,;]+/g, '[path]')
    .replace(/\/(?:Users|home|tmp|var|mnt|opt)\/[^\s,;]+/g, '[path]')
    .slice(0, max);
}

function upstreamError(status: number): AppError {
  return new AppError(
    'AI_UPSTREAM',
    502,
    `The AI endpoint returned ${status}. Check the endpoint and model in Settings.`,
  );
}

function connectionError(error: unknown): AppError {
  const detail = safeDetail((error as Error | undefined)?.message);
  return new AppError(
    'AI_UPSTREAM',
    502,
    `Could not reach the AI endpoint. ${detail || 'Check the endpoint URL in Settings.'}`,
  );
}

async function streamLines(response: Response, onLine: (line: string) => void): Promise<void> {
  if (!response.body) throw new Error('The endpoint returned no response body.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.startsWith('data:')) onLine(line.slice(5).trim());
    }
  }
  if (buffer.startsWith('data:')) onLine(buffer.slice(5).trim());
}

/**
 * OpenAI-compatible chat format: an assistant tool_calls message is followed
 * by one `role: tool` message per call. Images cannot live in a tool message,
 * so they are emitted as a single user follow-up AFTER the whole tool batch.
 */
function openAiMessages(req: ProviderRequest): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const followUpState: { current: { content: string; images: string[] } | null } = {
    current: null,
  };
  const flushFollowUp = (): void => {
    const pending = followUpState.current;
    if (!pending) return;
    out.push({
      role: 'user',
      content: [
        { type: 'text', text: pending.content },
        ...pending.images.map((data) => ({
          type: 'image_url',
          image_url: { url: `data:image/jpeg;base64,${data}` },
        })),
      ],
    });
    followUpState.current = null;
  };

  for (const message of req.messages) {
    if (message.role !== 'tool') flushFollowUp();
    if (message.role === 'user') {
      if (message.images?.length) {
        out.push({
          role: 'user',
          content: [
            { type: 'text', text: message.content },
            ...message.images.map((data) => ({
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${data}` },
            })),
          ],
        });
      } else {
        out.push({ role: 'user', content: message.content });
      }
    } else if (message.role === 'assistant') {
      if (!message.content && !message.toolCalls?.length) continue;
      const item: Record<string, unknown> = {
        role: 'assistant',
        content: message.content || null,
      };
      if (message.toolCalls?.length) {
        item.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.input) },
        }));
      }
      out.push(item);
    } else {
      out.push({ role: 'tool', tool_call_id: message.id, content: message.content });
      if (message.images?.length) {
        const pending = followUpState.current;
        followUpState.current = {
          content: pending?.content ?? `The ${message.name} tool returned ${message.images.length} image(s).`,
          images: [...(pending?.images ?? []), ...message.images],
        };
      }
    }
  }
  flushFollowUp();
  return out;
}

/** Anthropic requires all tool_result blocks for one assistant turn in a SINGLE user message. */
function anthropicMessages(req: ProviderRequest): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (let i = 0; i < req.messages.length; i += 1) {
    const message = req.messages[i];
    if (message.role === 'tool') {
      const group: ToolMessage[] = [];
      while (i < req.messages.length && req.messages[i].role === 'tool') {
        group.push(req.messages[i] as ToolMessage);
        i += 1;
      }
      i -= 1;
      out.push({
        role: 'user',
        content: group.map((tool) => {
          const blocks: Array<Record<string, unknown>> = [
            { type: 'text', text: tool.content || 'Tool finished.' },
          ];
          for (const data of tool.images ?? []) {
            blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
          }
          return { type: 'tool_result', tool_use_id: tool.id, content: blocks };
        }),
      });
      continue;
    }
    if (message.role === 'user') {
      if (message.images?.length) {
        out.push({
          role: 'user',
          content: [
            { type: 'text', text: message.content },
            ...message.images.map((data) => ({
              type: 'image',
              source: { type: 'base64', media_type: 'image/jpeg', data },
            })),
          ],
        });
      } else {
        out.push({ role: 'user', content: message.content });
      }
    } else {
      if (!message.content && !message.toolCalls?.length) continue;
      const content: Array<Record<string, unknown>> = [];
      if (message.content) content.push({ type: 'text', text: message.content });
      for (const call of message.toolCalls ?? []) {
        content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.input });
      }
      out.push({ role: 'assistant', content: content.length ? content : [{ type: 'text', text: '' }] });
    }
  }
  return out;
}

export async function streamOpenAi(req: ProviderRequest, emit: Emitter): Promise<void> {
  const messages = openAiMessages(req);
  let response: Response;
  try {
    response = await fetch(endpoint(req.baseUrl, 'openai', req.allowPrivate === true), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${req.key}`,
      },
      body: JSON.stringify({
        model: req.model,
        messages: [{ role: 'system', content: req.system }, ...messages],
        tools: req.tools.map((tool) => ({
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
        })),
        max_tokens: req.maxTokens,
        stream: true,
      }),
      signal: req.signal ?? AbortSignal.timeout(req.timeoutMs),
      redirect: 'error',
    });
  } catch (error) {
    throw connectionError(error);
  }
  if (!response.ok) {
    throw upstreamError(response.status);
  }

  const partials = new Map<number, { id: string; name: string; args: string }>();
  await streamLines(response, (line) => {
    if (!line || line === '[DONE]') return;
    let parsed: {
      choices?: Array<{
        delta?: {
          content?: string;
          reasoning?: string;
          tool_calls?: Array<{
            index: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };
    try {
      parsed = JSON.parse(line) as typeof parsed;
    } catch {
      return;
    }
    const delta = parsed.choices?.[0]?.delta;
    // OpenRouter reasoning models stream thinking in `reasoning`; surface it
    // instead of dropping it, so short token budgets still produce a reply.
    if (delta?.reasoning) emit({ type: 'thinking', text: delta.reasoning });
    if (delta?.content) emit({ type: 'token', text: delta.content });
    for (const call of delta?.tool_calls ?? []) {
      const current = partials.get(call.index) ?? { id: '', name: '', args: '' };
      if (call.id) current.id = call.id;
      if (call.function?.name) current.name += call.function.name;
      if (call.function?.arguments) current.args += call.function.arguments;
      partials.set(call.index, current);
    }
  });
  for (const call of partials.values()) {
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(call.args || '{}') as Record<string, unknown>;
    } catch {
      input = {};
    }
    emit({ type: 'tool', call: { id: call.id || `call-${Math.random()}`, name: call.name, input } });
  }
  emit({ type: 'done' });
}

export async function streamAnthropic(req: ProviderRequest, emit: Emitter): Promise<void> {
  const messages = anthropicMessages(req);
  let response: Response;
  try {
    response = await fetch(endpoint(req.baseUrl, 'anthropic', req.allowPrivate === true), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': req.key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: req.model,
        system: req.system,
        messages,
        tools: req.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.inputSchema,
        })),
        max_tokens: req.maxTokens,
        stream: true,
      }),
      signal: req.signal ?? AbortSignal.timeout(req.timeoutMs),
      redirect: 'error',
    });
  } catch (error) {
    throw connectionError(error);
  }
  if (!response.ok) {
    throw upstreamError(response.status);
  }

  const partials = new Map<number, { id: string; name: string; args: string }>();
  await streamLines(response, (line) => {
    let event: {
      type?: string;
      index?: number;
      content_block?: { type?: string; id?: string; name?: string };
      delta?: { type?: string; text?: string; partial_json?: string };
    };
    try {
      event = JSON.parse(line) as typeof event;
    } catch {
      return;
    }
    if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
      partials.set(event.index ?? 0, {
        id: event.content_block.id ?? '',
        name: event.content_block.name ?? '',
        args: '',
      });
    } else if (event.type === 'content_block_delta') {
      if (event.delta?.type === 'text_delta' && event.delta.text) {
        emit({ type: 'token', text: event.delta.text });
      } else if (event.delta?.type === 'input_json_delta' && event.index !== undefined) {
        const current = partials.get(event.index);
        if (current) current.args += event.delta.partial_json ?? '';
      }
    }
  });
  for (const call of partials.values()) {
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(call.args || '{}') as Record<string, unknown>;
    } catch {
      input = {};
    }
    emit({ type: 'tool', call: { id: call.id || `call-${Math.random()}`, name: call.name, input } });
  }
  emit({ type: 'done' });
}

export function streamProvider(
  protocol: 'openai' | 'anthropic',
  req: ProviderRequest,
  emit: Emitter,
): Promise<void> {
  // One controller for both the timeout and the caller's Stop button.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), req.timeoutMs);
  const onAbort = () => controller.abort(new Error('stopped'));
  req.signal?.addEventListener('abort', onAbort, { once: true });
  const run = protocol === 'anthropic' ? streamAnthropic : streamOpenAi;
  return run({ ...req, signal: controller.signal }, emit).finally(() => {
    clearTimeout(timer);
    req.signal?.removeEventListener('abort', onAbort);
  });
}
