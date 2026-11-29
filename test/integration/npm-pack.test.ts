/**
 * Release-hygiene gate: verify what `npm pack` would actually ship, and that
 * the built CLI answers --help/--version without making any network request.
 *
 * This test is intentionally self-contained. It never publishes, never pushes,
 * never installs dependencies and never contacts npm or any other host.
 */
import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const builtCli = path.join(repoRoot, 'dist', 'cli.js');

interface PackedFile {
  path: string;
  size?: number;
}

interface CliRun {
  code: number;
  stdout: string;
  stderr: string;
  /** Network operations observed by the preload probe (expected to be empty). */
  network: string[];
}

let tempDir: string;

beforeAll(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-npm-pack-'));
  // Keep the gate self-contained: a fresh clone (or a CI job that runs tests
  // before build) has no dist/ yet. Build once here so `npm pack --dry-run`
  // inspects the same contents a real publish would ship.
  const dashboardEntry = path.join(repoRoot, 'web', 'dist', 'index.html');
  if (!existsSync(builtCli) || !existsSync(dashboardEntry)) {
    const { command, prefixArgs, useShell } = npmInvocation();
    await execFileAsync(command, [...prefixArgs, 'run', 'build'], {
      cwd: repoRoot,
      env: { ...process.env, NODE_OPTIONS: '' },
      maxBuffer: 16 * 1024 * 1024,
      timeout: 300_000,
      windowsHide: true,
      shell: useShell,
    });
  }
}, 300_000);

afterAll(async () => {
  if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
});

/**
 * Resolve npm without invoking a shell on Windows. npm_execpath is set when the
 * suite is launched through npm/npx; otherwise fall back to the npm-cli.js next
 * to the running node binary, and finally to the platform executable.
 */
function npmInvocation(): { command: string; prefixArgs: string[]; useShell: boolean } {
  const candidates = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')];
  for (const candidate of candidates) {
    if (candidate && /\.(?:c|m)?js$/.test(candidate) && existsSync(candidate)) {
      return { command: process.execPath, prefixArgs: [candidate], useShell: false };
    }
  }
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  return { command, prefixArgs: [], useShell: process.platform === 'win32' };
}

async function packDryRun(): Promise<PackedFile[]> {
  const { command, prefixArgs, useShell } = npmInvocation();
  const { stdout, stderr } = await execFileAsync(
    command,
    [...prefixArgs, 'pack', '--dry-run', '--json', '--ignore-scripts', repoRoot],
    {
      cwd: tempDir,
      env: { ...process.env, NODE_OPTIONS: '', npm_config_update_notifier: 'false' },
      maxBuffer: 16 * 1024 * 1024,
      timeout: 180_000,
      windowsHide: true,
      shell: useShell,
    },
  );
  // npm may print notices to stdout before the JSON; parse from the first '['.
  const start = stdout.indexOf('[');
  if (start === -1) {
    throw new Error(`npm pack --dry-run returned no JSON array. stderr:\n${stderr}\nstdout:\n${stdout}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.slice(start));
  } catch (error) {
    throw new Error(`Could not parse npm pack output: ${String(error)}\nstdout:\n${stdout}`, {
      cause: error,
    });
  }
  if (!Array.isArray(parsed) || !Array.isArray(parsed[0]?.files)) {
    throw new Error(`Unexpected npm pack --json shape: ${JSON.stringify(parsed).slice(0, 500)}`);
  }
  return (parsed[0] as { files: PackedFile[] }).files;
}

/** A CommonJS preload that records outbound network operations into a marker file. */
function networkProbeSource(markerPath: string): string {
  return `'use strict';
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const marker = ${JSON.stringify(markerPath)};
const note = (kind, target) => {
  try { fs.appendFileSync(marker, kind + ' ' + String(target || '') + '\\n'); } catch {}
};
const wrap = (obj, name) => {
  const original = obj && obj[name];
  if (typeof original !== 'function') return;
  obj[name] = function (...args) {
    const first = args[0];
    const target = typeof first === 'string' ? first : (first && (first.host || first.hostname || first.href)) || '';
    note(name, target);
    return original.apply(this, args);
  };
};
wrap(http, 'request');
wrap(http, 'get');
wrap(https, 'request');
wrap(https, 'get');
if (typeof globalThis.fetch === 'function') {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = function (...args) {
    const first = args[0];
    note('fetch', first && first.url ? first.url : String(first));
    return originalFetch.apply(this, args);
  };
}
const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = args[0];
  note('socket.connect', first && typeof first === 'object' ? JSON.stringify(first) : String(first || ''));
  return originalConnect.apply(this, args);
};
`;
}

async function runBuiltCli(args: string[]): Promise<CliRun> {
  const tag = args.join('_').replace(/[^a-zA-Z0-9]/g, '_') || 'none';
  const marker = path.join(tempDir, `net-${tag}.log`);
  const preload = path.join(tempDir, `probe-${tag}.cjs`);
  await fs.rm(marker, { force: true });
  await fs.writeFile(preload, networkProbeSource(marker), 'utf8');

  let code = 0;
  let stdout = '';
  let stderr = '';
  try {
    const result = await execFileAsync(process.execPath, ['--require', preload, builtCli, ...args], {
      cwd: tempDir,
      // Keep the CLI away from the real library pointer even if argument parsing
      // changes later; this test must have no side effects on the user's machine.
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        INSPIRING_AGENT_POINTER_DIR: tempDir,
        INSPIRING_AGENT_HOME: path.join(tempDir, 'cli-home'),
      },
      maxBuffer: 4 * 1024 * 1024,
      timeout: 30_000,
      windowsHide: true,
    });
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    const failure = error as { code?: number | string; stdout?: string; stderr?: string; message?: string };
    code = typeof failure.code === 'number' ? failure.code : 1;
    stdout = failure.stdout ?? '';
    stderr = failure.stderr ?? failure.message ?? '';
  }

  let network: string[] = [];
  try {
    const raw = await fs.readFile(marker, 'utf8');
    network = raw.split('\n').map((line) => line.trim()).filter(Boolean);
  } catch {
    // No marker means no observed network call.
  }
  return { code, stdout, stderr, network };
}

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, '/').toLowerCase();
}

describe('npm pack --dry-run contents', () => {
  let paths: string[];

  beforeAll(async () => {
    const files = await packDryRun();
    paths = files.map((file) => normalize(file.path));
  }, 180_000);

  it('ships the built CLI and dashboard entry point', () => {
    expect(paths, `pack contained: ${paths.join(', ')}`).toContain('dist/cli.js');
    expect(paths, `pack contained: ${paths.join(', ')}`).toContain('web/dist/index.html');
  });

  it('excludes internal docs, secrets, dependencies and databases', () => {
    expect(paths.some((p) => p === '.agents' || p.startsWith('.agents/'))).toBe(false);
    expect(paths).not.toContain('docs/compact_handoff.md');
    expect(paths).not.toContain('docs/editing_handoff.md');
    expect(paths.some((p) => p.split('/').some((segment) => segment === '.env' || segment.startsWith('.env.')))).toBe(false);
    expect(paths.some((p) => p.split('/').includes('node_modules'))).toBe(false);
    expect(paths.some((p) => p.endsWith('.db') || p.endsWith('.db-shm') || p.endsWith('.db-wal'))).toBe(false);
  });
});

describe('built CLI startup is offline', () => {
  it('--help exits 0 without a network request', async () => {
    const result = await runBuiltCli(['--help']);
    expect(result.code, `exit ${result.code}; stderr: ${result.stderr}`).toBe(0);
    expect(result.network, `unexpected network calls: ${result.network.join('; ')}`).toEqual([]);
    expect(result.stdout).toMatch(/--help|Usage/i);
  }, 60_000);

  it('--version exits 0 without a network request', async () => {
    const result = await runBuiltCli(['--version']);
    expect(
      result.code,
      `exit ${result.code}; stderr: ${result.stderr}. If this is an "Unexpected argument" error, the CLI needs a --version flag (src/cli.ts + src/config.ts, owned by Agent 11).`,
    ).toBe(0);
    expect(result.network, `unexpected network calls: ${result.network.join('; ')}`).toEqual([]);
    expect(result.stdout).toMatch(/\d+\.\d+\.\d+/);
  }, 60_000);
});
