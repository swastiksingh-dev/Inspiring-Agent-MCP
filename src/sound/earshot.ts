import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAudioForComparison } from '../analysis/audio.js';
import { runBinary } from '../analysis/ffmpeg.js';
import {
  buildDspProfile,
  dspCritiqueReport,
  dspTimelineReport,
  type DspSoundProfile,
} from '../analysis/sound-report.js';
import { atomicWriteJson, readJsonFile, safeJoin } from '../core/paths.js';
import { AppError, type CoreContext } from '../types.js';

/** Optional local sound engine. Never installed automatically; never phones home unless asked. */
const VENV_REL = path.join('tools', 'earshot-venv');

/**
 * Upstream release v1.0.0, pinned to its immutable commit. A tag can be moved;
 * a commit cannot. Nothing in this module installs a moving branch head.
 * Source: https://github.com/Leonxlnx/earshot/releases/tag/v1.0.0
 */
export const EARSHOT_PINNED_COMMIT = '7a7f7c5c70d4a763a1eca4b3666af7c77e313f97';
const EARSHOT_PIP_SPEC = `earshot[mcp] @ git+https://github.com/Leonxlnx/earshot.git@${EARSHOT_PINNED_COMMIT}`;

/**
 * Only a local operator can set this in the server process environment.
 * Agents cannot change a running server's environment, so an agent-triggered
 * `sound_ready({install:true})` can never satisfy the gate.
 */
export const EARSHOT_INSTALL_ENV = 'INSPIRING_AGENT_ALLOW_EARSHOT_INSTALL';

export type CapabilityState =
  | 'ready'
  | 'venv_missing'
  | 'weights_missing_using_dsp_fallback';

export interface ListeningCapability {
  capabilityState: CapabilityState;
  venvPresent: boolean;
  weightsPresent: boolean;
  cliPath: string | null;
  reason: string;
  hint: string;
}

function candidateBinary(ctx: CoreContext): string {
  const root = safeJoin(ctx.config.homeDir, VENV_REL);
  return process.platform === 'win32'
    ? path.join(root, 'Scripts', 'earshot.exe')
    : path.join(root, 'bin', 'earshot');
}

function venvPython(ctx: CoreContext): string {
  const root = safeJoin(ctx.config.homeDir, VENV_REL);
  return process.platform === 'win32'
    ? path.join(root, 'Scripts', 'python.exe')
    : path.join(root, 'bin', 'python');
}

async function exists(target: string): Promise<boolean> {
  return fs.stat(target).then(() => true).catch(() => false);
}

/** Explicit operator override for the CLI location (env, not agent-writable). */
function overriddenBinary(): string | null {
  const raw = process.env.EARSHOT_BIN;
  return raw && raw.trim() ? raw.trim() : null;
}

function weightDirs(ctx: CoreContext): string[] {
  const venv = safeJoin(ctx.config.homeDir, VENV_REL);
  return [
    process.env.EARSHOT_WEIGHTS_DIR,
    path.join(venv, 'share', 'earshot', 'models'),
    safeJoin(ctx.config.homeDir, 'tools', 'earshot-models'),
    path.join(os.homedir(), '.cache', 'earshot'),
    path.join(os.homedir(), '.cache', 'huggingface', 'hub'),
  ].filter((value): value is string => Boolean(value));
}

const MODEL_FILE = /\.(safetensors|pt|pth|onnx|bin|msgpack)$/i;

/** Deterministic, local-only check — no model is downloaded and no command is run. */
async function hasModelWeights(ctx: CoreContext): Promise<boolean> {
  const hubDir = path.join(os.homedir(), '.cache', 'huggingface', 'hub');
  for (const dir of weightDirs(ctx)) {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    // The shared HF cache may hold models for other apps; only earshot's CLAP/AST count.
    const isHub = dir === hubDir;
    if (!isHub && entries.some((entry) => MODEL_FILE.test(entry.name))) return true;
    // Hugging Face caches models as models--<owner>--<name>/snapshots/<rev>/<file>.
    for (const entry of entries.filter(
      (item) =>
        item.isDirectory() &&
        item.name.startsWith('models--') &&
        (!isHub || /clap|ast|earshot/i.test(item.name)),
    )) {
      const snapshots = path.join(dir, entry.name, 'snapshots');
      let revisions: import('node:fs').Dirent[];
      try {
        revisions = await fs.readdir(snapshots, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const revision of revisions.filter((item) => item.isDirectory())) {
        try {
          const files = await fs.readdir(path.join(snapshots, revision.name));
          if (files.some((file) => MODEL_FILE.test(file))) return true;
        } catch {
          // Keep checking other revisions.
        }
      }
    }
  }
  return false;
}

/**
 * Deterministically decide which listening capabilities exist BEFORE running
 * any earshot command. Never downloads weights, never runs pip or git.
 */
export async function getListeningCapability(ctx: CoreContext): Promise<ListeningCapability> {
  const override = overriddenBinary();
  const overridePresent = override ? await exists(override) : false;
  const cli = overridePresent ? (override as string) : candidateBinary(ctx);
  const venvPresent = overridePresent || (await exists(venvPython(ctx))) || (await exists(cli));

  if (!venvPresent) {
    const hint =
      `The optional local sound engine is not installed. Listening tools will not run and nothing was downloaded. ` +
      `A local operator must set ${EARSHOT_INSTALL_ENV}=1 in the server environment, then explicitly confirm installation. ` +
      `Deterministic sound analysis still works without it.`;
    return {
      capabilityState: 'venv_missing',
      venvPresent: false,
      weightsPresent: false,
      cliPath: null,
      reason: 'The pinned earshot venv is absent.',
      hint,
    };
  }

  const weightsPresent = await hasModelWeights(ctx);
  if (!weightsPresent) {
    return {
      capabilityState: 'weights_missing_using_dsp_fallback',
      venvPresent: true,
      weightsPresent: false,
      cliPath: cli,
      reason: 'The pinned venv exists but no listening model weights were found locally.',
      hint:
        'Listening model weights are not installed. The deterministic ffmpeg DSP report is used instead — ' +
        'this is a working fallback, not a failure. Nothing is downloaded automatically; a local operator ' +
        'may fetch the models explicitly and set EARSHOT_WEIGHTS_DIR if they live outside the default cache.',
    };
  }

  return {
    capabilityState: 'ready',
    venvPresent: true,
    weightsPresent: true,
    cliPath: cli,
    reason: 'Pinned venv and listening weights are present.',
    hint: 'Listening tools are ready. No model is downloaded on this call.',
  };
}

export interface EarshotStatus {
  installed: boolean;
  python: string | null;
  path: string | null;
  version: string | null;
  listeningExtra: boolean | null;
  capabilityState: CapabilityState;
  weightsPresent: boolean;
  pinnedCommit: string;
  installAllowed: boolean;
  hint: string;
}

/** Non-mutating status. Reports capability and the pinned source, never installs. */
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

  let installed = false;
  let foundPath: string | null = null;
  let version: string | null = null;
  let listeningExtra: boolean | null = null;
  const override = overriddenBinary();
  const candidates = [override, candidateBinary(ctx), 'earshot'].filter(
    (value): value is string => Boolean(value),
  );
  for (const binary of candidates) {
    try {
      const result = await runBinary(binary, ['doctor'], 30_000);
      const text = `${result.stdout}\n${result.stderr}`;
      installed = true;
      foundPath = binary;
      version = /earshot\s+([0-9.]+)/i.exec(text)?.[1] ?? null;
      listeningExtra = /listen/i.test(text) ? true : null;
      break;
    } catch {
      // Try the next candidate.
    }
  }

  const capability = await getListeningCapability(ctx);
  const auth = installAuthorization();
  const hint = installed
    ? capability.hint
    : auth.authorized
      ? 'Earshot is not installed. Local installation has been enabled; a human must explicitly confirm it.'
      : `Earshot is not installed. Installation is a human-only action: a local operator must set ` +
        `${EARSHOT_INSTALL_ENV}=1 in the server environment and explicitly confirm. Agents cannot install software; ` +
        `deterministic sound analysis works without it.`;

  return {
    installed,
    python,
    path: foundPath,
    version,
    listeningExtra,
    capabilityState: capability.capabilityState,
    weightsPresent: capability.weightsPresent,
    pinnedCommit: EARSHOT_PINNED_COMMIT,
    installAllowed: auth.authorized,
    hint,
  };
}

export interface InstallAuthorization {
  authorized: boolean;
  reason: string;
  hint: string;
}

/** Environment half of the human gate. Agent 6 may use this to answer early. */
export function installAuthorization(): InstallAuthorization {
  if (process.env[EARSHOT_INSTALL_ENV] !== '1') {
    return {
      authorized: false,
      reason: `${EARSHOT_INSTALL_ENV} is not set to 1 in the server environment.`,
      hint:
        `A local operator must set ${EARSHOT_INSTALL_ENV}=1 in the environment that starts this server, ` +
        `then explicitly confirm installation. No package manager is run by an agent.`,
    };
  }
  return {
    authorized: true,
    reason: 'A local operator enabled installation in the server environment.',
    hint: `Explicit confirmation is still required. The source is pinned to commit ${EARSHOT_PINNED_COMMIT}.`,
  };
}

/** Human-readable install steps for MCP status calls (never performs installation). */
export function soundInstallInstructions(_ctx?: CoreContext): Record<string, unknown> {
  return {
    installRequiresHuman: true,
    homeDir: _ctx?.config.homeDir ?? null,
    envFlag: EARSHOT_INSTALL_ENV,
    pinnedCommit: EARSHOT_PINNED_COMMIT,
    steps: [
      `A local operator sets ${EARSHOT_INSTALL_ENV}=1 in the environment that starts the server.`,
      'The same local operator explicitly confirms the install from their own terminal.',
      'Only then may installEarshot run, from the pinned commit; listening models are never downloaded automatically.',
    ],
    hint: 'An agent cannot install software or run git/pip commands. Ask a local human to enable and confirm the optional sound engine; nothing was installed by this call.',
  };
}

export interface InstallOptions {
  /** Must be true from a real local human, never inferred from a tool argument. */
  operatorConfirmed?: boolean;
}

/**
 * Explicit, human-triggered install of the PINNED release only.
 * Requires both the operator-only environment flag and an explicit confirmation.
 * Rejects every agent-callable path with a clear instruction; never downloads models.
 */
export async function installEarshot(
  ctx: CoreContext,
  options: InstallOptions = {},
): Promise<{ ok: true; path: string; pinnedCommit: string; note: string }> {
  const auth = installAuthorization();
  if (!auth.authorized || options.operatorConfirmed !== true) {
    throw new AppError(
      'VALIDATION_ERROR',
      403,
      `Installing the local sound engine is a human-only action. ${auth.hint} ` +
        `Explicit confirmation is required (operatorConfirmed). The source is pinned to commit ${EARSHOT_PINNED_COMMIT}; ` +
        `nothing was downloaded or executed.`,
    );
  }

  const status = await earshotStatus(ctx);
  if (status.installed && status.path) {
    return {
      ok: true,
      path: status.path,
      pinnedCommit: EARSHOT_PINNED_COMMIT,
      note: 'Earshot was already installed; no command was run.',
    };
  }
  if (!status.python) {
    throw new AppError('INTERNAL', 500, status.hint);
  }

  const root = safeJoin(ctx.config.homeDir, VENV_REL);
  await fs.mkdir(root, { recursive: true });
  const python = venvPython(ctx);
  if (!(await exists(python))) {
    await runBinary('python', ['-m', 'venv', root], 180_000);
  }
  // The only pip invocation in the codebase, pinned to an immutable commit.
  await runBinary(python, ['-m', 'pip', 'install', EARSHOT_PIP_SPEC], 900_000);

  return {
    ok: true,
    path: candidateBinary(ctx),
    pinnedCommit: EARSHOT_PINNED_COMMIT,
    note: 'Installed locally from the pinned commit. Listening models are not downloaded — they are explicit, separate actions.',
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

export interface ListeningToolResult {
  capabilityState: CapabilityState;
  report: string;
  usedFallback: boolean;
  hint?: string;
}
export interface TimelineResult extends ListeningToolResult {
  filePath: string;
}
export interface ProfileResult extends ListeningToolResult {
  profile: string;
}
export interface CritiqueResult extends ListeningToolResult {
  filePath: string;
}

/** Source audio for a fallback: reuse cache, otherwise measure in memory (no writes). */
async function fallbackAudio(ctx: CoreContext, relativePath: string, label: string) {
  return loadAudioForComparison(ctx, relativePath, label);
}

async function readDspProfile(ctx: CoreContext, relativePath: string): Promise<DspSoundProfile | null> {
  const raw = await readJsonFile<unknown>(absolute(ctx, relativePath));
  if (raw && typeof raw === 'object' && (raw as DspSoundProfile).kind === 'dsp-fallback') {
    return raw as DspSoundProfile;
  }
  return null;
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

/**
 * Timeline with deterministic capability detection. Missing weights produce a
 * real DSP timeline, not an error. Missing venv produces a clear instruction.
 */
export async function soundTimeline(ctx: CoreContext, relativePath: string): Promise<TimelineResult> {
  const capability = await getListeningCapability(ctx);
  if (capability.capabilityState === 'venv_missing') {
    return {
      capabilityState: capability.capabilityState,
      filePath: relativePath,
      report: capability.hint,
      usedFallback: false,
      hint: capability.hint,
    };
  }
  if (capability.capabilityState === 'weights_missing_using_dsp_fallback') {
    const audio = await fallbackAudio(ctx, relativePath, 'sound-timeline');
    return {
      capabilityState: capability.capabilityState,
      filePath: relativePath,
      report: dspTimelineReport(audio),
      usedFallback: true,
      hint: capability.hint,
    };
  }
  const report = await run(ctx, ['timeline', absolute(ctx, relativePath)], 600_000);
  return { capabilityState: 'ready', filePath: relativePath, report, usedFallback: false };
}

/**
 * Profile with capability detection. Without weights, writes a portable DSP
 * profile JSON to outPath instead of failing or downloading a model.
 */
export async function buildSoundProfile(
  ctx: CoreContext,
  files: string[],
  outRelative: string,
): Promise<ProfileResult> {
  const capability = await getListeningCapability(ctx);
  if (capability.capabilityState === 'venv_missing') {
    return {
      capabilityState: capability.capabilityState,
      profile: outRelative,
      report: capability.hint,
      usedFallback: false,
      hint: capability.hint,
    };
  }
  if (capability.capabilityState === 'weights_missing_using_dsp_fallback') {
    const audios = await Promise.all(
      files.map((file) => fallbackAudio(ctx, file, 'sound-profile')),
    );
    const pairs = files.flatMap((file, index) => {
      const audio = audios[index];
      return audio ? [{ file, audio }] : [];
    });
    const { profile, report } = buildDspProfile(pairs);
    await atomicWriteJson(absolute(ctx, outRelative), profile);
    return {
      capabilityState: capability.capabilityState,
      profile: outRelative,
      report,
      usedFallback: true,
      hint: capability.hint,
    };
  }
  const out = absolute(ctx, outRelative);
  const report = await run(
    ctx,
    ['profile', ...files.map((file) => absolute(ctx, file)), '-o', out],
    600_000,
  );
  return { capabilityState: 'ready', profile: outRelative, report, usedFallback: false };
}

/** Critique with capability detection. Falls back to the deterministic scorecard. */
export async function critiqueSound(
  ctx: CoreContext,
  relativePath: string,
  profilePath?: string,
): Promise<CritiqueResult> {
  const capability = await getListeningCapability(ctx);
  if (capability.capabilityState === 'venv_missing') {
    return {
      capabilityState: capability.capabilityState,
      filePath: relativePath,
      report: capability.hint,
      usedFallback: false,
      hint: capability.hint,
    };
  }
  if (capability.capabilityState === 'weights_missing_using_dsp_fallback') {
    const audio = await fallbackAudio(ctx, relativePath, 'sound-critique');
    const profile = profilePath ? await readDspProfile(ctx, profilePath) : null;
    return {
      capabilityState: capability.capabilityState,
      filePath: relativePath,
      report: dspCritiqueReport(audio, profile),
      usedFallback: true,
      hint: capability.hint,
    };
  }
  const args = ['critique', absolute(ctx, relativePath)];
  if (profilePath) args.push('--profile', absolute(ctx, profilePath));
  return {
    capabilityState: 'ready',
    filePath: relativePath,
    report: await run(ctx, args, 600_000),
    usedFallback: false,
  };
}
