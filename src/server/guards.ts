import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, z } from 'zod';
import { AppError } from '../types.js';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function hostnameOf(value: string | undefined): string {
  if (!value) return 'unknown';
  try {
    // Host is "localhost:4747"; Origin is a full URL. Normalise both.
    return new URL(value.includes('://') ? value : `http://${value}`).hostname;
  } catch {
    return 'unknown';
  }
}

/** Reject non-loopback Host/Origin — DNS rebinding + drive-by defence (SECURITY.md §1). */
export function installGuards(app: FastifyInstance): void {
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const host = request.headers.host ?? '';
    const hostName = hostnameOf(host);
    if (!LOOPBACK.has(hostName)) {
      return reply.code(403).send({
        error: { code: 'FORBIDDEN', message: 'This server only accepts requests from localhost.' },
      });
    }
    const origin = request.headers.origin;
    if (origin) {
      const originName = hostnameOf(origin);
      if (!LOOPBACK.has(originName)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN', message: 'Cross-origin requests are not allowed.' },
        });
      }
    }
    return undefined;
  });

  app.setErrorHandler((error, request, reply) => {
    const status = reply.statusCode >= 400 && reply.statusCode < 500 ? reply.statusCode : 500;
    if (error instanceof AppError) {
      if (error.status >= 500) request.log.error({ err: error }, 'request failed');
      return reply.code(error.status).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? 'Invalid input.',
          details: {
            issues: error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })),
          },
        },
      });
    }
    const fastifyError = error as Error & { code?: string; statusCode?: number };
    if (
      fastifyError.code === 'FST_REQ_FILE_TOO_LARGE' ||
      fastifyError.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
    ) {
      return reply
        .code(413)
        .send({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the size limit.' } });
    }
    if (fastifyError.statusCode === 400 || fastifyError.statusCode === 415) {
      return reply.code(fastifyError.statusCode ?? 400).send({
        error: { code: 'VALIDATION_ERROR', message: fastifyError.message },
      });
    }
    request.log.error({ err: error }, 'unexpected error');
    return reply.code(status >= 500 ? 500 : status).send({
      error: {
        code: 'INTERNAL',
        message: 'Something went wrong on our side. Your files are safe — try again.',
      },
    });
  });

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      error: { code: 'NOT_FOUND', message: `No route for ${request.method} ${request.url}.` },
    }),
  );
}

/** Parse a list's limit/offset with documented bounds (default 20, max 100). */
export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
