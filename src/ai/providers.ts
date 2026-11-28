import { AppError, type AiToolCall } from '../types.js';

/** Adapter-neutral request/response. No provider SDK, no extra dependency. */
export type NormalizedMessage =
  | { role: 'user'; content: string; images?: string[] }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | { role: 'tool'; id: string; name: string; content: string };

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
  signal?: AbortSignal;
}

export type ProviderEvent =
  | { type: 'token'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: AiToolCall }
  | { type: 'done' };

type Emitter = (event: ProviderEvent) => void;

function endpoint(baseUrl: string, protocol: 'openai' | 'anthropic'): string {
  const path = protocol === 'openai' ? '/chat/completions' : '/messages';
  // A user may paste either the host root or a full /v1 base.
  return /\/v\d+(\/|$)/.test(new URL(baseUrl).pathname)
    ? `${baseUrl}${path}`
    : `${baseUrl}/v1${path}`;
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

function upstreamError(status: number, text: string): AppError {
  return new AppError(
    'AI_UPSTREAM',
    502,
    `The AI endpoint returned ${status}. ${text.slice(0, 240)}`,
  );
}

export async function streamOpenAi(req: ProviderRequest, emit: Emitter): Promise<void> {
  const messages = req.messages.flatMap((message): Array<Record<string, unknown>> => {
    if (message.role === 'user' && message.images?.length) {
      return [
        {
          role: 'user',
          content: [
            { type: 'text', text: message.content },
            ...message.images.map((data) => ({
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${data}` },
            })),
          ],
        },
      ];
    }
    if (message.role === 'user' || message.role === 'assistant') {
      const out: Record<string, unknown> = { role: message.role, content: message.content };
      if (message.role === 'assistant' && message.toolCalls?.length) {
        out.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.input) },
        }));
      }
      return [out];
    }
    return [{ role: 'tool', tool_call_id: message.id, content: message.content }];
  });
  let response: Response;
  try {
    response = await fetch(endpoint(req.baseUrl, 'openai'), {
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
    const cause = (error as Error & { cause?: unknown }).cause;
    throw new AppError('AI_UPSTREAM', 502, `Could not reach the AI endpoint. ${(error as Error).message} ${String(cause ?? '').slice(0, 200)}`);
  }
  if (!response.ok) {
    throw upstreamError(response.status, await response.text().catch(() => ''));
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
  const messages = req.messages.flatMap((message): Array<Record<string, unknown>> => {
    if (message.role === 'user') {
      if (message.images?.length) {
        return [
          {
            role: 'user',
            content: [
              { type: 'text', text: message.content },
              ...message.images.map((data) => ({
                type: 'image',
                source: { type: 'base64', media_type: 'image/jpeg', data },
              })),
            ],
          },
        ];
      }
      return [{ role: 'user', content: message.content }];
    }
    if (message.role === 'assistant') {
      const content: Array<Record<string, unknown>> = [];
      if (message.content) content.push({ type: 'text', text: message.content });
      for (const call of message.toolCalls ?? []) {
        content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.input });
      }
      return [{ role: 'assistant', content: content.length ? content : [{ type: 'text', text: '' }] }];
    }
    return [
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: message.id, content: message.content }],
      },
    ];
  });
  let response: Response;
  try {
    response = await fetch(endpoint(req.baseUrl, 'anthropic'), {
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
    const cause = (error as Error & { cause?: unknown }).cause;
    throw new AppError('AI_UPSTREAM', 502, `Could not reach the AI endpoint. ${(error as Error).message} ${String(cause ?? '').slice(0, 200)}`);
  }
  if (!response.ok) {
    throw upstreamError(response.status, await response.text().catch(() => ''));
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
