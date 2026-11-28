import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applyProposal, revertProposal } from '../ai/apply.js';
import { runChat, testConnection } from '../ai/client.js';
import { clearSecret } from '../ai/secrets.js';
import { putSetting } from '../db/repos.js';
import { listModels } from '../ai/models.js';
import { getAiSettings, putAiSettings } from '../ai/settings.js';
import type { AppDeps } from './app.js';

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
          .object({ folderId: z.string().optional(), itemId: z.string().optional() })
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
        const message = error instanceof Error ? error.message : 'The AI request failed.';
        send('error', { message: message.slice(0, 500) });
      }
    } finally {
      clearInterval(heartbeat);
      reply.raw.end();
    }
  });

  app.post('/api/ai/apply', async (request) => applyProposal(ctx, request.body));
  app.post('/api/ai/revert', async (request) => {
    const { token } = z.object({ token: z.string().min(1) }).parse(request.body);
    return revertProposal(ctx, token);
  });

  app.delete('/api/ai/session', async () => ({ ok: true }));
}
