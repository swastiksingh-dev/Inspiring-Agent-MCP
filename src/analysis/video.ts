import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { replaceFrames, updateItemRow } from '../db/repos.js';
import type { AnalysisJson, AudioAnalysis, CoreContext, ItemFrame } from '../types.js';
import { analysisDir, toAbsolute } from '../core/items.js';
import { exists, safeJoin } from '../core/paths.js';
import { FFMPEG_BIN, FFPROBE_BIN, runBinary } from './ffmpeg.js';
import { dominantColors, writeAnalysis } from './image.js';

const MAX_FRAMES = 12;
const TILE_WIDTH = 400;
const TILE_HEIGHT = 225;
const LABEL_HEIGHT = 24;

function parseFps(value: string | undefined): number | null {
  if (!value || value === '0/0') return null;
  const [numerator, denominator] = value.split('/').map(Number);
  if (!denominator) return numerator || null;
  return Math.round((numerator / denominator) * 100) / 100;
}

function formatTimestamp(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${rest}`;
}

/** Deterministic video analysis: metadata, scene cuts, key frames, contact sheet, colors. */
export async function analyzeVideo(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
  audio: AudioAnalysis | null = null,
): Promise<void> {
  const source = toAbsolute(ctx, relativeFilePath) as string;
  const outputDir = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath));
  const framesDir = path.join(outputDir, 'frames');
  await fs.mkdir(framesDir, { recursive: true });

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

  const scenes = await runBinary(
    FFMPEG_BIN,
    ['-i', source, '-filter:v', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-'],
    300_000,
  );
  const sceneTimestamps = [...scenes.stderr.matchAll(/pts_time:([0-9.]+)/g)]
    .map((match) => Number(match[1]))
    .filter((value) => Number.isFinite(value))
    .slice(0, MAX_FRAMES);

  const timestamps: Array<{ time: number; sceneCut: boolean }> = sceneTimestamps.map((time) => ({
    time,
    sceneCut: true,
  }));
  if (timestamps.length < MAX_FRAMES && durationSec > 0) {
    const needed = MAX_FRAMES - timestamps.length;
    for (let index = 0; index < needed; index += 1) {
      const time = (durationSec * (index + 0.5)) / needed;
      if (!sceneTimestamps.some((scene) => Math.abs(scene - time) < 0.2)) {
        timestamps.push({ time, sceneCut: false });
      }
    }
  }
  // Prefer moments where the sound changes too — those are usually the frames
  // an editor would actually use. Capped so the 12-frame budget is respected.
  if (audio?.hasAudio) {
    for (const time of audio.peaks.slice(0, 4)) {
      if (timestamps.length >= MAX_FRAMES) break;
      if (!timestamps.some((entry) => Math.abs(entry.time - time) < 0.25)) {
        timestamps.push({ time, sceneCut: false });
      }
    }
  }

  const extracted: Array<{ time: number; sceneCut: boolean; file: string }> = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const entry = timestamps[index];
    const frameName = `frame-${String(index + 1).padStart(3, '0')}.jpg`;
    const frameFile = path.join(framesDir, frameName);
    const args = (time: number) => [
      '-y',
      '-ss',
      time.toFixed(3),
      '-i',
      source,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      frameFile,
    ];
    await runBinary(FFMPEG_BIN, args(entry.time), 60_000);
    let fileExists = await exists(frameFile);
    if (!fileExists && entry.time > 0.25) {
      await runBinary(FFMPEG_BIN, args(entry.time - 0.25), 60_000);
      fileExists = await exists(frameFile);
    }
    if (fileExists) extracted.push({ time: entry.time, sceneCut: entry.sceneCut, file: frameFile });
  }

  if (extracted.length === 0) throw new Error('No frames could be extracted from the video.');
  const frameBuffers: Array<{
    buffer: Buffer;
    file: string;
    time: number;
    sceneCut: boolean;
  }> = [];
  for (const entry of extracted) {
    frameBuffers.push({
      buffer: await fs.readFile(entry.file),
      file: entry.file,
      time: entry.time,
      sceneCut: entry.sceneCut,
    });
  }

  if (frameBuffers.length === 0) throw new Error('No frames could be extracted from the video.');

  // Many videos open on a near-blank title card ("Audio", a logo, white
  // space). A poster built from that frame looks broken in a grid. Measure
  // each frame, drop blank ones from the key-frame strip, and use the most
  // visually detailed frame as the poster.
  const scored = await Promise.all(
    frameBuffers.map(async (entry) => {
      const stats = await sharp(entry.buffer)
        .resize(64, 64, { fit: 'fill' })
        .removeAlpha()
        .stats();
      const mean = stats.channels.reduce((sum, channel) => sum + channel.mean, 0) / 3;
      const deviation = stats.channels.reduce((sum, channel) => sum + channel.stdev, 0) / 3;
      const nearest = audio?.hasAudio
        ? audio.timeline.reduce(
            (best, point) =>
              Math.abs(point.time - entry.time) < Math.abs(best.time - entry.time) ? point : best,
            audio.timeline[0] ?? { time: 0, rmsDb: -60 },
          )
        : null;
      const energy = nearest ? Math.max(0, Math.min(1, (nearest.rmsDb + 60) / 60)) : 0;
      return { ...entry, mean, deviation, score: deviation * (1 + energy * 0.35) };
    }),
  );
  const useful = scored.filter((entry) => entry.deviation >= 20 && entry.mean < 248);
  const selected = useful.length > 0 ? useful : scored;
  const dropped = scored.filter((entry) => !selected.includes(entry));
  await Promise.all(
    dropped.map((entry) =>
      fs.unlink(path.join(framesDir, path.basename(entry.file))).catch(() => undefined),
    ),
  );

  const poster = selected.reduce((best, entry) =>
    entry.score > best.score ? entry : best,
  );
  await sharp(poster.buffer)
    .resize({ width: 640, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toFile(path.join(outputDir, 'thumb.jpg'));

  const frames: ItemFrame[] = selected.map((entry, index) => ({
    id: randomUUID(),
    itemId,
    frameIndex: index,
    timestampSec: entry.time,
    filePath: path.relative(ctx.config.homeDir, entry.file).split(path.sep).join('/'),
    isSceneCut: entry.sceneCut,
  }));

  const cols = Math.min(3, selected.length);
  const rows = Math.ceil(selected.length / cols);
  const sheetWidth = cols * TILE_WIDTH;
  const sheetHeight = rows * (TILE_HEIGHT + LABEL_HEIGHT);
  const grid = sharp({
    create: { width: sheetWidth, height: sheetHeight, channels: 3, background: '#0B0B0C' },
  });
  const composites: Array<{ input: Buffer; left: number; top: number }> = [];
  for (let index = 0; index < selected.length; index += 1) {
    const entry = selected[index];
    const left = (index % cols) * TILE_WIDTH;
    const top = Math.floor(index / cols) * (TILE_HEIGHT + LABEL_HEIGHT);
    composites.push({
      input: await sharp(entry.buffer)
        .resize(TILE_WIDTH, TILE_HEIGHT, { fit: 'cover' })
        .jpeg()
        .toBuffer(),
      left,
      top,
    });
    const label = `${formatTimestamp(entry.time)}${entry.sceneCut ? ' (cut)' : ''}`;
    const svg = `<svg width="${TILE_WIDTH}" height="${LABEL_HEIGHT}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#141414"/><text x="8" y="17" font-family="sans-serif" font-size="14" fill="#EDEDED">${label}</text></svg>`;
    composites.push({ input: Buffer.from(svg), left, top: top + TILE_HEIGHT });
  }
  await grid
    .composite(composites)
    .jpeg({ quality: 82 })
    .toFile(path.join(outputDir, 'contact-sheet.jpg'));

  const posterPixels = await sharp(poster.buffer)
    .resize(100, 100, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const colors = dominantColors(posterPixels);
  const analysis: AnalysisJson = {
    durationSec,
    width: width ?? undefined,
    height: height ?? undefined,
    fps: fps ?? undefined,
    sceneTimestamps,
    audioPeaks: audio?.hasAudio ? audio.peaks : undefined,
    audio: audio?.hasAudio ? audio : undefined,
    dominantColors: colors,
    analyzedAt: new Date().toISOString(),
    toolVersions: { ffmpeg: 'ffmpeg-static', sharp: sharp.versions.sharp },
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
}
