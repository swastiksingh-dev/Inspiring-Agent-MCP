#!/usr/bin/env node
import { ensureSkeleton, createLogger, parseCliArgs, assertPortFree, USAGE } from './config.js';
import { openDb } from './db/db.js';
import { schemaWasRebuilt } from './db/migrate.js';
import { rescanLibrary } from './core/rescan.js';
import { AnalysisQueue } from './analysis/queue.js';
import { createApp } from './server/app.js';
import { EventHub } from './server/sse.js';
import { runStdioBridge } from './mcp/server.js';
import { AppError, type CoreContext } from './types.js';

async function main(): Promise<void> {
  const { config, stdio, help } = parseCliArgs(process.argv.slice(2));
  if (help) {
    process.stdout.write(USAGE);
    return;
  }
  if (stdio) {
    await runStdioBridge();
    return;
  }

  const logger = createLogger(config.logLevel);
  await ensureSkeleton(config);
  await assertPortFree(config.host, config.port);
  const db = openDb(config.homeDir);
  const events = new EventHub();
  const ctx: CoreContext = { db, config, events };
  if (schemaWasRebuilt(db)) {
    // The old index was incompatible; restore folders/items from the files.
    const result = await rescanLibrary(ctx);
    logger.info(result, 'Rebuilt the legacy index from library files');
  }
  const queue = new AnalysisQueue(ctx);
  const app = createApp({ config, db, ctx, queue, events, logger });

  const shutdown = async (): Promise<void> => {
    queue.stop();
    await app.close();
    events.close();
    db.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  const address = await app.listen({ host: config.host, port: config.port });
  queue.start();
  logger.info({ address, homeDir: config.homeDir, port: config.port }, 'Inspiring Agent MCP ready');
  process.stdout.write(`Inspiring Agent MCP listening on ${address}\n`);
}

main().catch((error: unknown) => {
  const message =
    error instanceof AppError || error instanceof Error
      ? error.message
      : 'Unexpected startup failure.';
  process.stderr.write(`Inspiring Agent MCP failed to start: ${message}\n`);
  process.exitCode = 1;
});
