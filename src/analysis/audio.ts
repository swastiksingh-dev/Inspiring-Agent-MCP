import sharp from 'sharp';
import type { AudioAnalysis, CoreContext } from '../types.js';
import { analysisDir, toAbsolute } from '../core/items.js';
import { atomicWriteFile, atomicWriteJson, readJsonFile, safeJoin } from '../core/paths.js';
import { FFMPEG_BIN, FFPROBE_BIN, runBinary } from './ffmpeg.js';

const TAG = '[audio]';

function num(value: string | undefined | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function downsample<T>(values: T[], max: number): T[] {
  if (values.length <= max) return values;
  const step = values.length / max;
  return Array.from({ length: max }, (_, index) => values[Math.floor(index * step)] as T);
}

function estimatePeaks(timeline: AudioAnalysis['timeline']): { peaks: number[]; bpm: number | null } {
  const peaks: number[] = [];
  for (let index = 1; index < timeline.length; index += 1) {
    const current = timeline[index];
    const previous = timeline[index - 1];
    if (!current || !previous) continue;
    if (current.rmsDb - previous.rmsDb < 2.5) continue;
    if (peaks.length && current.time - (peaks[peaks.length - 1] ?? 0) < 0.18) continue;
    peaks.push(current.time);
  }
  const trimmed = peaks.slice(0, 40);
  let bpm: number | null = null;
  if (trimmed.length >= 4) {
    const gaps = trimmed.slice(1).map((time, index) => time - (trimmed[index] ?? 0)).filter((gap) => gap >= 0.25 && gap <= 1.0);
    if (gaps.length >= 3) {
      const sorted = [...gaps].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      if (median > 0) bpm = Math.max(60, Math.min(200, Math.round(60 / median)));
    }
  }
  return { peaks: trimmed, bpm };
}

function svgSoundMap(audio: AudioAnalysis, width = 1200, height = 200): Buffer {
  const plotHeight = 140;
  const bars = audio.timeline
    .map((point) => {
      const x = (point.time / Math.max(audio.durationSec ?? 1, 1)) * width;
      const level = Math.max(-60, Math.min(0, point.rmsDb));
      const barHeight = Math.max(2, ((level + 60) / 60) * plotHeight);
      const color = point.rmsDb > -12 ? '#E8805F' : point.rmsDb > -30 ? '#8A8A8A' : '#262626';
      return `<rect x="${x.toFixed(1)}" y="${(plotHeight - barHeight + 20).toFixed(1)}" width="${Math.max(2, width / Math.max(audio.timeline.length, 1)).toFixed(1)}" height="${barHeight.toFixed(1)}" fill="${color}" />`;
    })
    .join('');
  const marks = audio.peaks
    .map((time) => {
      const x = (time / Math.max(audio.durationSec ?? 1, 1)) * width;
      return `<line x1="${x.toFixed(1)}" y1="18" x2="${x.toFixed(1)}" y2="164" stroke="#3E6FB0" stroke-opacity="0.5" />`;
    })
    .join('');
  const duration = Math.round(audio.durationSec ?? 0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#0B0B0C"/>
<text x="12" y="16" font-family="sans-serif" font-size="12" fill="#EDEDED" letter-spacing="2">SOUND MAP · ${audio.summary.slice(0, 90).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>
${marks}${bars}
<line x1="0" y1="164" x2="${width}" y2="164" stroke="#262626"/>
<text x="12" y="186" font-family="sans-serif" font-size="11" fill="#8A8A8A">0:00</text>
<text x="${width - 60}" y="186" font-family="sans-serif" font-size="11" fill="#8A8A8A">${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}</text>
</svg>`;
  return Buffer.from(svg);
}

export interface AnalyzeAudioOptions {
  /** Default true. Set false when measuring a draft we must not modify (FR: compareSound). */
  writeCache?: boolean;
}

/** Deterministic sound report. Never throws for missing/broken audio — returns a usable report. */
export async function analyzeAudio(
  ctx: CoreContext,
  _itemId: string,
  relativeFilePath: string,
  options: AnalyzeAudioOptions = {},
): Promise<AudioAnalysis> {
  const writeCache = options.writeCache !== false;
  const source = toAbsolute(ctx, relativeFilePath) as string;
  const analyzedAt = new Date().toISOString();
  const persist = async (report: AudioAnalysis): Promise<void> => {
    if (!writeCache) return;
    await atomicWriteJson(
      safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath), 'audio.json'),
      report,
    );
  };
  const empty: AudioAnalysis = {
    hasAudio: false,
    codec: null,
    channels: null,
    sampleRate: null,
    durationSec: null,
    meanDb: null,
    maxDb: null,
    silenceRatio: 0,
    silences: [],
    timeline: [],
    peaks: [],
    estimatedBpm: null,
    character: 'no audio',
    summary: 'This video has no audio track. All visual observations still apply.',
    warnings: ['No audio track was found.'],
    analyzedAt,
  };

  try {
    const probe = await runBinary(
      FFPROBE_BIN,
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name,channels,sample_rate', '-show_entries', 'format=duration', '-of', 'json', source],
      60_000,
    );
    const json = JSON.parse(probe.stdout) as {
      streams?: Array<{ codec_name?: string; channels?: number; sample_rate?: string }>;
      format?: { duration?: string };
    };
    const stream = json.streams?.[0];
    if (!stream) {
      await persist(empty);
      return empty;
    }
    const durationSec = num(json.format?.duration);
    const codec = stream.codec_name ?? null;
    const channels = stream.channels ?? null;
    const sampleRate = num(stream.sample_rate);

    const [volume, silence, rms] = await Promise.allSettled([
      runBinary(FFMPEG_BIN, ['-hide_banner', '-i', source, '-af', 'volumedetect', '-f', 'null', '-'], 180_000),
      runBinary(FFMPEG_BIN, ['-hide_banner', '-i', source, '-af', 'silencedetect=noise=-40dB:d=0.2', '-f', 'null', '-'], 180_000),
      runBinary(
        FFMPEG_BIN,
        [
          '-hide_banner', '-i', source,
          '-af', 'astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-',
          '-f', 'null', '-',
        ],
        180_000,
      ),
    ]);

    const volumeText = volume.status === 'fulfilled' ? volume.value.stderr : '';
    const meanDb = num(/mean_volume:\s*(-?[0-9.]+)\s*dB/.exec(volumeText)?.[1] ?? '');
    const maxDb = num(/max_volume:\s*(-?[0-9.]+)\s*dB/.exec(volumeText)?.[1] ?? '');

    const silenceText = silence.status === 'fulfilled' ? silence.value.stderr : '';
    const silences: Array<{ start: number; end: number }> = [];
    const starts = [...silenceText.matchAll(/silence_start:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    const ends = [...silenceText.matchAll(/silence_end:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    for (let index = 0; index < starts.length; index += 1) {
      const start = starts[index] ?? 0;
      const end = ends[index] ?? start;
      if (end > start) silences.push({ start, end });
    }

    const rmsText = rms.status === 'fulfilled' ? rms.value.stdout : '';
    const timeline: AudioAnalysis['timeline'] = [];
    let lastTime: number | null = null;
    for (const line of rmsText.split(/\r?\n/)) {
      const time = /pts_time:([0-9.]+)/.exec(line)?.[1];
      if (time) lastTime = Number(time);
      const level = /lavfi\.astats\.Overall\.RMS_level=(-?[0-9.eE+-]+)/.exec(line)?.[1];
      if (level && lastTime !== null) {
        const value = Number(level);
        if (Number.isFinite(value) && value > -90) timeline.push({ time: lastTime, rmsDb: value });
      }
    }
    const sampledTimeline = downsample(timeline, 160);
    const { peaks, bpm } = estimatePeaks(sampledTimeline);
    const silenceSeconds = silences.reduce((sum, gap) => sum + (gap.end - gap.start), 0);
    const silenceRatio = durationSec && durationSec > 0 ? Math.min(1, silenceSeconds / durationSec) : 0;

    const warnings: string[] = [];
    if (maxDb !== null && maxDb > -1) warnings.push('Peak level is close to clipping — the mix may sound harsh.');
    if (silenceRatio > 0.25) warnings.push('Long silences make the pacing feel slow.');
    if (volume.status === 'rejected' || rms.status === 'rejected') warnings.push('Some loudness measurements were unavailable; only the basic report is shown.');

    const character =
      silenceRatio > 0.2 && peaks.length > 4
        ? 'speech-like pacing with short bursts and clear pauses'
        : bpm && sampledTimeline.length > 8
          ? 'music-like pulse with a steady beat'
          : 'continuous or ambient sound without a strong pulse';
    const summary = [
      `${channels === 2 ? 'Stereo' : channels === 1 ? 'Mono' : 'Multi-channel'} audio${codec ? ` (${codec})` : ''}${sampleRate ? ` at ${sampleRate} Hz` : ''}${durationSec ? `, ${durationSec.toFixed(1)}s` : ''}.`,
      meanDb !== null ? `Average level ${meanDb.toFixed(1)} dB, peak ${maxDb === null ? 'unknown' : `${maxDb.toFixed(1)} dB`}.` : 'Loudness could not be measured.',
      silences.length ? `${silences.length} silent gap(s) totalling ${silenceSeconds.toFixed(1)}s (${(silenceRatio * 100).toFixed(0)}%).` : 'No long silences detected.',
      bpm ? `Estimated tempo about ${bpm} BPM.` : '',
      `Sounds like ${character}.`,
      ...warnings,
    ]
      .filter(Boolean)
      .join(' ');

    const result: AudioAnalysis = {
      hasAudio: true,
      codec,
      channels,
      sampleRate,
      durationSec,
      meanDb,
      maxDb,
      silenceRatio,
      silences,
      timeline: sampledTimeline,
      peaks,
      estimatedBpm: bpm,
      character,
      summary,
      warnings,
      analyzedAt,
    };
    if (writeCache) {
      const outDir = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath));
      await atomicWriteFile(
        safeJoin(outDir, 'sound-map.jpg'),
        await sharp(svgSoundMap(result)).jpeg({ quality: 82 }).toBuffer(),
      );
    }
    await persist(result);
    return result;
  } catch (error) {
    if (ctx.config.logLevel === 'debug') {
      console.error(TAG, error instanceof Error ? error.message : String(error));
    }
    const failed: AudioAnalysis = {
      ...empty,
      summary: 'Audio analysis could not be completed. The visual analysis is still available.',
      warnings: ['Audio analysis failed — retry this item to try again.'],
    };
    await persist(failed).catch(() => undefined);
    return failed;
  }
}

export function audioSummaryPath(relativeFilePath: string): string {
  return `${relativeFilePath}.analysis/audio.json`;
}

export function soundMapPath(relativeFilePath: string): string {
  return `${relativeFilePath}.analysis/sound-map.jpg`;
}

/** Read an existing cached audio.json without writing anything. */
export async function readAudioSummary(
  ctx: CoreContext,
  relativeFilePath: string,
): Promise<AudioAnalysis | null> {
  return readJsonFile<AudioAnalysis>(
    safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath), 'audio.json'),
  );
}

/**
 * Get a draft's sound report without ever overwriting its cached audio.json or sound-map.jpg.
 * Reuses the cache when present; otherwise measures in memory only.
 */
export async function loadAudioForComparison(
  ctx: CoreContext,
  relativeFilePath: string,
  label = 'sound-comparison',
): Promise<AudioAnalysis> {
  return (
    (await readAudioSummary(ctx, relativeFilePath)) ??
    analyzeAudio(ctx, label, relativeFilePath, { writeCache: false })
  );
}

