import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { replaceFrames, updateItemRow } from '../db/repos.js';
import type {
  AnalysisJson,
  AudioAnalysis,
  CoreContext,
  FrameReason,
  ItemFrame,
} from '../types.js';
import { toAbsolute } from '../core/items.js';
import { atomicWriteFile, exists } from '../core/paths.js';
import { FFMPEG_BIN, FFPROBE_BIN, runBinary } from './ffmpeg.js';
import {
  assignColorRoles,
  dominantColors,
  withCleanAnalysis,
  writeAnalysis,
} from './image.js';
import { buildContactSheet } from './contact-sheet.js';
import {
  alternateCandidate,
  buildFrameCandidates,
  computeMotionCurve,
  frameSignature,
  MAX_FRAMES,
  parseSceneSamples,
  signaturesNear,
} from './frames.js';

/** Optional hook so the queue can emit throttled `analysis.progress` events. */
export type AnalysisProgress = (stage: string, percent: number, detail?: string) => void;

interface PickedFrame {
  buffer: Buffer;
  time: number;
  reason: FrameReason;
  bucket: number;
  deviation: number;
  mean: number;
  score: number;
  signature: number[];
}

interface FrameMetrics {
  mean: number;
  deviation: number;
  score: number;
  signature: number[];
}

const REASON_RANK: Record<FrameReason, number> = { cut: 0, beat: 1, checkpoint: 2 };

function parseFps(value: string | undefined): number | null {
  if (!value || value === '0/0') return null;
  const [numerator, denominator] = value.split('/').map(Number);
  if (!denominator) return numerator || null;
  return Math.round((numerator / denominator) * 100) / 100;
}

/** Extract one frame; a half-step retry covers keyframes just past a cut. Returns the real time. */
async function extractFrame(
  source: string,
  target: string,
  time: number,
): Promise<number | null> {
  const args = (at: number) => [
    '-y',
    '-ss',
    at.toFixed(3),
    '-i',
    source,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    target,
  ];
  await runBinary(FFMPEG_BIN, args(time), 60_000);
  if (await exists(target)) return time;
  if (time > 0.25) {
    const fallback = time - 0.25;
    await runBinary(FFMPEG_BIN, args(fallback), 60_000);
    if (await exists(target)) return fallback;
  }
  return null;
}

async function scoreFrame(
  buffer: Buffer,
  time: number,
  audio: AudioAnalysis | null,
): Promise<FrameMetrics> {
  const stats = await sharp(buffer).resize(64, 64, { fit: 'fill' }).removeAlpha().stats();
  const mean = stats.channels.reduce((sum, channel) => sum + channel.mean, 0) / 3;
  const deviation = stats.channels.reduce((sum, channel) => sum + channel.stdev, 0) / 3;
  const nearest = audio?.hasAudio
    ? audio.timeline.reduce(
        (best, point) =>
          Math.abs(point.time - time) < Math.abs(best.time - time) ? point : best,
        audio.timeline[0] ?? { time: 0, rmsDb: -60 },
      )
    : null;
  const energy = nearest ? Math.max(0, Math.min(1, (nearest.rmsDb + 60) / 60)) : 0;
  return {
    mean,
    deviation,
    score: deviation * (1 + energy * 0.35),
    signature: await frameSignature(buffer),
  };
}

async function ffmpegVersion(): Promise<string | undefined> {
  try {
    const result = await runBinary(FFMPEG_BIN, ['-version'], 10_000);
    return /ffmpeg version ([^\s]+)/.exec(result.stdout)?.[1];
  } catch {
    return undefined;
  }
}

/**
 * Deterministic video analysis: metadata, a measured motion curve,
 * coverage-balanced key frames, sheet, colours and role tokens. Only this
 * analyser's artefacts are touched, and every failure cleans them up so a
 * retry starts from a known state (FR-ANALYSIS-04, NFR-REL-01).
 */
export async function analyzeVideo(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
  audio: AudioAnalysis | null = null,
  onProgress?: AnalysisProgress,
): Promise<void> {
  const source = toAbsolute(ctx, relativeFilePath) as string;
  await withCleanAnalysis(
    ctx,
    relativeFilePath,
    { files: ['thumb.jpg', 'contact-sheet.jpg', 'analysis.json'], dirs: ['frames'] },
    async (outputDir) => {
      const framesDir = path.join(outputDir, 'frames');
      await fs.mkdir(framesDir, { recursive: true });

      onProgress?.('metadata', 5);
      const probe = await runBinary(
        FFPROBE_BIN,
        ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', source],
        60_000,
      );
      const probeJson = JSON.parse(probe.stdout) as {
        streams?: Array<{
          codec_type?: string;
          width?: number;
          height?: number;
          avg_frame_rate?: string;
          duration?: string;
        }>;
        format?: { duration?: string };
      };
      const stream = probeJson.streams?.find((candidate) => candidate.codec_type === 'video');
      const durationSec = Number(probeJson.format?.duration ?? stream?.duration ?? 0) || 0;
      const width = stream?.width ?? null;
      const height = stream?.height ?? null;
      const fps = parseFps(stream?.avg_frame_rate);

      onProgress?.('scenes', 20);
      // One decode for both purposes: the lower select threshold exposes
      // scene scores for the motion curve; cuts at >= 0.3 keep the exact
      // FR-ANALYSIS-01 semantics of the old dedicated pass.
      const scenes = await runBinary(
        FFMPEG_BIN,
        ['-i', source, '-filter:v', "select='gt(scene,0.04)',showinfo", '-f', 'null', '-'],
        300_000,
      );
      const samples = parseSceneSamples(scenes.stderr);
      const sceneTimestamps = samples.length
        ? samples.filter((sample) => sample.score >= 0.3).map((sample) => sample.time)
        : [...scenes.stderr.matchAll(/pts_time:([0-9.]+)/g)]
            .map((match) => Number(match[1]))
            .filter((value) => Number.isFinite(value));
      const { motionCurve, motionPeaks } = computeMotionCurve(durationSec, samples, sceneTimestamps);

      const candidates = buildFrameCandidates(
        durationSec,
        sceneTimestamps,
        audio?.hasAudio ? audio.peaks : [],
      );
      const extracted: PickedFrame[] = [];
      for (let index = 0; index < candidates.length; index += 1) {
        const candidate: (typeof candidates)[number] | undefined = candidates[index];
        if (!candidate) continue;
        onProgress?.(
          'frames',
          30 + Math.round((index / Math.max(1, candidates.length)) * 45),
          `${index + 1}/${candidates.length}`,
        );
        const file = path.join(framesDir, `candidate-${String(index + 1).padStart(3, '0')}.jpg`);
        const actualTime = await extractFrame(source, file, candidate.time);
        if (actualTime === null) continue;
        const buffer = await fs.readFile(file);
        extracted.push({
          buffer,
          time: actualTime,
          reason: candidate.reason,
          bucket: candidate.bucket,
          ...(await scoreFrame(buffer, actualTime, audio)),
        });
      }

      const picked: PickedFrame[] = [];
      const signatures: number[][] = [];
      // Only compare nearby frames. A logo repeated at the start and the end is
      // useful evidence of the film's bookends, not a wasted slot.
      const dedupeWindow = durationSec > 0 ? Math.max(6, (durationSec / MAX_FRAMES) * 1.5) : 6;
      const tryPick = (frame: PickedFrame): boolean => {
        // Near-blank title cards make a broken-looking poster and waste a slot.
        if (frame.deviation < 18 || frame.mean >= 250) return false;
        if (
          signatures.some(
            (signature, index) =>
              Math.abs((picked[index]?.time ?? -Infinity) - frame.time) <= dedupeWindow &&
              signaturesNear(signature, frame.signature),
          )
        ) {
          return false;
        }
        picked.push(frame);
        signatures.push(frame.signature);
        return true;
      };

      // One frame per time bucket first — this is what guarantees full-film coverage.
      for (let bucket = 0; bucket < candidates.length; bucket += 1) {
        const options = extracted
          .filter((frame) => frame.bucket === bucket)
          .sort(
            (a, b) => REASON_RANK[a.reason] - REASON_RANK[b.reason] || b.score - a.score,
          );
        for (const frame of options) if (tryPick(frame)) break;
      }
      // Fill any unused slots with the strongest remaining frames anywhere in the film.
      for (const frame of [...extracted].sort((a, b) => b.score - a.score)) {
        if (picked.length >= MAX_FRAMES) break;
        if (picked.includes(frame)) continue;
        tryPick(frame);
      }
      // If duplicates or blanks emptied a bucket, try a second moment in that bucket.
      const emptyBuckets = candidates
        .map((candidate) => candidate.bucket)
        .filter((bucket) => !picked.some((frame) => frame.bucket === bucket));
      for (const bucket of emptyBuckets.slice(0, 6)) {
        if (picked.length >= MAX_FRAMES) break;
        const alternate = alternateCandidate(
          durationSec,
          bucket,
          picked.map((frame) => frame.time),
        );
        if (!alternate) continue;
        const file = path.join(framesDir, `alternate-${bucket}.jpg`);
        const actualTime = await extractFrame(source, file, alternate.time);
        if (actualTime === null) continue;
        const buffer = await fs.readFile(file);
        tryPick({
          buffer,
          time: actualTime,
          reason: alternate.reason,
          bucket,
          ...(await scoreFrame(buffer, actualTime, audio)),
        });
      }

      // Flat-colour or very dark clips have no "detailed" frame. Keep their best
      // distinct frames rather than failing the analysis (FR-ANALYSIS-04).
      if (picked.length === 0) {
        for (const frame of [...extracted].sort(
          (a, b) => REASON_RANK[a.reason] - REASON_RANK[b.reason] || b.score - a.score,
        )) {
          if (picked.length >= MAX_FRAMES) break;
          if (
            signatures.some(
              (signature, index) =>
                Math.abs((picked[index]?.time ?? -Infinity) - frame.time) <= dedupeWindow &&
                signaturesNear(signature, frame.signature),
            )
          ) {
            continue;
          }
          picked.push(frame);
          signatures.push(frame.signature);
        }
      }
      if (picked.length === 0) {
        const first: PickedFrame | undefined = extracted[0];
        if (first) picked.push(first);
      }
      if (picked.length === 0) throw new Error('No frames could be extracted from the video.');
      picked.sort((a, b) => a.time - b.time);

      // Rewrite the chosen frames as a contiguous set so a rescan can rebuild
      // timestamps simply by index.
      await Promise.all(
        (await fs.readdir(framesDir)).map((name) =>
          fs.rm(path.join(framesDir, name), { recursive: true, force: true }).catch(() => undefined),
        ),
      );
      const frames: ItemFrame[] = [];
      for (let index = 0; index < picked.length; index += 1) {
        const frame: PickedFrame | undefined = picked[index];
        if (!frame) continue;
        const name = `frame-${String(index + 1).padStart(3, '0')}.jpg`;
        const file = path.join(framesDir, name);
        await atomicWriteFile(file, frame.buffer);
        frames.push({
          id: randomUUID(),
          itemId,
          frameIndex: frames.length,
          timestampSec: frame.time,
          filePath: path.relative(ctx.config.homeDir, file).split(path.sep).join('/'),
          isSceneCut: frame.reason === 'cut',
        });
      }

      const poster = picked.reduce((best, frame) => (frame.score > best.score ? frame : best));
      await sharp(poster.buffer)
        .resize({ width: 640, withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(path.join(outputDir, 'thumb.jpg'));

      onProgress?.('sheet', 85);
      const sheet = await buildContactSheet(
        picked.map((frame, index) => ({
          buffer: frame.buffer,
          time: frame.time,
          reason: frame.reason,
          index: index + 1,
        })),
        { durationSec },
      );
      await atomicWriteFile(path.join(outputDir, 'contact-sheet.jpg'), sheet);

      onProgress?.('colors', 95);
      const posterPixels = await sharp(poster.buffer)
        .resize(100, 100, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer();
      const colors = dominantColors(posterPixels);
      const colorRoles = assignColorRoles(posterPixels);
      const analysis: AnalysisJson = {
        durationSec,
        width: width ?? undefined,
        height: height ?? undefined,
        fps: fps ?? undefined,
        sceneTimestamps,
        audioPeaks: audio?.hasAudio ? audio.peaks : undefined,
        audio: audio?.hasAudio ? audio : undefined,
        frameReasons: picked.map((frame) => ({ time: frame.time, reason: frame.reason })),
        dominantColors: colors,
        // Both names are written for compatibility with downstream consumers.
        colorRoles,
        colorTokens: colorRoles,
        motionCurve,
        motionPeaks,
        analyzedAt: new Date().toISOString(),
        toolVersions: { ffmpeg: await ffmpegVersion(), sharp: sharp.versions.sharp },
      };
      await writeAnalysis(ctx, relativeFilePath, analysis);
      replaceFrames(ctx.db, itemId, frames);
      updateItemRow(ctx.db, itemId, {
        width,
        height,
        durationSec,
        dominantColors: colors,
        analysisStatus: 'done',
        analysisError: null,
      });
    },
  );
}
