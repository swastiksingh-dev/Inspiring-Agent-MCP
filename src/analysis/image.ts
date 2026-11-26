import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { updateItemRow } from '../db/repos.js';
import type { AnalysisJson, CoreContext } from '../types.js';
import { analysisDir, toAbsolute } from '../core/items.js';
import { atomicWriteFile, safeJoin } from '../core/paths.js';

export async function writeAnalysis(
  ctx: CoreContext,
  relativeFilePath: string,
  analysis: AnalysisJson,
): Promise<void> {
  const file = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath), 'analysis.json');
  await atomicWriteFile(file, `${JSON.stringify(analysis, null, 2)}\n`);
}

/** Simple 5-cluster quantisation over sampled pixels — no extra dependency. */
export function dominantColors(pixels: Buffer, count = 5): string[] {
  const centers: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const offset = Math.floor((i / count) * (pixels.length / 3)) * 3;
    centers.push([pixels[offset] ?? 0, pixels[offset + 1] ?? 0, pixels[offset + 2] ?? 0]);
  }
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
      }
    });
  }
  const hex = centers
    .map(([r, g, b]) =>
      `#${[r, g, b].map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')}`.toUpperCase(),
    )
    .filter((color, index, all) => all.indexOf(color) === index);
  return hex.slice(0, count);
}

export async function analyzeImage(
  ctx: CoreContext,
  itemId: string,
  relativeFilePath: string,
  kind: 'image' | 'gif',
): Promise<void> {
  const source = toAbsolute(ctx, relativeFilePath) as string;
  const outputDir = safeJoin(ctx.config.homeDir, analysisDir(relativeFilePath));
  await fs.mkdir(path.join(outputDir, 'frames'), { recursive: true });
  const input = kind === 'gif' ? sharp(source, { pages: 1 }) : sharp(source);
  const metadata = await input.metadata();
  await input
    .clone()
    .resize({ width: 640, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toFile(path.join(outputDir, 'thumb.jpg'));
  const pixels = await sharp(source)
    .resize(100, 100, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const colors = dominantColors(pixels);
  const analysis: AnalysisJson = {
    width: metadata.width ?? null,
    height: metadata.height ?? null,
    sceneTimestamps: [],
    dominantColors: colors,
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
}
