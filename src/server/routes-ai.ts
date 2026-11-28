import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applyProposal } from '../ai/apply.js';
import { runChat, testConnection } from '../ai/client.js';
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
        apiKey: z.string().max(4000).optional(),
      })
      .parse(request.body);
    return putAiSettings(ctx, body);
  });

  app.post('/api/ai/test', async () => testConnection(ctx));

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
    const send = (type: string, data: unknown): void => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };
    try {
      await runChat(ctx, body, (event) => send(event.type, event));
    } catch (error) {
      // Never include a key, stack trace or endpoint credentials in the stream.
      const message = error instanceof Error ? error.message : 'The AI request failed.';
      send('error', { message: message.slice(0, 500) });
    } finally {
      reply.raw.end();
    }
  });

  app.post('/api/ai/apply', async (request) => applyProposal(ctx, request.body));

  app.delete('/api/ai/session', async () => ({ ok: true }));
}
