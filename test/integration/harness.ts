import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { AnalysisQueue } from '../../src/analysis/queue.js';
import { ensureSkeleton, parseCliArgs } from '../../src/config.js';
import { openDb } from '../../src/db/db.js';
import { createApp, type AppDeps } from '../../src/server/app.js';
import { EventHub } from '../../src/server/sse.js';
import type { FastifyInstance } from 'fastify';
import type { Config, CoreContext } from '../../src/types.js';

export interface Harness {
  homeDir: string;
  config: Config;
  app: FastifyInstance;
  deps: AppDeps;
  ctx: CoreContext;
  url: string;
  client: Client;
  close(): Promise<void>;
}

export async function createHarness(
  overrides: { uploadLimitBytes?: number } = {},
): Promise<Harness> {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-agent-test-'));
  const config: Config = {
    ...parseCliArgs(['--home', homeDir]).config,
    logLevel: 'silent',
    ...overrides,
  };
  await ensureSkeleton(config);
  const db = openDb(homeDir);
  const events = new EventHub();
  const ctx: CoreContext = { db, config, events };
  const queue = new AnalysisQueue(ctx);
  const deps: AppDeps = { config, db, ctx, queue, events, logger: pino({ level: 'silent' }) };
  const app = createApp(deps);
  await app.listen({ host: '127.0.0.1', port: 0 });
  queue.start();
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : 4747;
  config.port = port;
  const url = `http://127.0.0.1:${port}`;

  const client = new Client({ name: 'integration-agent', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { 'x-agent-name': 'integration-agent' } },
  });
  await client.connect(transport);

  return {
    homeDir,
    config,
    app,
    deps,
    ctx,
    url,
    client,
    async close() {
      await client.close().catch(() => undefined);
      await queue.waitForIdle(3_000).catch(() => undefined);
      queue.stop();
      await app.close();
      events.close();
      db.close();
      await fs.rm(homeDir, { recursive: true, force: true });
    },
  };
}
