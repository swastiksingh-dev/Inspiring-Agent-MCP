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

export interface SoundComparison {
  reference: string;
  draft: string;
  verdict: string;
  differences: string[];
  draftHasAudio: boolean;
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
  const bad = differences.filter((line) => !/close to the reference|Keep it|No large difference/.test(line));
  return {
    reference: 'reference video',
    draft: draftRelativePath,
    verdict: bad.length
      ? `Fix ${bad.length} sound issue${bad.length === 1 ? '' : 's'} before rendering the final.`
      : 'The draft’s basic sound measurements match the reference.',
    differences,
    draftHasAudio: draft.hasAudio,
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
