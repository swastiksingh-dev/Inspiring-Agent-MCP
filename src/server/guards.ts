import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, z } from 'zod';
import { AppError } from '../types.js';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const FIXED_PORT = 4747;

interface Authority {
  hostname: string;
  port: string | null;
}

/** Parse a Host header ("localhost:4747", "[::1]:4747", bare "localhost"). */
function parseHost(raw: string): Authority | null {
  try {
    const url = new URL(`http://${raw}`);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return { hostname: url.hostname, port: url.port || null };
  } catch {
    return null;
  }
}

function isLoopback(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

/**
 * Only the server's own port is accepted. A missing port is the bare loopback
 * form used by the internal stdio bridge and local CLI tools.
 */
function portAllowed(port: string | null, configuredPort: number): boolean {
  if (port === null) return true;
  const value = Number(port);
  return Number.isInteger(value) && (value === FIXED_PORT || value === configuredPort);
}

function originAllowed(raw: string, configuredPort: number): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return false;
    return isLoopback(url.hostname) && portAllowed(url.port || null, configuredPort);
  } catch {
    return false;
  }
}

/**
 * Reject non-loopback or wrong-port Host/Origin — DNS rebinding and drive-by
 * defence (SECURITY.md §1). The port is read at request time because the test
 * harness listens on an ephemeral port and updates `config.port`; production is
 * always 4747.
 */
export function installGuards(app: FastifyInstance, configuredPort: () => number): void {
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const host = parseHost(request.headers.host ?? '');
    const port = configuredPort();
    if (!host || !isLoopback(host.hostname) || !portAllowed(host.port, port)) {
      return reply.code(403).send({
        error: {
          code: 'FORBIDDEN',
          message: 'This server only accepts loopback requests on its own port (4747).',
        },
      });
    }
    const originHeader = request.headers.origin;
    if (originHeader !== undefined) {
      const origins = Array.isArray(originHeader) ? originHeader : [originHeader];
      if (origins.some((origin) => !originAllowed(origin, port))) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN',
            message: 'Cross-origin requests are not allowed. Use the local dashboard.',
          },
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

/** Parse a list's limit/offset: default 20, values above 100 are clamped, not rejected. */
export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).default(20).transform((value) => Math.min(value, 100)),
  offset: z.coerce.number().int().min(0).default(0),
});
