import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AnalysisQueue } from '../../src/analysis/queue.js';
import { ensureSkeleton, parseCliArgs } from '../../src/config.js';
import { openDb } from '../../src/db/db.js';
import { EventHub } from '../../src/server/sse.js';
import type { Config, CoreContext } from '../../src/types.js';

export async function tempCtx(): Promise<{
  ctx: CoreContext;
  queue: AnalysisQueue;
  events: EventHub;
  cleanup(): Promise<void>;
}> {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-unit-'));
  const config: Config = { ...parseCliArgs(['--home', homeDir]).config, logLevel: 'silent' };
  await ensureSkeleton(config);
  const db = openDb(homeDir);
  const events = new EventHub();
  const ctx: CoreContext = { db, config, events };
  return {
    ctx,
    events,
    queue: new AnalysisQueue(ctx),
    async cleanup() {
      events.close();
      db.close();
      await fs.rm(homeDir, { recursive: true, force: true });
    },
  };
}
