import { AppError, type CoreContext } from '../types.js';
import { assertEndpoint } from './endpoint.js';
import { requireAi } from './settings.js';

export interface AiModelInfo {
  id: string;
  label: string;
}

/** Ask the configured endpoint which models it offers. No library data is sent. */
export async function listModels(ctx: CoreContext): Promise<{ models: AiModelInfo[]; protocol: 'openai' | 'anthropic' }> {
  const { settings, key } = await requireAi(ctx);
  // Re-validate at request time: settings can be edited by another tab between
  // the PUT and this call, and a stored value must never bypass the SSRF guard.
  const base = new URL(assertEndpoint(settings.baseUrl, settings.allowPrivate));
  const url = new URL(`${base.pathname.replace(/\/$/, '')}/models`, base.origin).toString();
  const headers: Record<string, string> =
    settings.protocol === 'anthropic'
      ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
      : { authorization: `Bearer ${key}` };
  let response: Response;
  try {
    response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(settings.timeoutMs),
      redirect: 'error',
    });
  } catch (error) {
    throw new AppError(
      'AI_UPSTREAM',
      502,
      `Could not reach the model list. ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
  if (!response.ok) {
    throw new AppError('AI_UPSTREAM', 502, `The model list returned ${response.status}. Check the endpoint and key.`);
  }
  const payload = (await response.json()) as {
    data?: Array<{ id?: unknown; display_name?: unknown; name?: unknown }>;
  };
  const models = (payload.data ?? [])
    .map((entry) => {
      const id = typeof entry.id === 'string' ? entry.id : '';
      const label =
        (typeof entry.display_name === 'string' ? entry.display_name : null) ??
        (typeof entry.name === 'string' ? entry.name : null) ??
        id;
      return { id, label };
    })
    .filter((model) => model.id.length > 0)
    .slice(0, 300);
  if (models.length === 0) {
    throw new AppError('AI_UPSTREAM', 502, 'The endpoint returned no models. Enter the model name manually.');
  }
  return { models, protocol: settings.protocol };
}
