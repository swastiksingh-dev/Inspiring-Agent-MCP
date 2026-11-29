import path from 'node:path';
import type { AudioAnalysis, CoreContext } from '../types.js';
import { readJsonFile, safeJoin } from '../core/paths.js';
import { analysisDir } from '../core/items.js';
import { loadAudioForComparison, readAudioSummary } from './audio.js';

function clock(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return 'the end';
  const value = Math.max(0, Math.round(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

/** Plain-language instructions an agent can follow without interpreting raw numbers. */
export function reusePlan(audio: AudioAnalysis): string {
  if (!audio.hasAudio) {
    return 'This video has no audio track. Keep the picture quiet and do not add invented music.';
  }
  const lines: string[] = [];
  const firstSound = audio.timeline.find((point) => point.rmsDb > -45)?.time;
  if (firstSound !== undefined && firstSound < 1) {
    lines.push('The sound starts almost immediately — keep the picture calm for the first beat rather than adding a whoosh.');
  } else if (firstSound !== undefined) {
    lines.push(`Start calm: let the first real sound arrive around ${clock(firstSound)}.`);
  } else if (audio.silences.length) {
    lines.push(`Start calm: there is a silent gap until ${clock(audio.silences[0]?.end)}.`);
  }
  if (audio.estimatedBpm) {
    lines.push(`There is an estimated pulse of about ${audio.estimatedBpm} BPM — place important cuts on that beat, and call it an estimate.`);
  }
  // Pick change points spread across the edit, not five that all happen in the first seconds.
  const spread: number[] = [];
  for (const time of audio.peaks) {
    if (spread.every((picked) => Math.abs(picked - time) >= 3)) spread.push(time);
    if (spread.length >= 5) break;
  }
  const changePoints = spread.map((time) => clock(time));
  if (changePoints.length) {
    lines.push(`The sound changes near ${changePoints.join(', ')}; those are good places to cut if the picture changes there too.`);
  }
  if (audio.silences.length) {
    const last = audio.silences[audio.silences.length - 1];
    lines.push(`Keep a short silence near the end (the reference has one around ${clock(last?.start)}).`);
  }
  lines.push(`Finish quieter than you started: the reference averages ${audio.meanDb?.toFixed(1) ?? 'an unknown'} dB with a peak of ${audio.maxDb?.toFixed(1) ?? 'an unknown'} dB. Match its shape, not just its volume.`);
  if (audio.warnings.length) lines.push(...audio.warnings);
  return lines.join(' ');
}

/** How the sound feels, written the way an editor would say it. */
export interface FeelInfo {
  narration: string;
  rules: Array<{ sound: string; picture: string }>;
  energyShape: number[];
}

function energyBins(audio: AudioAnalysis, bins = 8): number[] {
  const duration = audio.durationSec ?? 0;
  if (!audio.hasAudio || duration <= 0 || audio.timeline.length === 0) {
    return Array.from({ length: bins }, () => 0);
  }
  return Array.from({ length: bins }, (_, index) => {
    const start = (duration * index) / bins;
    const end = (duration * (index + 1)) / bins;
    const points = audio.timeline.filter((point) => point.time >= start && point.time < end);
    if (points.length === 0) return 0;
    const mean = points.reduce((sum, point) => sum + point.rmsDb, 0) / points.length;
    return Math.round(Math.max(0, Math.min(1, (mean + 60) / 60)) * 100) / 100;
  });
}

/** Turn measurements into human feeling words and into edit instructions. */
export function feelInfo(audio: AudioAnalysis): FeelInfo {
  if (!audio.hasAudio) {
    return {
      narration: 'This video has no audio track. The feeling comes from the pictures alone — keep them calm and let the type do the work.',
      rules: [{ sound: 'no audio', picture: 'Use slow, deliberate motion; no flashy effects.' }],
      energyShape: energyBins(audio),
    };
  }
  const parts: string[] = [];
  const energy = energyBins(audio);
  const first = audio.silences[0];
  if (first && first.start <= Math.max(2, (audio.durationSec ?? 0) * 0.15)) {
    parts.push(
      `${clock(0)}–${clock(first.end)} is almost nothing — like a held breath before something begins.`,
    );
  } else {
    parts.push(`${clock(0)} starts with sound already present, so keep the picture calm for the first beat.`);
  }
  if (audio.estimatedBpm) {
    parts.push(`Around then a pulse appears — about ${audio.estimatedBpm} BPM, an estimate. This is where the edit should wake up.`);
  }
  const [early, late] = [energy.slice(0, 3), energy.slice(-3)];
  const earlyMean = early.reduce((a, b) => a + b, 0) / Math.max(1, early.length);
  const lateMean = late.reduce((a, b) => a + b, 0) / Math.max(1, late.length);
  if (lateMean < earlyMean * 0.8) {
    parts.push('The energy falls away near the end. Let the picture fall with it and land the mark in quiet.');
  } else {
    parts.push('The energy stays fairly level to the end. Create the release yourself with a shorter, quieter last shot.');
  }
  if (audio.silences.length) {
    const last = audio.silences[audio.silences.length - 1];
    parts.push(`There is a silence near ${clock(last?.start)}. Put the two-beat pause before your final line there.`);
  }
  const rules: FeelInfo['rules'] = [
    { sound: 'quiet open', picture: 'Hold a near-still image; one mark or word, slow breath, no effect.' },
    { sound: 'pulse enters', picture: 'Start one-word-per-shot cuts on the beat; add a flash on the first strong hit.' },
    { sound: 'sound changes', picture: 'Cut when the picture changes too; use a whip blur only on an energy carry.' },
    { sound: 'warmer / lower energy', picture: 'Lengthen shots to 2–4 seconds, slow push, small mono labels.' },
    { sound: 'silence before the end', picture: 'Stop moving. One clean line, then the mark, then hold.' },
    { sound: 'quiet finish', picture: 'End quieter and stiller than you began; no end card crawl.' },
  ];
  return { narration: parts.join(' '), rules, energyShape: energy };
}

export interface SoundComparison {
  reference: string;
  draft: string;
  verdict: string;
  differences: string[];
  draftHasAudio: boolean;
  /** Plain-language comparison of how the two edits feel. */
  feel: {
    energyMatch: 'close' | 'different' | 'unknown';
    narration: string;
    fixes: string[];
  };
}

/** Measure a draft sitting in the library and compare it with the reference, in plain words. */
export async function compareSound(
  ctx: CoreContext,
  reference: AudioAnalysis,
  draftRelativePath: string,
  preloadedDraft?: AudioAnalysis,
): Promise<SoundComparison> {
  // Containment is enforced before this call by the caller (safeJoin).
  // Never write audio.json / sound-map.jpg into the draft's cache while comparing.
  const draft = preloadedDraft ?? (await loadAudioForComparison(ctx, draftRelativePath));
  const differences: string[] = [];
  if (!draft.hasAudio) {
    differences.push('The draft has no audio track at all. Add a licensed music bed before rendering.');
  } else {
    if (reference.meanDb !== null && draft.meanDb !== null) {
      const delta = Math.round((draft.meanDb - reference.meanDb) * 10) / 10;
      if (Math.abs(delta) >= 1.5) {
        differences.push(
          delta > 0
            ? `The draft is ${Math.abs(delta)} dB louder on average than the reference. Lower the level and restore the dynamics instead of pushing it louder.`
            : `The draft is ${Math.abs(delta)} dB quieter than the reference. Raise the music bed gently.`,
        );
      } else {
        differences.push('The overall loudness is close to the reference. Keep it.');
      }
    }
    if (reference.maxDb !== null && draft.maxDb !== null && draft.maxDb > -1) {
      differences.push('The draft peaks close to clipping. Pull the loudest moment down to leave headroom.');
    }
    const refSilence = reference.silenceRatio;
    const draftSilence = draft.silenceRatio;
    if (refSilence > 0.01 && draftSilence < refSilence / 2) {
      differences.push('The reference has real silences but the draft is almost continuously loud. Put a two-beat silence before the final line.');
    }
    if (reference.estimatedBpm && draft.estimatedBpm) {
      const delta = Math.abs(reference.estimatedBpm - draft.estimatedBpm);
      if (delta > 12) {
        differences.push('The draft’s pulse is far from the reference’s. Re-cut to the reference beat grid instead of the new one.');
      }
    }
    if (draft.peaks.length < Math.min(3, reference.peaks.length)) {
      differences.push('The draft has fewer sound changes than the reference. Let some moments breathe instead of filling every gap.');
    }
  }
  if (differences.length === 0) {
    differences.push('No large difference was found in the basic sound measurements. Still listen before declaring it finished.');
  }
  const refShape = energyBins(reference);
  const draftShape = energyBins(draft);
  let energyMatch: 'close' | 'different' | 'unknown' = 'unknown';
  if (draft.hasAudio && reference.hasAudio) {
    const gap =
      refShape.reduce((sum, value, index) => sum + Math.abs(value - (draftShape[index] ?? 0)), 0) /
      refShape.length;
    energyMatch = gap <= 0.18 ? 'close' : 'different';
    if (energyMatch === 'different') {
      differences.push(
        'The energy shape does not feel like the reference: the rises and drops happen in different places. Re-cut to the reference’s sound changes rather than your own rhythm.',
      );
    } else {
      differences.push('The rise-and-fall shape now feels close to the reference. Keep it.');
    }
  }
  const refLast = reference.silences[reference.silences.length - 1];
  if (refLast && refLast.start > (reference.durationSec ?? 0) * 0.75 && draft.hasAudio) {
    const draftQuietEnd = draft.silences.some((gap) => gap.start > (draft.durationSec ?? 0) * 0.75);
    if (!draftQuietEnd) {
      differences.push('The reference goes quiet before the end but the draft does not. Leave that pause before the final line.');
    }
  }
  const bad = differences.filter((line) => !/close to the reference|Keep it|No large difference/.test(line));
  return {
    reference: 'reference video',
    draft: draftRelativePath,
    verdict: bad.length
      ? `Fix ${bad.length} sound issue${bad.length === 1 ? '' : 's'} before rendering the final.`
      : 'The draft’s basic sound measurements match the reference.',
    differences,
    draftHasAudio: draft.hasAudio,
    feel: {
      energyMatch,
      narration: feelInfo(reference).narration,
      fixes: differences.filter((line) => !/Keep it|close to the reference/.test(line)).slice(0, 5),
    },
  };
}

/** Resolve and validate a draft path supplied by an agent.
 * Agents receive absolute paths from `get_item`, but library-internal relative
 * paths are valid too. Handle both on Windows and POSIX before containment is
 * checked; stripping a leading "/" used to turn "/tmp/x" into "tmp/x" on Linux.
 */
export function resolveDraftPath(ctx: CoreContext, raw: string): string {
  const root = path.resolve(ctx.config.homeDir);
  const windowsAbsolute = /^[A-Za-z]:[\\/]/.test(raw);
  const native = raw.replace(/[/\\]/g, path.sep);
  const relative = path.isAbsolute(native) || windowsAbsolute
    ? path.relative(root, path.resolve(native))
    : raw.replace(/\\/g, '/').replace(/^\/+/, '');
  const absolute = safeJoin(root, relative);
  if (absolute !== root && !absolute.startsWith(root + path.sep)) {
    throw new Error('Path must be inside the Inspiring Agent library.');
  }
  return relative.replace(/\\/g, '/');
}

/* ------------------------------------------------------------------ *
 * Frozen contracts: beat grid + visual fit scorecard.                 *
 * Every tempo figure below is ESTIMATED by the local DSP pass.        *
 * No model, no network, and no write into the draft's analysis cache.  *
 * ------------------------------------------------------------------ */

/** A beat/sound-change moment mapped to cut frames at common rates. */
export interface CutGridPoint {
  sec: number;
  frame24: number;
  frame30: number;
  frame60: number;
  strength: number;
  kind: string;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Strength of the measured sound change at a moment, 0..1. */
function beatStrength(audio: AudioAnalysis, sec: number): number {
  const near = audio.timeline.filter((point) => Math.abs(point.time - sec) <= 0.15);
  if (near.length === 0) return 0.5;
  const levels = near.map((point) => point.rmsDb);
  const spread = Math.max(...levels) - Math.min(...levels);
  return round(Math.max(0, Math.min(1, spread / 12)), 2);
}

/**
 * Map estimated sound-change moments to cut frames at 24/30/60 fps.
 * `sceneTimestamps` are optional visual cuts from the cached analysis; a beat
 * that coincides with one is labelled `beat+cut`. BPM remains ESTIMATED.
 */
export function buildCutGrid(audio: AudioAnalysis, sceneTimestamps: number[] = []): CutGridPoint[] {
  if (!audio.hasAudio || audio.peaks.length === 0) return [];
  const duration = audio.durationSec ?? 0;
  return audio.peaks
    .filter((sec) => sec >= 0 && (!duration || sec <= duration + 0.5))
    .map((sec) => ({
      sec: round(sec, 3),
      frame24: Math.round(sec * 24),
      frame30: Math.round(sec * 30),
      frame60: Math.round(sec * 60),
      strength: beatStrength(audio, sec),
      kind: sceneTimestamps.some((cut) => Math.abs(cut - sec) <= 0.12) ? 'beat+cut' : 'beat',
    }));
}

export interface FitScorecard {
  score: number;
  passed: boolean;
  blockers: string[];
  warnings: string[];
  passedChecks: string[];
}

export interface FitOptions {
  /** Visual cut times in seconds, when the caller has them (e.g. sceneTimestamps). */
  cuts?: number[];
}

function estimatedBeatPeriod(audio: AudioAnalysis): number | null {
  if (audio.estimatedBpm && audio.estimatedBpm > 0) return 60 / audio.estimatedBpm;
  const gaps = audio.peaks
    .slice(1)
    .map((time, index) => time - (audio.peaks[index] ?? 0))
    .filter((gap) => gap >= 0.25 && gap <= 1.0);
  if (gaps.length < 2) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

function meanDbAt(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/**
 * Plain pass/fail gate for an edit. Real problems go in `blockers`;
 * "no large difference" notes go in `passedChecks` or `warnings` only.
 * A clean draft can pass with blockers.length === 0.
 */
export function scoreVisualFit(
  reference: AudioAnalysis,
  draft: AudioAnalysis,
  options: FitOptions = {},
): FitScorecard {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const passedChecks: string[] = [];
  let score = 100;
  const deduct = (points: number): void => {
    score = Math.max(0, score - points);
  };

  if (!draft.hasAudio) {
    blockers.push('The draft has no audio track. Add a licensed music bed before rendering.');
    deduct(40);
    return {
      score,
      passed: false,
      blockers,
      warnings,
      passedChecks,
    };
  }

  if (reference.meanDb !== null && draft.meanDb !== null) {
    const delta = draft.meanDb - reference.meanDb;
    if (Math.abs(delta) > 3) {
      blockers.push(
        `Average loudness drifts ${Math.abs(delta).toFixed(1)} dB ${delta > 0 ? 'above' : 'below'} the reference. Match its level without flattening the dynamics.`,
      );
      deduct(15);
    } else if (Math.abs(delta) > 1.5) {
      warnings.push(
        `Average loudness is ${Math.abs(delta).toFixed(1)} dB ${delta > 0 ? 'above' : 'below'} the reference. A small trim would bring it closer.`,
      );
      deduct(5);
    } else {
      passedChecks.push('Overall loudness is close to the reference.');
    }
  }

  if (draft.maxDb !== null && draft.maxDb > -1) {
    blockers.push('The draft peaks close to clipping. Pull the loudest moment down to leave headroom.');
    deduct(10);
  } else {
    passedChecks.push('The draft has headroom at its peak.');
  }

  const duration = draft.durationSec ?? 0;
  const earlyMean = meanDbAt(
    draft.timeline.filter((point) => point.time < duration * 0.25).map((point) => point.rmsDb),
  );
  const lateMean = meanDbAt(
    draft.timeline.filter((point) => point.time > duration * 0.75).map((point) => point.rmsDb),
  );
  if (earlyMean !== null && lateMean !== null) {
    const drift = lateMean - earlyMean;
    if (drift > 8) {
      blockers.push(
        `Loudness drifts upward by ${drift.toFixed(1)} dB across the draft. Bring the later section down so the ending can breathe.`,
      );
      deduct(12);
    } else if (Math.abs(drift) > 4) {
      warnings.push(
        `Loudness changes by ${Math.abs(drift).toFixed(1)} dB from start to end. Check that this is intentional.`,
      );
      deduct(4);
    } else {
      passedChecks.push('Loudness stays stable across the draft.');
    }
  }

  // A dead-hold is a silent stretch that also has no picture change in it.
  const endZone = duration * 0.8;
  const holds = draft.silences.filter((gap) => gap.end - gap.start > 2.2 && gap.start < endZone);
  if (holds.length) {
    const worst = holds.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
    const hasCutInside = (options.cuts ?? []).some((cut) => cut > worst.start && cut < worst.end);
    if (!hasCutInside) {
      blockers.push(
        `Static dead-hold of ${(worst.end - worst.start).toFixed(1)} s at ${clock(worst.start)}: no sound change and no cut for more than 2.2 s. Add a cut or a licensed sound.`,
      );
      deduct(15);
    } else {
      passedChecks.push('Long silent stretches contain a picture cut, so they do not read as dead-holds.');
    }
  } else {
    passedChecks.push('No static dead-hold longer than 2.2 s.');
  }

  const refEnd = [...reference.silences]
    .reverse()
    .find((gap) => gap.start > (reference.durationSec ?? 0) * 0.75);
  const draftEnd = [...draft.silences]
    .reverse()
    .find((gap) => gap.start > duration * 0.75);
  if (refEnd && !draftEnd) {
    blockers.push(
      `The reference goes quiet near ${clock(refEnd.start)} but the draft does not. Leave a pause before the final mark.`,
    );
    deduct(20);
  } else if (refEnd && draftEnd) {
    passedChecks.push('The draft keeps a quiet ending like the reference.');
  } else if (draftEnd) {
    passedChecks.push('The draft ends quietly.');
  } else {
    warnings.push('Neither edit has a measured end silence; check the ending by eye and ear.');
    deduct(5);
  }

  const cuts = options.cuts ?? [];
  const period = estimatedBeatPeriod(draft);
  if (cuts.length >= 2 && period) {
    const phase = draft.peaks[0] ?? 0;
    const misses = cuts.filter((cut) => {
      const nearest = phase + Math.round((cut - phase) / period) * period;
      return Math.abs(cut - nearest) > period * 0.25;
    }).length;
    if (misses / cuts.length > 0.6) {
      blockers.push(
        `${misses} of ${cuts.length} cuts miss the ESTIMATED beat grid. Re-cut to the measured sound changes instead of an arbitrary rhythm.`,
      );
      deduct(15);
    } else {
      passedChecks.push(`${cuts.length - misses} of ${cuts.length} cuts sit on the ESTIMATED beat grid.`);
    }
  } else {
    warnings.push(
      'No cut timestamps were supplied, so cut rhythm against the ESTIMATED beat grid could not be verified.',
    );
    deduct(3);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, passed: blockers.length === 0, blockers, warnings, passedChecks };
}

/** Read a cached beat grid without re-running ffmpeg or any analysis. */
export async function readCutGrid(
  ctx: CoreContext,
  source: string | Record<string, unknown> | null | undefined,
): Promise<CutGridPoint[] | null> {
  if (!source) return null;
  if (typeof source === 'object') {
    const existing = (source as { cutGrid?: unknown }).cutGrid;
    if (Array.isArray(existing)) return existing as CutGridPoint[];
    const embedded = (source as { audio?: AudioAnalysis }).audio;
    if (embedded && typeof embedded === 'object' && Array.isArray(embedded.timeline)) {
      const timestamps = (source as { sceneTimestamps?: unknown }).sceneTimestamps;
      return buildCutGrid(embedded, Array.isArray(timestamps) ? (timestamps as number[]) : []);
    }
    return null;
  }
  const audio = await readAudioSummary(ctx, source);
  if (!audio) return null;
  const cached = await readJsonFile<{
    sceneTimestamps?: number[];
    cutGrid?: CutGridPoint[];
  }>(safeJoin(ctx.config.homeDir, analysisDir(source), 'analysis.json'));
  if (Array.isArray(cached?.cutGrid)) return cached.cutGrid;
  return buildCutGrid(audio, cached?.sceneTimestamps ?? []);
}

export const getCutGrid = readCutGrid;

export interface EditFitAssessment extends SoundComparison {
  scorecard: FitScorecard;
  cutGrid: CutGridPoint[];
}

/**
 * One call for Agent 6's `check_my_edit`: comparison, frozen scorecard and
 * beat-to-frame grid. Reads (or measures in memory) the draft without writing
 * to its cached audio.json / sound-map.jpg.
 */
export async function assessEditFit(
  ctx: CoreContext,
  reference: AudioAnalysis,
  draftRelativePath: string,
  options: FitOptions = {},
): Promise<EditFitAssessment> {
  const draft = await loadAudioForComparison(ctx, draftRelativePath);
  const comparison = await compareSound(ctx, reference, draftRelativePath, draft);
  return {
    ...comparison,
    scorecard: scoreVisualFit(reference, draft, options),
    cutGrid: buildCutGrid(draft, options.cuts ?? []),
  };
}

/** MCP's optional-helper lookup uses these names; thin aliases declared after the target. */
export const assessEdit = assessEditFit;
export const assessFit = assessEditFit;

/* ------------------------------------------------------------------ *
 * Deterministic DSP fallback reports used by the optional listening   *
 * tools when the venv exists but model weights are absent.             *
 * ------------------------------------------------------------------ */

export function dspTimelineReport(audio: AudioAnalysis): string {
  return [
    'Deterministic sound timeline (ffmpeg DSP fallback — listening models are not installed).',
    `Duration: ${audio.durationSec ? `${audio.durationSec.toFixed(1)} s` : 'unknown'}.`,
    audio.hasAudio
      ? `Sound changes (estimated): ${audio.peaks.length ? audio.peaks.map(clock).join(', ') : 'none detected'}.`
      : 'No audio track was found.',
    `Estimated pulse: ${audio.estimatedBpm ? `about ${audio.estimatedBpm} BPM (ESTIMATED)` : 'not detectable'}.`,
    `Silent gaps: ${audio.silences.length ? audio.silences.map((gap) => `${clock(gap.start)}–${clock(gap.end)}`).join(', ') : 'none detected'}.`,
    reusePlan(audio),
  ].join('\n');
}

export interface DspSoundProfile {
  kind: 'dsp-fallback';
  estimated: true;
  builtAt: string;
  sources: Array<{
    file: string;
    meanDb: number | null;
    maxDb: number | null;
    silenceRatio: number;
    estimatedBpm: number | null;
    peaks: number[];
    character: string;
  }>;
  target: {
    meanDb: number | null;
    maxDb: number | null;
    silenceRatio: number;
    estimatedBpm: number | null;
    peaks: number[];
  };
  note: string;
}

/** Build a portable DSP profile from measured references — no listening model, no download. */
export function buildDspProfile(
  sources: Array<{ file: string; audio: AudioAnalysis }>,
): { profile: DspSoundProfile; report: string } {
  const entries = sources.map(({ file, audio }) => ({
    file,
    meanDb: audio.meanDb,
    maxDb: audio.maxDb,
    silenceRatio: audio.silenceRatio,
    estimatedBpm: audio.estimatedBpm,
    peaks: audio.peaks,
    character: audio.character,
  }));
  const first = sources[0]?.audio;
  const profile: DspSoundProfile = {
    kind: 'dsp-fallback',
    estimated: true,
    builtAt: new Date().toISOString(),
    sources: entries,
    target: {
      meanDb: first?.meanDb ?? null,
      maxDb: first?.maxDb ?? null,
      silenceRatio: first?.silenceRatio ?? 0,
      estimatedBpm: first?.estimatedBpm ?? null,
      peaks: first?.peaks ?? [],
    },
    note: 'Deterministic DSP profile. Tempo values are ESTIMATED; no listening model was used.',
  };
  return {
    profile,
    report: `DSP profile built from ${entries.length} reference(s). No listening model or model download was used. Tempo is ESTIMATED.`,
  };
}

function targetAsAudio(target: DspSoundProfile['target']): AudioAnalysis {
  return {
    hasAudio: true,
    codec: null,
    channels: null,
    sampleRate: null,
    durationSec: null,
    meanDb: target.meanDb,
    maxDb: target.maxDb,
    silenceRatio: target.silenceRatio,
    silences: [],
    timeline: [],
    peaks: target.peaks,
    estimatedBpm: target.estimatedBpm,
    character: 'measured reference',
    summary: '',
    warnings: [],
    analyzedAt: new Date().toISOString(),
  };
}

/** Deterministic critique when the listening models are unavailable. */
export function dspCritiqueReport(audio: AudioAnalysis, profile: DspSoundProfile | null): string {
  const target = profile?.target ?? {
    meanDb: -14,
    maxDb: -3,
    silenceRatio: 0.08,
    estimatedBpm: audio.estimatedBpm ?? 120,
    peaks: audio.peaks,
  };
  const card = scoreVisualFit(targetAsAudio(target), audio);
  return [
    'Deterministic soundtrack critique (ffmpeg DSP fallback — no listening models used).',
    `Fit score: ${card.score}/100 — ${card.passed ? 'pass' : 'needs fixes'}. Tempo values are ESTIMATED.`,
    ...card.blockers.map((line) => `BLOCKER: ${line}`),
    ...card.warnings.map((line) => `NOTE: ${line}`),
    ...card.passedChecks.map((line) => `OK: ${line}`),
  ].join('\n');
}
