import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { updateItemRow } from '../db/repos.js';
import type { AnalysisJson, CoreContext } from '../types.js';
import { analysisDir, toAbsolute } from '../core/items.js';
import { atomicWriteFile, safeJoin } from '../core/paths.js';

/** Roles inferred from sampled poster pixels. Always backed by real colours. */
export interface ColorRoles {
  background: string;
  surface: string;
  primaryText: string;
  accent: string;
  contrastRatio: number;
  /** Present when a role is ambiguous — never presented as a verified fact. */
  notes?: string[];
}

interface ColorCluster {
  hex: string;
  r: number;
  g: number;
  b: number;
  lum: number;
  saturation: number;
  weight: number;
}

export interface AnalysisArtifacts {
  files?: string[];
  dirs?: string[];
}

export async function writeAnalysis(
  ctx: CoreContext,
  relativeFilePath: string,
  analysis: AnalysisJson,
): Promise<void> {
  const file = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath), 'analysis.json');
  await atomicWriteFile(file, `${JSON.stringify(analysis, null, 2)}\n`);
}

/** Reject a stuck local operation instead of leaving the single worker hung. */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms.`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Clear only the artefacts this analyser owns, before work and again on any
 * failure. This keeps retries idempotent and prevents partial `.analysis/`
 * folders, while preserving `audio.json` / `sound-map.jpg` written by the
 * audio pass into the same folder (Agent 3 owns those files).
 */
export async function withCleanAnalysis<T>(
  ctx: CoreContext,
  relativeFilePath: string,
  artifacts: AnalysisArtifacts,
  work: (outputDir: string) => Promise<T>,
): Promise<T> {
  const outputDir = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath));
  const clean = async (): Promise<void> => {
    await Promise.all([
      ...(artifacts.files ?? []).map((name) =>
        fs.rm(path.join(outputDir, name), { force: true }).catch(() => undefined),
      ),
      ...(artifacts.dirs ?? []).map((name) =>
        fs.rm(path.join(outputDir, name), { recursive: true, force: true }).catch(() => undefined),
      ),
    ]);
  };
  await fs.mkdir(outputDir, { recursive: true });
  await clean();
  try {
    return await work(outputDir);
  } catch (error) {
    await clean();
    // Drop an empty folder entirely; keep it when the audio pass has cached
    // audio.json / sound-map.jpg there (Agent 3 owns those artefacts).
    if ((await fs.readdir(outputDir).catch(() => [] as string[])).length === 0) {
      await fs.rmdir(outputDir).catch(() => undefined);
    }
    throw error;
  }
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

function channelLuminance(value: number): number {
  const component = value / 255;
  return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance for a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16) || 0;
  const g = parseInt(value.slice(2, 4), 16) || 0;
  const b = parseInt(value.slice(4, 6), 16) || 0;
  return (
    0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b)
  );
}

/** Genuine WCAG contrast ratio, rounded to two decimals (1.00–21.00). */
export function wcagContrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/** Simple k-cluster quantisation over sampled pixels — no extra dependency. */
function dominantClusters(pixels: Buffer, count = 5): ColorCluster[] {
  const centers: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const offset = Math.floor((i / count) * (pixels.length / 3)) * 3;
    centers.push([pixels[offset] ?? 0, pixels[offset + 1] ?? 0, pixels[offset + 2] ?? 0]);
  }
  const weights = centers.map(() => 0);
  for (let iteration = 0; iteration < 6; iteration += 1) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pixels.length; i += 3) {
      const r = pixels[i] ?? 0;
      const g = pixels[i + 1] ?? 0;
      const b = pixels[i + 2] ?? 0;
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      centers.forEach((center, index) => {
        const distance = (r - center[0]) ** 2 + (g - center[1]) ** 2 + (b - center[2]) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      const bucket = sums[best];
      if (bucket) {
        bucket[0] += r;
        bucket[1] += g;
        bucket[2] += b;
        bucket[3] += 1;
      }
    }
    centers.forEach((center, index) => {
      const bucket = sums[index];
      if (bucket && bucket[3] > 0) {
        center[0] = Math.round(bucket[0] / bucket[3]);
        center[1] = Math.round(bucket[1] / bucket[3]);
        center[2] = Math.round(bucket[2] / bucket[3]);
        weights[index] = bucket[3];
      }
    });
  }
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  return centers
    .map(([r, g, b], index) => {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return {
        hex: toHex(r, g, b),
        r,
        g,
        b,
        lum: relativeLuminance(toHex(r, g, b)),
        saturation: max === 0 ? 0 : (max - min) / max,
        weight: (weights[index] ?? 0) / total,
      };
    })
    .filter((cluster, index, all) => all.findIndex((entry) => entry.hex === cluster.hex) === index);
}

/** Backwards-compatible dominant palette (same order as before). */
export function dominantColors(pixels: Buffer, count = 5): string[] {
  return dominantClusters(pixels, count)
    .map((cluster) => cluster.hex)
    .slice(0, count);
}

/**
 * Assign real sampled colours to palette roles and compute their WCAG ratio.
 * Roles that cannot be distinguished are reported in `notes` instead of being
 * filled with invented values.
 */
export function assignColorRoles(pixels: Buffer, count = 5): ColorRoles {
  const clusters = dominantClusters(pixels, count);
  if (!clusters.length) {
    return {
      background: '#0B0B0C',
      surface: '#141414',
      primaryText: '#EDEDED',
      accent: '#E8805F',
      contrastRatio: 1,
      notes: ['No pixels were sampled; role colours are library defaults, not measurements.'],
    };
  }
  const byProminence = [...clusters].sort((a, b) => b.weight - a.weight || a.lum - b.lum);
  const background = [...clusters].sort((a, b) => a.lum - b.lum || b.weight - a.weight)[0] ?? byProminence[0];
  const primaryText =
    [...clusters].sort((a, b) => b.lum - a.lum || b.weight - a.weight)[0] ?? background;
  const surface = byProminence.find((cluster) => cluster.hex !== background.hex) ?? background;
  const accent =
    [...clusters].sort((a, b) => b.saturation - a.saturation || b.weight - a.weight)[0] ?? background;

  const notes: string[] = [];
  if (clusters.length < 3) {
    notes.push(`Only ${clusters.length} distinct colour(s) sampled; surface/accent roles are best-effort.`);
  }
  if (accent.saturation < 0.12) {
    notes.push('No strongly saturated colour was found; accent is the most saturated sampled colour.');
  }
  if (primaryText.hex === background.hex) {
    notes.push('Only one dominant colour was found; the contrast ratio is not a meaningful text/background pair.');
  }
  return {
    background: background.hex,
    surface: surface.hex,
    primaryText: primaryText.hex,
    accent: accent.hex,
    contrastRatio: wcagContrastRatio(primaryText.hex, background.hex),
    ...(notes.length ? { notes } : {}),
  };
}

/** Analyse images and GIFs. Animated GIFs use the first frame only. */
export async function analyzeImage(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
  kind: 'image' | 'gif',
): Promise<void> {
  await withCleanAnalysis(
    ctx,
    relativeFilePath,
    { files: ['thumb.jpg', 'analysis.json'], dirs: ['frames'] },
    async (outputDir) => {
      const source = toAbsolute(ctx, relativeFilePath) as string;
      // `pages: 1` keeps a long animation from being decoded into memory.
      const options = {
        limitInputPixels: 64_000_000,
        ...(kind === 'gif' ? { pages: 1, animated: false } : {}),
      };
      const input = sharp(source, options);
      const metadata = await withTimeout(input.metadata(), 60_000, 'Image metadata read');
      await withTimeout(
        input
          .clone()
          .resize({ width: 640, withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toFile(path.join(outputDir, 'thumb.jpg')),
        60_000,
        'Thumbnail creation',
      );
      const pixels = await withTimeout(
        sharp(source, options)
          .resize(100, 100, { fit: 'fill' })
          .removeAlpha()
          .raw()
          .toBuffer(),
        60_000,
        'Colour sampling',
      );
      const colors = dominantColors(pixels);
      const colorRoles = assignColorRoles(pixels);
      const analysis: AnalysisJson = {
        width: metadata.width ?? null,
        height: metadata.height ?? null,
        sceneTimestamps: [],
        dominantColors: colors,
        // Both names are written for compatibility with downstream consumers.
        colorRoles,
        colorTokens: colorRoles,
        ...(kind === 'gif' ? { animated: true, gifFrameCount: metadata.pages ?? 1 } : {}),
        analyzedAt: new Date().toISOString(),
        toolVersions: { sharp: sharp.versions.sharp },
      };
      await writeAnalysis(ctx, relativeFilePath, analysis);
      updateItemRow(ctx.db, itemId, {
        width: metadata.width ?? null,
        height: metadata.height ?? null,
        dominantColors: colors,
        analysisStatus: 'done',
        analysisError: null,
      });
    },
  );
}
