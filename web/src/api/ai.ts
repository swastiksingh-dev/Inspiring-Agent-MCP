/** Typed client for the opt-in AI connection. No call happens at app mount. */

export interface AiSettings {
  protocol: 'openai' | 'anthropic';
  baseUrl: string;
  model: string;
  supportsImages: boolean;
  timeoutMs: number;
  allowPrivate: boolean;
  autoCompact: boolean;
  maxContextMessages: number;
  agentSteps: number;
  configured: boolean;
  keyMasked: string | null;
}

export interface AiChatMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolName?: string;
  toolCallId?: string;
  toolCalls?: Array<{ id: string; name: string; input: Record<string, unknown> }>;
}

export interface AiQuestion {
  id: string;
  question: string;
  options: string[];
  multiSelect: boolean;
  why: string;
}

export interface AiProposal {
  kind: 'taste' | 'item' | 'tags' | 'comment' | 'note';
  title: string;
  before?: string;
  after?: string;
  payload: Record<string, unknown>;
}

export type AiEvent =
  | { type: 'token'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool_done'; name: string; id: string; input: Record<string, unknown> }
  | { type: 'plan'; steps: string[] }
  | { type: 'compacted'; omitted: number }
  | { type: 'question'; question: AiQuestion }
  | { type: 'edit'; proposal: AiProposal }
  | { type: 'done'; stopReason: string }
  | { type: 'error'; message: string };

async function fail(response: Response): Promise<never> {
  const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  throw new Error(body?.error?.message ?? `AI request failed (${response.status}).`);
}

export const aiApi = {
  settings: async (): Promise<AiSettings> => {
    const response = await fetch('/api/ai/settings');
    if (!response.ok) await fail(response);
    return (await response.json()) as AiSettings;
  },
  saveSettings: async (body: Partial<AiSettings> & { apiKey?: string }): Promise<AiSettings> => {
    const response = await fetch('/api/ai/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) await fail(response);
    return (await response.json()) as AiSettings;
  },
  disconnect: async (): Promise<void> => {
    await fetch('/api/ai/settings', { method: 'DELETE' });
  },
  models: async (): Promise<{ models: Array<{ id: string; label: string }>; protocol: 'openai' | 'anthropic' }> => {
    const response = await fetch('/api/ai/models');
    if (!response.ok) await fail(response);
    return (await response.json()) as { models: Array<{ id: string; label: string }>; protocol: 'openai' | 'anthropic' };
  },
  test: async (): Promise<{ ok: true; model: string }> => {
    const response = await fetch('/api/ai/test', { method: 'POST' });
    if (!response.ok) await fail(response);
    return (await response.json()) as { ok: true; model: string };
  },
  apply: async (payload: Record<string, unknown>): Promise<{ ok: true; id?: string; status?: string; undoToken: string }> => {
    const response = await fetch('/api/ai/apply', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) await fail(response);
    return (await response.json()) as { ok: true; id?: string; status?: string; undoToken: string };
  },
  revert: async (token: string): Promise<{ ok: true; reverted: string }> => {
    const response = await fetch('/api/ai/revert', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) await fail(response);
    return (await response.json()) as { ok: true; reverted: string };
  },
  clear: async (): Promise<void> => {
    await fetch('/api/ai/session', { method: 'DELETE' });
  },
};

/** Consume the SSE stream from /api/ai/chat and deliver normalized events. */
export async function streamAiChat(
  input: {
    messages: AiChatMessage[];
    context?: { folderId?: string; itemId?: string; itemIds?: string[] };
    answer?: { questionId: string; values: string[] };
  },
  onEvent: (event: AiEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok) await fail(response);
  if (!response.body) throw new Error('The AI endpoint returned no stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split = buffer.indexOf('\n\n');
    while (split >= 0) {
      const frame = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      const type = /^event:\s*(.+)$/m.exec(frame)?.[1];
      const raw = /^data:\s*(.+)$/m.exec(frame)?.[1];
      if (type && raw) {
        try {
          onEvent({ type, ...(JSON.parse(raw) as object) } as AiEvent);
        } catch {
          // Ignore a malformed frame; the stream continues.
        }
      }
      split = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) {
    const type = /^event:\s*(.+)$/m.exec(buffer)?.[1];
    const raw = /^data:\s*(.+)$/m.exec(buffer)?.[1];
    if (type && raw) {
      try {
        onEvent({ type, ...(JSON.parse(raw) as object) } as AiEvent);
      } catch {
        // Ignore trailing frame.
      }
    }
  }
}
