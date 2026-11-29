import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import pino, { type Logger } from 'pino';
import { defaultHomeDir, homePaths } from './core/paths.js';
import { ensureRootTaste } from './core/taste.js';
import { AppError, type Config } from './types.js';

export const DEFAULT_PORT = 4747;
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_UPLOAD_LIMIT_BYTES = 2 * 1024 * 1024 * 1024;

/** Package version is the single source of truth for health/MCP server info. */
export const PACKAGE_VERSION: string = (() => {
  try {
    // Works from both src/config.ts and dist/config.js (both one level below root).
    const raw = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const pkg = JSON.parse(raw) as { version?: unknown };
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

const USAGE = `Inspiring Agent MCP

Usage:
  inspiring-agent [--home <path>] [--stdio] [--version] [--help]
  inspiring-agent doctor
  npx tsx src/cli.ts [--home <path>] [--stdio]

Options:
  --home <path>      Library home (INSPIRING_AGENT_HOME, saved pointer,
                     or ~/.inspiring-agent/Inspiring-Labs for a fresh install)
  --stdio            Run the stdio bridge (connects to or starts the background server)
  --version, -v      Print the version and exit
  --help, -h         Show this help
  --log-level <lvl>  Pino level: debug|info|warn|error|silent (default: info)

Commands:
  doctor             Print a diagnostic table (Node, SQLite, sharp, ffmpeg,
                     ffprobe, library path, port 4747). Read-only.

Port is fixed at 4747 on 127.0.0.1. An override is rejected with a clear error.
`;

export interface CliOptions {
  config: Config;
  stdio: boolean;
  help: boolean;
  version: boolean;
  /** Only supported positional command; null means "start the server". */
  command: 'doctor' | null;
}

/**
 * A tiny pointer file outside the library records the location people pick in
 * onboarding / Settings. It lets the chosen folder survive a restart even
 * though the index database itself lives inside that folder.
 */
export function pointerBaseDir(): string {
  return process.env.INSPIRING_AGENT_POINTER_DIR ?? os.homedir();
}

export function homePointerPath(baseDir: string = pointerBaseDir()): string {
  return path.join(baseDir, '.inspiring-agent', 'home.json');
}

/** Read a previously chosen library location, or null when none is usable. */
export function readHomePointer(baseDir: string = pointerBaseDir()): string | null {
  try {
    const raw = fs.readFileSync(homePointerPath(baseDir), 'utf8');
    const parsed = JSON.parse(raw) as { homeDir?: unknown };
    if (typeof parsed.homeDir !== 'string' || !path.isAbsolute(parsed.homeDir)) return null;
    if (!fs.statSync(parsed.homeDir).isDirectory()) return null;
    return parsed.homeDir;
  } catch {
    return null;
  }
}

/** Persist the chosen library location atomically. */
export function writeHomePointer(homeDir: string, baseDir: string = pointerBaseDir()): void {
  const file = homePointerPath(baseDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ homeDir }, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export function parseCliArgs(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      home: { type: 'string' },
      port: { type: 'string' },
      stdio: { type: 'boolean', default: false },
      'log-level': { type: 'string' },
      help: { type: 'boolean', default: false, short: 'h' },
      version: { type: 'boolean', default: false, short: 'v' },
    },
    allowPositionals: true,
    strict: true,
  });
  if (positionals.length > 0 && positionals[0] !== 'doctor') {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Unexpected command: '${positionals[0]}'. Try --help.`,
    );
  }
  if (positionals.length > 1) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Unexpected argument: '${positionals[1]}'. Try --help.`,
    );
  }
  const command: 'doctor' | null = positionals[0] === 'doctor' ? 'doctor' : null;

  const portValue = values.port ?? process.env.INSPIRING_AGENT_PORT;
  if (portValue !== undefined && portValue !== String(DEFAULT_PORT)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Port ${portValue} is not allowed. Inspiring Agent MCP is fixed at port ${DEFAULT_PORT} so agents always know where to connect. Remove --port / INSPIRING_AGENT_PORT.`,
    );
  }

  const home =
    values.home ??
    process.env.INSPIRING_AGENT_HOME ??
    readHomePointer() ??
    defaultHomeDir();
  const logLevel = values['log-level'] ?? process.env.LOG_LEVEL ?? 'info';
  const allowedLevels = ['debug', 'info', 'warn', 'error', 'silent'];
  if (!allowedLevels.includes(logLevel)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Invalid log level '${logLevel}'. Use one of: ${allowedLevels.join(', ')}.`,
    );
  }

  const config: Config = {
    ...homePaths(path.resolve(home)),
    port: DEFAULT_PORT,
    host: DEFAULT_HOST,
    logLevel,
    uploadLimitBytes: DEFAULT_UPLOAD_LIMIT_BYTES,
    isDev: process.env.NODE_ENV !== 'production',
  };
  return {
    config,
    stdio: values.stdio === true,
    help: values.help === true,
    version: values.version === true,
    command,
  };
}

export function createLogger(level: string): Logger {
  return pino({
    level,
    base: { service: 'inspiring-agent' },
    transport:
      process.env.NODE_ENV === 'production' || level === 'silent'
        ? undefined
        : { target: 'pino/file', options: { destination: 2 } },
  });
}

/** Clear error when the fixed port is busy — never silently switch (PRD §0). */
export async function assertPortFree(host: string, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE' || error.code === 'EACCES') {
        reject(
          new AppError(
            'CONFLICT',
            409,
            `Port ${port} on ${host} is already in use. Stop the other process or free the port (e.g. 'netstat -ano | findstr :${port}' on Windows, 'lsof -i :${port}' on macOS/Linux), then start Inspiring Agent MCP again. The port is fixed at ${port} so agents always know where to connect.`,
          ),
        );
        return;
      }
      reject(error);
    });
    server.listen(port, host, () => server.close(() => resolve()));
  });
}

/** Create the home skeleton and root taste.md. Safe to call on every startup. */
export async function ensureSkeleton(config: Config): Promise<void> {
  const fs = await import('node:fs/promises');
  for (const dir of [
    config.homeDir,
    config.libraryDir,
    config.inboxDir,
    config.trashDir,
    config.backupsDir,
    config.toolsDir,
  ]) {
    await fs.mkdir(dir, { recursive: true });
  }
  await ensureRootTaste(config.libraryDir);
}

export { USAGE };
