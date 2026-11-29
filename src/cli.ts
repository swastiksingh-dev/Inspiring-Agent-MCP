#!/usr/bin/env node
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ensureSkeleton, createLogger, parseCliArgs, assertPortFree, USAGE, PACKAGE_VERSION } from './config.js';
import { openDb } from './db/db.js';
import { schemaWasRebuilt } from './db/migrate.js';
import { rescanLibrary } from './core/rescan.js';
import { AnalysisQueue } from './analysis/queue.js';
import { createApp } from './server/app.js';
import { EventHub } from './server/sse.js';
import { runStdioBridge } from './mcp/server.js';
import { AppError, type Config, type CoreContext } from './types.js';

type CheckStatus = 'OK' | 'WARN' | 'FAIL';

interface DoctorRow {
  check: string;
  status: CheckStatus;
  detail: string;
}

/** Read the first line of a tool's `--version`, or null when it is unusable. */
function binaryVersion(binary: string, args: string[]): string | null {
  if (!binary || !fs.existsSync(binary)) return null;
  // windowsHide keeps a hidden helper process from flashing a console window.
  const result = spawnSync(binary, args, {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 4000,
    maxBuffer: 64 * 1024,
  });
  if (result.error || result.status !== 0) return null;
  const firstLine = (String(result.stdout ?? '').split(/\r?\n/)[0] ?? '').trim();
  if (!firstLine) return 'available';
  // Keep the table narrow: report the version token, not the full copyright line.
  return firstLine.match(/(\d+\.\d+(?:\.\d+)?)/)?.[0] ?? firstLine.slice(0, 60);
}

function printTable(headers: string[], rows: string[][]): void {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? '').length)),
  );
  const border = `+${widths.map((width) => '-'.repeat(width + 2)).join('+')}+`;
  const render = (cells: string[]): string =>
    `|${cells.map((cell, index) => ` ${cell.padEnd(widths[index] ?? 0)} `).join('|')}|`;
  process.stdout.write(`${border}\n${render(headers)}\n${border}\n`);
  for (const row of rows) process.stdout.write(`${render(row)}\n`);
  process.stdout.write(`${border}\n`);
}

/**
 * Read-only diagnostics. Loads optional native dependencies lazily so that
 * --help / --version still work on a machine where a postinstall was skipped.
 * Nothing here starts a second server, opens a browser or writes to the library.
 */
async function runDoctor(config: Config): Promise<void> {
  const rows: DoctorRow[] = [];

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  rows.push({
    check: 'Node.js',
    status: Number.isFinite(nodeMajor) && nodeMajor >= 20 ? 'OK' : 'FAIL',
    detail: `${process.version} (requires >= 20)`,
  });

  try {
    const { default: Database } = await import('better-sqlite3');
    const db = new Database(':memory:');
    const probe = db.prepare('select 1 as ok').get() as { ok: number };
    db.close();
    rows.push({
      check: 'SQLite',
      status: probe.ok === 1 ? 'OK' : 'FAIL',
      detail: 'better-sqlite3 in-memory read succeeded',
    });
  } catch (error) {
    rows.push({
      check: 'SQLite',
      status: 'FAIL',
      detail: error instanceof Error ? error.message : 'better-sqlite3 could not open a database',
    });
  }

  try {
    const { default: sharp } = await import('sharp');
    const versions = sharp.versions as unknown as Record<string, string | undefined>;
    rows.push({
      check: 'sharp',
      status: 'OK',
      detail: `sharp ${versions.sharp ?? 'unknown'} / libvips ${versions.vips ?? 'unknown'}`,
    });
  } catch (error) {
    rows.push({
      check: 'sharp',
      status: 'FAIL',
      detail: error instanceof Error ? error.message : 'sharp could not be loaded',
    });
  }

  let ffmpeg: string | null = null;
  let ffprobe: string | null = null;
  try {
    const bins = await import('./analysis/ffmpeg.js');
    ffmpeg = binaryVersion(bins.FFMPEG_BIN, ['-version']);
    ffprobe = binaryVersion(bins.FFPROBE_BIN, ['-version']);
  } catch (error) {
    rows.push({
      check: 'ffmpeg / ffprobe',
      status: 'FAIL',
      detail: error instanceof Error ? error.message : 'bundled binaries could not be located',
    });
  }
  if (ffmpeg !== null && ffprobe !== null) {
    rows.push({ check: 'ffmpeg', status: 'OK', detail: ffmpeg });
    rows.push({ check: 'ffprobe', status: 'OK', detail: ffprobe });
  } else if (ffmpeg !== null || ffprobe !== null) {
    // Only reached when one binary probe returned null without throwing.
    if (ffmpeg === null) rows.push({ check: 'ffmpeg', status: 'FAIL', detail: 'missing or unusable' });
    if (ffprobe === null) rows.push({ check: 'ffprobe', status: 'FAIL', detail: 'missing or unusable' });
  }

  try {
    const stat = fs.statSync(config.homeDir);
    if (!stat.isDirectory()) throw new Error('not a directory');
    try {
      fs.accessSync(config.homeDir, fs.constants.W_OK);
      rows.push({ check: 'Library path', status: 'OK', detail: `${config.homeDir} (exists, writable)` });
    } catch {
      rows.push({ check: 'Library path', status: 'WARN', detail: `${config.homeDir} (not writable)` });
    }
  } catch {
    rows.push({
      check: 'Library path',
      status: 'WARN',
      detail: `${config.homeDir} (not created yet — created on first start)`,
    });
  }

  try {
    await assertPortFree(config.host, config.port);
    rows.push({
      check: `Port ${config.port}`,
      status: 'OK',
      detail: `${config.host}:${config.port} is available`,
    });
  } catch (error) {
    const busy = error instanceof AppError && error.code === 'CONFLICT';
    rows.push({
      check: `Port ${config.port}`,
      status: busy ? 'WARN' : 'FAIL',
      detail: busy
        ? `${config.host}:${config.port} is in use (the server may already be running)`
        : error instanceof Error
          ? error.message
          : 'port check failed',
    });
  }

  process.stdout.write(`Inspiring Agent MCP doctor (${PACKAGE_VERSION})\n`);
  printTable(
    ['Check', 'Status', 'Detail'],
    rows.map((row) => [row.check, row.status, row.detail]),
  );
  const failures = rows.filter((row) => row.status === 'FAIL').length;
  const warnings = rows.filter((row) => row.status === 'WARN').length;
  if (failures > 0) {
    process.stdout.write(
      `\n${failures} check(s) failed. Fix the entries above, then re-run 'inspiring-agent doctor'.\n`,
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `\nAll required checks passed${warnings > 0 ? ` (${warnings} note(s))` : ''}.\n`,
    );
  }
}

async function main(): Promise<void> {
  const { config, stdio, help, version, command } = parseCliArgs(process.argv.slice(2));
  if (version) {
    process.stdout.write(`@swastiksinghdev/inspiring-agent-mcp ${PACKAGE_VERSION}\n`);
    return;
  }
  if (help) {
    process.stdout.write(USAGE);
    return;
  }
  if (command === 'doctor') {
    await runDoctor(config);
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
