import sharp from 'sharp';
import type { FrameReason } from '../types.js';

export type { FrameReason } from '../types.js';

/** A moment worth considering for the key-frame strip. */
export interface FrameCandidate {
  time: number;
  reason: FrameReason;
  bucket: number;
}

export const MAX_FRAMES = 12;
const MIN_GAP_SEC = 0.35;

/** Short clips need a smaller gap or a cut can be swallowed by a nearby checkpoint. */
export function frameMinGap(durationSec: number, count = MAX_FRAMES): number {
  return Number.isFinite(durationSec) && durationSec > 0
    ? Math.min(MIN_GAP_SEC, durationSec / count / 3)
    : MIN_GAP_SEC;
}

function valid(times: number[], durationSec: number): number[] {
  return [...new Set(times.filter((time) => Number.isFinite(time) && time >= 0 && time <= durationSec))].sort(
    (a, b) => a - b,
  );
}

function closest(times: number[], target: number): number | undefined {
  return times.reduce<number | undefined>(
    (best, time) => (best === undefined || Math.abs(time - target) < Math.abs(best - target) ? time : best),
    undefined,
  );
}

/**
 * Spread the frame budget across the whole film. Each equal-length bucket
 * contributes one moment: a scene cut if it has one, otherwise a sound change,
 * otherwise the middle of the bucket. This prevents a burst of cuts in the
 * opening seconds from consuming every slot (FR-ANALYSIS-01).
 */
export function buildFrameCandidates(
  durationSec: number,
  sceneTimestamps: number[],
  audioPeaks: number[] = [],
  count = MAX_FRAMES,
): FrameCandidate[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return valid(sceneTimestamps, Number.isFinite(durationSec) ? durationSec : 0)
      .slice(0, count)
      .map((time, bucket) => ({ time, reason: 'cut' as const, bucket }));
  }
  const cuts = valid(sceneTimestamps, durationSec);
  const beats = valid(audioPeaks, durationSec);
  const candidates: FrameCandidate[] = [];
  const gap = frameMinGap(durationSec, count);
  const tooClose = (time: number): boolean =>
    candidates.some((candidate) => Math.abs(candidate.time - time) < gap);

  for (let bucket = 0; bucket < count; bucket += 1) {
    const start = (durationSec * bucket) / count;
    const end = (durationSec * (bucket + 1)) / count;
    const center = (start + end) / 2;
    const cut = closest(cuts.filter((time) => time >= start && time < end), center);
    if (cut !== undefined && !tooClose(cut)) {
      candidates.push({ time: cut, reason: 'cut', bucket });
      continue;
    }
    const beat = closest(beats.filter((time) => time >= start && time < end), center);
    if (beat !== undefined && !tooClose(beat)) {
      candidates.push({ time: beat, reason: 'beat', bucket });
      continue;
    }
    if (!tooClose(center)) {
      candidates.push({ time: center, reason: 'checkpoint', bucket });
      continue;
    }
    for (const fraction of [0.25, 0.75, 0.1, 0.9]) {
      const time = (durationSec * (bucket + fraction)) / count;
      if (!tooClose(time)) {
        candidates.push({ time, reason: 'checkpoint', bucket });
        break;
      }
    }
  }
  return candidates.sort((a, b) => a.time - b.time);
}

/** A second choice for a bucket whose first pick was blank or a near-duplicate. */
export function alternateCandidate(
  durationSec: number,
  bucket: number,
  existingTimes: number[],
  count = MAX_FRAMES,
): FrameCandidate | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const gap = frameMinGap(durationSec, count);
  for (const fraction of [0.2, 0.8, 0.35, 0.65]) {
    const time = (durationSec * (bucket + fraction)) / count;
    if (time > durationSec || existingTimes.some((value) => Math.abs(value - time) < gap)) continue;
    return { time, reason: 'checkpoint', bucket };
  }
  return null;
}

/** Small brightness-normalised fingerprint used to drop near-identical frames. */
export async function frameSignature(buffer: Buffer): Promise<number[]> {
  const { data } = await sharp(buffer)
    .resize(16, 9, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // One shared mean keeps solid-colour shots distinct by hue; a per-channel
  // mean would flatten every flat frame to the same fingerprint.
  let total = 0;
  for (const value of data) total += value;
  const mean = total / data.length;
  return Array.from(data, (value) => value - mean);
}

/** True when two frames are visually the same shot. */
export function signaturesNear(a: number[], b: number[], threshold = 6): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference += Math.abs((a[index] ?? 0) - (b[index] ?? 0));
  }
  return difference / a.length < threshold;
}

// -------------------------------------------------- deterministic motion data ---

/** One ffmpeg `scene` score. No AI model is involved. */
export interface SceneSample {
  time: number;
  score: number;
}

/** Frozen AnalysisJson v3 shape (see docs/COORDINATION.md §2). */
export interface MotionSegment {
  fromSec: number;
  toSec: number;
  level: 'low' | 'medium' | 'high';
}

export interface MotionCurveResult {
  motionCurve: MotionSegment[];
  motionPeaks: number[];
}

const SCENE_NUMBER = '([0-9]*\\.?[0-9]+(?:[eE][+-]?[0-9]+)?)';

/** Parse `pts_time` + `lavfi.scene_score` from ffmpeg showinfo output. */
export function parseSceneSamples(stderr: string): SceneSample[] {
  const timePattern = new RegExp(`pts_time:${SCENE_NUMBER}`);
  const scorePattern = new RegExp(`(?:lavfi\\.)?scene_score[:=]${SCENE_NUMBER}`);
  const samples: SceneSample[] = [];
  for (const line of stderr.split(/\r?\n/)) {
    const time = Number(timePattern.exec(line)?.[1]);
    const score = Number(scorePattern.exec(line)?.[1]);
    if (!Number.isFinite(time) || !Number.isFinite(score)) continue;
    samples.push({ time, score });
  }
  return samples.sort((a, b) => a.time - b.time);
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Divide the film into equal windows and label each with a measured activity
 * level. Peaks are the strongest sampled moments, thinned so one burst cannot
 * fill the list. All values come from ffmpeg scene scores (or, as a labelled
 * fallback, the detected cuts) — never from a model.
 */
export function computeMotionCurve(
  durationSec: number,
  samples: SceneSample[] = [],
  fallbackTimes: number[] = [],
): MotionCurveResult {
  const duration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (!duration) return { motionCurve: [], motionPeaks: [] };

  const segments = Math.max(2, Math.min(12, Math.round(duration / 5)));
  const motionCurve: MotionSegment[] = [];
  for (let index = 0; index < segments; index += 1) {
    const fromSec = (duration * index) / segments;
    const toSec = (duration * (index + 1)) / segments;
    const within = samples.filter((sample) => sample.time >= fromSec && sample.time < toSec);
    const peak = within.reduce((best, sample) => Math.max(best, sample.score), 0);
    const mean = within.length
      ? within.reduce((sum, sample) => sum + sample.score, 0) / within.length
      : 0;
    const changes = within.filter((sample) => sample.score >= 0.15).length;
    const hasFallbackCut = fallbackTimes.some((time) => time >= fromSec && time < toSec);
    const level: MotionSegment['level'] =
      peak >= 0.35 || mean >= 0.2 || changes >= 3
        ? 'high'
        : peak >= 0.12 || mean >= 0.06 || changes >= 1 || hasFallbackCut
          ? 'medium'
          : 'low';
    motionCurve.push({ fromSec: round2(fromSec), toSec: round2(toSec), level });
  }

  const ranked = [...samples].filter((sample) => sample.score >= 0.3).sort((a, b) => b.score - a.score);
  const peaks: number[] = [];
  for (const sample of ranked) {
    if (peaks.every((time) => Math.abs(time - sample.time) >= 0.75)) peaks.push(round2(sample.time));
    if (peaks.length >= 12) break;
  }
  if (!peaks.length) {
    for (const time of [...fallbackTimes].sort((a, b) => a - b)) {
      if (peaks.every((existing) => Math.abs(existing - time) >= 0.75)) peaks.push(round2(time));
      if (peaks.length >= 12) break;
    }
  }
  return { motionCurve, motionPeaks: peaks.sort((a, b) => a - b) };
}
