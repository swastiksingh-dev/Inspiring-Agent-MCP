import type { AudioAnalysis, CoreContext } from '../types.js';
import { safeJoin } from '../core/paths.js';
import { analyzeAudio } from './audio.js';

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
): Promise<SoundComparison> {
  // Containment is enforced before this call by the caller (safeJoin).
  const draft = await analyzeAudio(ctx, 'sound-comparison', draftRelativePath);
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

/** Resolve and validate a draft path supplied by an agent. */
export function resolveDraftPath(ctx: CoreContext, raw: string): string {
  const relative = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  const absolute = safeJoin(ctx.config.homeDir, relative);
  if (!absolute.startsWith(ctx.config.homeDir)) {
    throw new Error('Path must be inside the Inspiring Agent library.');
  }
  return relative;
}
