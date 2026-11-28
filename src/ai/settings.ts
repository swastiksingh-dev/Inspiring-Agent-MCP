import { getSettings, putSetting } from '../db/repos.js';
import { AppError, type AiSettings, type CoreContext } from '../types.js';
import { maskSecret, readSecret, saveSecret } from './secrets.js';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function isPrivate(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '');
  if (LOOPBACK.has(host) || LOOPBACK.has(bare)) return false;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(bare);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    return a === 10 || a === 169 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return /^(fc|fd|fe)[0-9a-f]/i.test(bare);
}

/** Validate a user-supplied endpoint. Never call an arbitrary internal host. */
export function assertEndpoint(raw: string, allowPrivate: boolean): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'Enter a full endpoint URL, e.g. https://api.example.com/v1.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Only http and https endpoints are supported.');
  }
  if (url.username || url.password) {
    throw new AppError('VALIDATION_ERROR', 400, 'Do not put credentials in the endpoint URL. Use the API key field.');
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol === 'http:' && !LOOPBACK.has(host)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Plain http is only allowed for local endpoints (localhost or 127.0.0.1). Use https for remote endpoints.');
  }
  if (isPrivate(host) && !allowPrivate) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Private network endpoints are blocked. Enable "Allow local/private endpoint" in Settings if this is your own server.',
    );
  }
  return raw.replace(/\/+$/, '');
}

export async function getAiSettings(ctx: CoreContext): Promise<AiSettings> {
  const settings = getSettings(ctx.db, ctx.config.homeDir);
  const key = await readSecret(ctx.config.homeDir).catch(() => null);
  return {
    protocol: settings.aiProtocol,
    baseUrl: settings.aiBaseUrl,
    model: settings.aiModel,
    supportsImages: settings.aiSupportsImages,
    timeoutMs: settings.aiTimeoutMs,
    allowPrivate: settings.aiAllowPrivate,
    autoCompact: settings.aiAutoCompact,
    maxContextMessages: settings.aiMaxContextMessages,
    agentSteps: settings.aiAgentSteps,
    configured: Boolean(key && settings.aiBaseUrl.trim() && settings.aiModel.trim()),
    keyMasked: maskSecret(key),
  };
}

export interface AiSettingsPatch {
  protocol?: 'openai' | 'anthropic';
  baseUrl?: string;
  model?: string;
  supportsImages?: boolean;
  timeoutMs?: number;
  allowPrivate?: boolean;
  autoCompact?: boolean;
  maxContextMessages?: number;
  agentSteps?: number;
  apiKey?: string;
}

export async function putAiSettings(ctx: CoreContext, patch: AiSettingsPatch): Promise<AiSettings> {
  const current = await getAiSettings(ctx);
  const protocol = patch.protocol ?? current.protocol;
  if (protocol !== 'openai' && protocol !== 'anthropic') {
    throw new AppError('VALIDATION_ERROR', 400, 'Protocol must be openai or anthropic.');
  }
  const allowPrivate = patch.allowPrivate ?? current.allowPrivate;
  const baseUrl = patch.baseUrl !== undefined ? assertEndpoint(patch.baseUrl.trim(), allowPrivate) : current.baseUrl;
  const model = patch.model !== undefined ? patch.model.trim() : current.model;
  const timeoutMs = patch.timeoutMs ?? current.timeoutMs;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 5_000 || timeoutMs > 300_000) {
    throw new AppError('VALIDATION_ERROR', 400, 'timeoutMs must be between 5000 and 300000.');
  }
  if (patch.supportsImages !== undefined && typeof patch.supportsImages !== 'boolean') {
    throw new AppError('VALIDATION_ERROR', 400, 'supportsImages must be a boolean.');
  }
  const maxContextMessages = patch.maxContextMessages ?? current.maxContextMessages;
  const agentSteps = patch.agentSteps ?? current.agentSteps;
  if (!Number.isInteger(maxContextMessages) || maxContextMessages < 4 || maxContextMessages > 60) {
    throw new AppError('VALIDATION_ERROR', 400, 'Context messages must be between 4 and 60.');
  }
  if (!Number.isInteger(agentSteps) || agentSteps < 1 || agentSteps > 12) {
    throw new AppError('VALIDATION_ERROR', 400, 'Agent steps must be between 1 and 12.');
  }
  const values: Array<[string, unknown]> = [
    ['ai_protocol', protocol],
    ['ai_base_url', baseUrl],
    ['ai_model', model],
    ['ai_supports_images', patch.supportsImages ?? current.supportsImages],
    ['ai_timeout_ms', timeoutMs],
    ['ai_allow_private', allowPrivate],
    ['ai_auto_compact', patch.autoCompact ?? current.autoCompact],
    ['ai_max_context_messages', maxContextMessages],
    ['ai_agent_steps', agentSteps],
  ];
  for (const [key, value] of values) putSetting(ctx.db, key, value);
  if (patch.apiKey !== undefined) {
    if (!patch.apiKey.trim()) {
      throw new AppError('VALIDATION_ERROR', 400, 'The API key cannot be empty.');
    }
    await saveSecret(ctx.config.homeDir, patch.apiKey.trim());
  }
  return getAiSettings(ctx);
}

export async function requireAi(ctx: CoreContext): Promise<{ settings: AiSettings; key: string }> {
  const settings = await getAiSettings(ctx);
  if (!settings.configured) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'AI is not configured. Open Settings → AI Connection and add an endpoint, model and API key.',
    );
  }
  const key = await readSecret(ctx.config.homeDir);
  if (!key) {
    throw new AppError('VALIDATION_ERROR', 400, 'The saved API key could not be read. Re-enter it in Settings.');
  }
  return { settings, key };
}
