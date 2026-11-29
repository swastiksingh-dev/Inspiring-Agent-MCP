import { promises as fs } from 'node:fs';
import path from 'node:path';
import { runBinary } from '../analysis/ffmpeg.js';
import { safeJoin } from '../core/paths.js';
import { AppError, type CoreContext } from '../types.js';

/** Optional local sound engine. Never installed automatically; never phones home unless asked. */
const VENV_REL = path.join('tools', 'earshot-venv');

function candidateBinary(ctx: CoreContext): string {
  const root = safeJoin(ctx.config.homeDir, VENV_REL);
  return process.platform === 'win32'
    ? path.join(root, 'Scripts', 'earshot.exe')
    : path.join(root, 'bin', 'earshot');
}

export interface EarshotStatus {
  installed: boolean;
  python: string | null;
  path: string | null;
  version: string | null;
  listeningExtra: boolean | null;
  hint: string;
}

export async function earshotStatus(ctx: CoreContext): Promise<EarshotStatus> {
  let python: string | null = null;
  for (const command of ['python', 'python3']) {
    try {
      const result = await runBinary(command, ['--version'], 10_000);
      python = (result.stdout || result.stderr).trim();
      break;
    } catch {
      // Try the next command name.
    }
  }
  const local = candidateBinary(ctx);
  const candidates = [process.env.EARSHOT_BIN, local, 'earshot'].filter(
    (value): value is string => Boolean(value),
  );
  for (const binary of candidates) {
    try {
      const result = await runBinary(binary, ['doctor'], 30_000);
      const text = `${result.stdout}\n${result.stderr}`;
      return {
        installed: true,
        python,
        path: binary,
        version: /earshot\s+([0-9.]+)/i.exec(text)?.[1] ?? null,
        listeningExtra: /listen/i.test(text) ? true : null,
        hint: 'Ready. No sound is generated or downloaded until you call a sound tool.',
      };
    } catch {
      // Try the next candidate.
    }
  }
  return {
    installed: false,
    python,
    path: null,
    version: null,
    listeningExtra: null,
    hint: python
      ? 'Earshot is not installed. Call sound_ready with install:true to install it into this library’s tools folder.'
      : 'Python 3.10+ is required. Install Python, then call sound_ready with install:true.',
  };
}

/** Explicit, user-triggered install. Only the small base engine — no listening models. */
export async function installEarshot(ctx: CoreContext): Promise<{ ok: true; path: string; note: string }> {
  const status = await earshotStatus(ctx);
  if (status.installed && status.path) {
    return { ok: true, path: status.path, note: 'Earshot was already installed.' };
  }
  if (!status.python) {
    throw new AppError('INTERNAL', 500, status.hint);
  }
  const root = safeJoin(ctx.config.homeDir, VENV_REL);
  await fs.mkdir(root, { recursive: true });
  const python = process.platform === 'win32' ? path.join(root, 'Scripts', 'python.exe') : path.join(root, 'bin', 'python');
  const makeVenv = async (): Promise<void> => {
    await runBinary('python', ['-m', 'venv', root], 180_000);
  };
  if (!(await fs.stat(python).then(() => true).catch(() => false))) await makeVenv();
  await runBinary(
    python,
    ['-m', 'pip', 'install', 'earshot[mcp] @ git+https://github.com/Leonxlnx/earshot'],
    900_000,
  );
  return {
    ok: true,
    path: candidateBinary(ctx),
    note: 'Installed locally. Listening models are not downloaded — call sound_ready again for instructions.',
  };
}

async function binary(ctx: CoreContext): Promise<string> {
  const status = await earshotStatus(ctx);
  if (!status.installed || !status.path) throw new AppError('INTERNAL', 503, status.hint);
  return status.path;
}

/** Run earshot with argv arrays only — user text is always one argument. */
async function run(ctx: CoreContext, args: string[], timeoutMs = 180_000): Promise<string> {
  const result = await runBinary(await binary(ctx), args, timeoutMs);
  return `${result.stdout}\n${result.stderr}`.trim();
}

function absolute(ctx: CoreContext, relative: string): string {
  return safeJoin(ctx.config.homeDir, relative);
}

export async function makeSound(
  ctx: CoreContext,
  request: string,
  options: { durationSec?: number; loudness?: number; seed?: number } = {},
): Promise<{ relativePath: string; absolutePath: string; report: string }> {
  const relative = path.join('generated-audio', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`).replace(/\\/g, '/');
  const out = absolute(ctx, relative);
  const args = ['make', request, '-o', out];
  if (options.durationSec) args.push('--dur', String(options.durationSec));
  if (options.loudness) args.push('--lufs', String(options.loudness));
  if (options.seed !== undefined) args.push('--seed', String(options.seed));
  const report = await run(ctx, args, 300_000);
  return { relativePath: relative, absolutePath: out, report };
}

export async function makeKit(
  ctx: CoreContext,
  preset: 'launch' | 'calm' | 'crisp' | 'minimal' = 'launch',
): Promise<{ relativeDir: string; report: string }> {
  const relative = path.join('generated-audio', `kit-${preset}-${Date.now().toString(36)}`).replace(/\\/g, '/');
  const dir = absolute(ctx, relative);
  await fs.mkdir(dir, { recursive: true });
  const kitFile = path.join(dir, 'kit.json');
  await run(ctx, ['kit', 'init', '--preset', preset, '-o', kitFile]);
  const report = await run(ctx, ['kit', 'render', kitFile, '--out', path.join(dir, 'takes')], 600_000);
  return { relativeDir: relative, report };
}

export async function measureSound(ctx: CoreContext, relativePath: string): Promise<string> {
  return run(ctx, ['measure', absolute(ctx, relativePath), '--json']);
}

export async function critiqueSound(ctx: CoreContext, relativePath: string, profilePath?: string): Promise<string> {
  const args = ['critique', absolute(ctx, relativePath)];
  if (profilePath) args.push('--profile', absolute(ctx, profilePath));
  return run(ctx, args, 600_000);
}

export async function buildSoundProfile(ctx: CoreContext, files: string[], outRelative: string): Promise<string> {
  const out = absolute(ctx, outRelative);
  return run(ctx, ['profile', ...files.map((file) => absolute(ctx, file)), '-o', out], 600_000);
}

export async function soundTimeline(ctx: CoreContext, relativePath: string): Promise<string> {
  return run(ctx, ['timeline', absolute(ctx, relativePath)], 600_000);
}
