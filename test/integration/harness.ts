import { promises as fs } from 'node:fs';
import { createServer } from 'node:net';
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

/** Reserve an ephemeral loopback port before createApp() snapshots it for MCP Host validation. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

export async function createHarness(
  overrides: { uploadLimitBytes?: number } = {},
): Promise<Harness> {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-agent-test-'));
  // Keep the "chosen location" pointer inside the temp home so tests never
  // touch the real user's profile.
  const previousPointerDir = process.env.INSPIRING_AGENT_POINTER_DIR;
  process.env.INSPIRING_AGENT_POINTER_DIR = homeDir;
  const config: Config = {
    ...parseCliArgs(['--home', homeDir]).config,
    logLevel: 'silent',
    ...overrides,
  };
  config.port = await freePort();
  await ensureSkeleton(config);
  const db = openDb(homeDir);
  const events = new EventHub();
  const ctx: CoreContext = { db, config, events };
  const queue = new AnalysisQueue(ctx);
  const deps: AppDeps = { config, db, ctx, queue, events, logger: pino({ level: 'silent' }) };
  const app = createApp(deps);
  await app.listen({ host: '127.0.0.1', port: config.port });
  queue.start();
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : config.port;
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
      // A library move re-points deps.db/ctx.db at a new handle; close that
      // one first so Windows can release the new index.db for cleanup.
      try {
        if (deps.db !== db) deps.db.close();
      } catch {
        // Already closed by the move helper.
      }
      try {
        db.close();
      } catch {
        // Already closed by the move helper.
      }
      if (previousPointerDir === undefined) delete process.env.INSPIRING_AGENT_POINTER_DIR;
      else process.env.INSPIRING_AGENT_POINTER_DIR = previousPointerDir;
      // Windows can briefly keep a just-written media file locked (EBUSY/EPERM)
      // while libvips/sharp releases it. Retry with backoff before giving up.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          await fs.rm(homeDir, { recursive: true, force: true });
          return;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (!['EBUSY', 'EPERM'].includes(code ?? '') || attempt === 9) throw error;
          await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
        }
      }
    },
  };
}
