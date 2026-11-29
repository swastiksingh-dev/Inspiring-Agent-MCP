import type { Logger } from 'pino';
import type { Database } from 'better-sqlite3';
import Fastify, { type FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AnalysisQueue } from '../analysis/queue.js';
import { createMcpServer } from '../mcp/server.js';
import type { Config, CoreContext } from '../types.js';
import { installGuards } from './guards.js';
import { registerAiRoutes } from './routes-ai.js';
import { registerRoutes } from './routes.js';
import { registerSkillRoutes } from './routes-skills.js';
import { EventHub } from './sse.js';
import { registerStatic } from './static.js';

export interface AppDeps {
  config: Config;
  db: Database;
  ctx: CoreContext;
  queue: AnalysisQueue;
  events: EventHub;
  logger: Logger;
}

export function createApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: { level: deps.config.logLevel }, bodyLimit: 1024 * 1024 });
  installGuards(app);
  void app.register(multipart, { limits: { fileSize: deps.config.uploadLimitBytes, files: 50 } });
  registerStatic(app, deps.ctx);
  registerRoutes(app, deps);
  registerSkillRoutes(app, deps);
  registerAiRoutes(app, deps);

  // Stateless Streamable HTTP MCP: a fresh server per request (MCP_SPECIFICATION.md §2).
  app.post('/mcp', async (request, reply) => {
    const host = request.headers.host ?? 'localhost:4747';
    const agentName = (request.headers['x-agent-name'] as string | undefined) ?? 'unknown-agent';
    const server = createMcpServer(deps.ctx, agentName);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      allowedHosts: [host, 'localhost:4747', '127.0.0.1:4747'],
      allowedOrigins: [],
      enableDnsRebindingProtection: true,
    });
    reply.hijack();
    await server.connect(transport);
    await transport.handleRequest(request.raw, reply.raw, request.body);
    reply.raw.once('close', () => {
      void transport.close();
      void server.close();
    });
  });

  const methodNotAllowed = async (
    _request: unknown,
    reply: { code: (n: number) => { send: (body: unknown) => unknown } },
  ) =>
    reply.code(405).send({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Stateless MCP server: use POST /mcp.' },
      id: null,
    });
  app.get('/mcp', methodNotAllowed);
  app.delete('/mcp', methodNotAllowed);

  app.get('/api/events', async (_request, reply) => {
    deps.events.add(reply.raw);
    return reply;
  });

  return app;
}
