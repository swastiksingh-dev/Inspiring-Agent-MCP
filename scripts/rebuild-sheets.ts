/**
 * One-off maintenance: recompute key frames and contact sheets for videos
 * already in the library. Originals and sidecars are never touched — only the
 * regenerable `<file>.analysis/` cache is replaced.
 *
 *   npx tsx scripts/rebuild-sheets.ts --item <id>
 *   npx tsx scripts/rebuild-sheets.ts --all
 */
import { ensureSkeleton, parseCliArgs, readHomePointer } from '../src/config.js';
import { openDb } from '../src/db/db.js';
import { getItemById, listItems, updateItemRow } from '../src/db/repos.js';
import { analysisDir } from '../src/core/items.js';
import { readJsonFile, safeJoin } from '../src/core/paths.js';
import { EventHub } from '../src/server/sse.js';
import { analyzeVideo } from '../src/analysis/video.js';
import type { AudioAnalysis, CoreContext } from '../src/types.js';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const itemId = arg('--item');
  const all = process.argv.includes('--all');
  if (!itemId && !all) {
    throw new Error('Pass --item <id> or --all.');
  }
  const homeDir = arg('--home') ?? readHomePointer() ?? parseCliArgs([]).config.homeDir;
  const config = parseCliArgs(['--home', homeDir]).config;
  await ensureSkeleton(config);
  const db = openDb(homeDir);
  const events = new EventHub();
  const ctx: CoreContext = { db, config, events };
  let ok = 0;
  let failed = 0;
  try {
    const items = itemId
      ? [getItemById(db, itemId)].filter((item) => Boolean(item))
      : listItems(db, { type: 'video', limit: 100_000 });
    for (const item of items) {
      if (!item?.filePath || item.type !== 'video') continue;
      try {
        const audio = await readJsonFile<AudioAnalysis>(
          safeJoin(config.homeDir, analysisDir(item.filePath), 'audio.json'),
        );
        updateItemRow(db, item.id, { analysisStatus: 'running', analysisError: null });
        await analyzeVideo(ctx, item.id, item.filePath, audio);
        ok += 1;
        process.stdout.write(`rebuilt ${item.title} (${item.id})\n`);
      } catch (error) {
        failed += 1;
        const message = error instanceof Error ? error.message : String(error);
        updateItemRow(db, item.id, { analysisStatus: 'failed', analysisError: message });
        process.stderr.write(`failed ${item.title}: ${message}\n`);
      }
    }
  } finally {
    events.close();
    db.close();
  }
  process.stdout.write(`Done: ${ok} rebuilt, ${failed} failed.\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  process.stderr.write(`Rebuild failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
