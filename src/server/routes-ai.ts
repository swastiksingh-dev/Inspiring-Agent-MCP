import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applyProposal, revertProposal } from '../ai/apply.js';
import { runChat, testConnection } from '../ai/client.js';
import { clearSecret } from '../ai/secrets.js';
import { putSetting } from '../db/repos.js';
import { listModels } from '../ai/models.js';
import { getAiSettings, putAiSettings } from '../ai/settings.js';
import type { AppDeps } from './app.js';

/**
 * Strict proposal validation at the HTTP boundary. The display-only `title`
 * label from propose_edit is accepted; anything else is rejected so a model
 * cannot smuggle extra fields (e.g. status or filePath) into an apply.
 */
const applyProposalSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('taste'),
      folderId: z.string().min(1).max(200),
      content: z.string().max(200_000),
      title: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('item'),
      itemId: z.string().min(1).max(200),
      patch: z
        .object({
          title: z.string().min(1).max(200).optional(),
          description: z.string().max(100_000).optional(),
          whyILike: z.string().max(100_000).optional(),
        })
        .strict(),
      title: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('tags'),
      itemId: z.string().min(1).max(200),
      tags: z.array(z.string().min(1).max(100)).max(50),
      title: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('comment'),
      itemId: z.string().min(1).max(200),
      text: z.string().min(1).max(4000),
      timestampSec: z.number().min(0).optional(),
      title: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('note'),
      title: z.string().min(1).max(200),
      text: z.string().min(1).max(1_000_000),
      folderPath: z
        .string()
        .max(500)
        .refine(
          (value) =>
            !value.includes('\0') &&
            !/(^|[\\/])\.\.([\\/]|$)/.test(value) &&
            !/^[A-Za-z]:[\\/]/.test(value) &&
            !value.startsWith('/') &&
            !value.startsWith('\\'),
          'Use a relative folder path inside the library.',
        )
        .optional(),
    })
    .strict(),
]);

/** Upstream errors can contain headers, keys, paths or stacks. Stream one safe line only. */
function safeErrorMessage(error: unknown): string {
  if ((error as Error | undefined)?.name === 'AbortError') return 'The AI request was stopped.';
  const raw = error instanceof Error ? error.message : 'The AI request failed.';
  const first = raw.split(/\r?\n/, 1)[0] ?? '';
  return (
    first
      .replace(/\b(?:sk|rk|pk|api)-[A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
      .replace(/\beyJ[A-Za-z0-9._-]{10,}/g, '[redacted]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .replace(/x-api-key\s*[:=]\s*\S+/gi, 'x-api-key: [redacted]')
      .replace(/[A-Za-z]:\\[^\s,;]+/g, '[path]')
      .replace(/\/(?:Users|home|tmp|var|mnt|opt)\/[^\s,;]+/g, '[path]')
      .trim()
      .slice(0, 300) || 'The AI request failed. Check Settings → AI Connection.'
  );
}

const messageSchema = z.object({
  role: z.enum(['user', 'assistant', 'tool']),
  content: z.string().max(200_000),
  toolName: z.string().optional(),
  toolCallId: z.string().optional(),
  toolCalls: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        input: z.record(z.string(), z.unknown()),
      }),
    )
    .optional(),
});

export function registerAiRoutes(app: FastifyInstance, deps: AppDeps): void {
  const ctx = deps.ctx;

  app.get('/api/ai/settings', async () => getAiSettings(ctx));

  app.put('/api/ai/settings', async (request) => {
    const body = z
      .object({
        protocol: z.enum(['openai', 'anthropic']).optional(),
        baseUrl: z.string().max(2000).optional(),
        model: z.string().max(200).optional(),
        supportsImages: z.boolean().optional(),
        timeoutMs: z.number().int().min(5000).max(300000).optional(),
        allowPrivate: z.boolean().optional(),
        autoCompact: z.boolean().optional(),
        maxContextMessages: z.number().int().min(4).max(60).optional(),
        agentSteps: z.number().int().min(1).max(12).optional(),
        apiKey: z.string().max(4000).optional(),
      })
      .parse(request.body);
    return putAiSettings(ctx, body);
  });

  app.delete('/api/ai/settings', async () => {
    putSetting(ctx.db, 'ai_base_url', '');
    putSetting(ctx.db, 'ai_model', '');
    await clearSecret(ctx.config.homeDir);
    return getAiSettings(ctx);
  });

  app.post('/api/ai/test', async () => testConnection(ctx));

  app.get('/api/ai/models', async () => listModels(ctx));

  app.post('/api/ai/chat', async (request, reply) => {
    const body = z
      .object({
        messages: z.array(messageSchema).max(60),
        context: z
          .object({
            folderId: z.string().max(200).optional(),
            itemId: z.string().max(200).optional(),
            itemIds: z.array(z.string().max(200)).max(3).optional(),
          })
          .optional(),
        answer: z
          .object({ questionId: z.string(), values: z.array(z.string()).min(1).max(6) })
          .optional(),
      })
      .parse(request.body);

    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const controller = new AbortController();
    reply.raw.once('close', () => controller.abort());
    const heartbeat = setInterval(() => {
      if (!reply.raw.writableEnded && !controller.signal.aborted) reply.raw.write(': heartbeat\n\n');
    }, 15_000);
    heartbeat.unref?.();
    const send = (type: string, data: unknown): void => {
      if (!reply.raw.writableEnded && !controller.signal.aborted) {
        reply.raw.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };
    try {
      await runChat(ctx, { ...body, signal: controller.signal }, (event) => send(event.type, event));
    } catch (error) {
      // Never include a key, stack trace or endpoint credentials in the stream.
      if (controller.signal.aborted) {
        send('done', { stopReason: 'cancelled' });
      } else {
        send('error', { message: safeErrorMessage(error) });
      }
    } finally {
      clearInterval(heartbeat);
      reply.raw.end();
    }
  });

  app.post('/api/ai/apply', async (request) => {
    // ZodError is mapped by the global handler to the standard error envelope.
    const proposal = applyProposalSchema.parse(request.body);
    return applyProposal(ctx, proposal);
  });
  app.post('/api/ai/revert', async (request) => {
    const { token } = z.object({ token: z.string().min(1) }).parse(request.body);
    return revertProposal(ctx, token);
  });

  app.delete('/api/ai/session', async () => ({ ok: true }));
}
