import { getSettings, putSetting } from '../db/repos.js';
import { AppError, type AiSettings, type CoreContext } from '../types.js';
import { assertEndpoint } from './endpoint.js';
import { maskSecret, readSecret, saveSecret } from './secrets.js';

// Kept as a re-export so existing imports from settings.ts keep working.
export { assertEndpoint } from './endpoint.js';

export async function getAiSettings(ctx: CoreContext, resolvedKey?: string | null): Promise<AiSettings> {
  const settings = getSettings(ctx.db, ctx.config.homeDir);
  // A chat turn resolves the key once and passes it in; never decrypt twice.
  const key = resolvedKey !== undefined ? resolvedKey : await readSecret(ctx.config.homeDir).catch(() => null);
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
  const currentKey = await readSecret(ctx.config.homeDir).catch(() => null);
  const current = await getAiSettings(ctx, currentKey);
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
  return getAiSettings(ctx, patch.apiKey !== undefined ? patch.apiKey.trim() : currentKey);
}

/**
 * Resolve the key ONCE per turn and carry it in the returned context.
 * The settings object only ever sees the already-resolved value, so a chat
 * turn never pays for a second PowerShell/DPAPI round trip.
 */
export async function requireAi(ctx: CoreContext): Promise<{ settings: AiSettings; key: string }> {
  const key = await readSecret(ctx.config.homeDir).catch(() => null);
  if (!key) {
    throw new AppError('VALIDATION_ERROR', 400, 'The saved API key could not be read. Re-enter it in Settings.');
  }
  const settings = await getAiSettings(ctx, key);
  if (!settings.configured) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'AI is not configured. Open Settings → AI Connection and add an endpoint, model and API key.',
    );
  }
  return { settings, key };
}
