import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getFolderById, getFolderByPath, listItems } from '../db/repos.js';
import {
  AppError,
  type AnalysisJson,
  type CoreContext,
  type Folder,
  type TasteLevel,
} from '../types.js';
import { atomicWriteFile, atomicWriteJson, readJsonFile, safeJoin } from './paths.js';

/** Exact template from STORAGE_AND_FILESYSTEM.md §3 (FR-LIB-04). */
export function tasteTemplate(folderName: string): string {
  return `# Taste: ${folderName}

## What I like here
-

## What I dislike
-

## Rules for the agent
-

## Keywords
`;
}

async function writeIfMissing(file: string, content: string): Promise<void> {
  try {
    await fs.access(file);
  } catch {
    await atomicWriteFile(file, content);
  }
}

export async function ensureTasteFile(dir: string, folderName: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await writeIfMissing(path.join(dir, 'taste.md'), tasteTemplate(folderName));
}

export async function ensureRootTaste(libraryDir: string): Promise<void> {
  await ensureTasteFile(libraryDir, libraryDir.split(path.sep).pop() ?? 'Library');
}

export async function readTasteFile(file: string): Promise<string> {
  return fs.readFile(file, 'utf8');
}

export async function writeTasteFile(file: string, content: string): Promise<void> {
  await atomicWriteFile(file, content);
}

/** Root → parents → this folder, each labelled (FR-LIB-05). */
export async function getInheritedTaste(ctx: CoreContext, folderId: string): Promise<TasteLevel[]> {
  const chain: Array<{ id: string | null; path: string; name: string }> = [];
  const current = getFolderById(ctx.db, folderId);
  if (!current) {
    chain.push({
      id: null,
      path: '',
      name: ctx.config.libraryDir.split(path.sep).pop() ?? 'Library',
    });
  } else {
    const ancestors: Array<{ id: string; path: string; name: string }> = [];
    let cursor: Folder | undefined = current;
    while (cursor) {
      ancestors.unshift({ id: cursor.id, path: cursor.path, name: cursor.name });
      cursor = cursor.parentId ? (getFolderById(ctx.db, cursor.parentId) ?? undefined) : undefined;
    }
    chain.push({
      id: null,
      path: '',
      name: ctx.config.libraryDir.split(path.sep).pop() ?? 'Library',
    });
    chain.push(...ancestors);
  }

  const levels: TasteLevel[] = [];
  for (let index = 0; index < chain.length; index += 1) {
    const node = chain[index];
    const level: TasteLevel['level'] =
      index === 0 ? 'root' : index === chain.length - 1 ? 'child' : 'parent';
    const file = node.path
      ? safeJoin(ctx.config.libraryDir, node.path, 'taste.md')
      : path.join(ctx.config.libraryDir, 'taste.md');
    await writeIfMissing(file, tasteTemplate(node.name));
    levels.push({ level, path: node.path, content: await readTasteFile(file) });
  }
  return levels;
}

export async function getInheritedTasteByPath(
  ctx: CoreContext,
  folderPath: string,
): Promise<TasteLevel[]> {
  const folder = getFolderByPath(ctx.db, folderPath);
  if (!folder) {
    throw new AppError(
      'NOT_FOUND',
      404,
      `Folder '${folderPath}' not found. Use list_folders or get_taste_profile to find a valid path.`,
    );
  }
  return getInheritedTaste(ctx, folder.id);
}

// ------------------------------------------------------- compiled taste DNA ---

/**
 * Measurement-derived summary of the library. Frozen shape from COORDINATION.md
 * §2. This is a CACHE in its own file — taste.md stays byte-for-byte the exact
 * template/hand-written prose required by FR-LIB-04.
 */
export interface VisualDna {
  medianCutLengthSec: number | null;
  estimatedBpmRange: { min: number; max: number } | null;
  palette: string[];
  aspectRatios: Array<{ ratio: string; count: number }>;
  rules: string[];
}

export const VISUAL_DNA_FILE = 'visual-dna.json';

export function visualDnaPath(homeDir: string): string {
  return path.join(homeDir, VISUAL_DNA_FILE);
}

function uniqueInOrder(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

/** Bullet lines under "## Rules for the agent" in one taste.md. */
export function extractTasteRules(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+Rules for the agent\s*$/i.test(line.trim()));
  if (start === -1) return [];
  const rules: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (/^##\s+/.test(line.trim())) break;
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const value = (bullet?.[1] ?? line.trim()).trim();
    if (value && value !== '-') rules.push(value);
  }
  return rules;
}

/** Inherited rules in root → parent → child order, deduplicated. */
export async function collectTasteRules(ctx: CoreContext, folderId?: string): Promise<string[]> {
  const chain = await getInheritedTaste(ctx, folderId ?? '');
  return uniqueInOrder(chain.flatMap((level) => extractTasteRules(level.content)));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 0 ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2 : sorted[middle];
  return value === null || value === undefined ? null : Math.round(value * 100) / 100;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Recompute the cache from analysis.json files and DB metadata (no AI calls). */
export async function rebuildVisualDna(ctx: CoreContext): Promise<VisualDna> {
  const items = listItems(ctx.db, {
    status: 'approved',
    limit: 100000,
    offset: 0,
  });
  const cutGaps: number[] = [];
  const bpms: number[] = [];
  const paletteCounts = new Map<string, number>();
  const ratioCounts = new Map<string, number>();

  for (const item of items) {
    if (!item.filePath || item.type === 'note' || item.type === 'link') continue;
    if (item.width && item.height && item.height > 0) {
      const divisor = gcd(item.width, item.height) || 1;
      const ratio = `${item.width / divisor}:${item.height / divisor}`;
      ratioCounts.set(ratio, (ratioCounts.get(ratio) ?? 0) + 1);
    }
    const analysis = await readJsonFile<AnalysisJson>(
      safeJoin(ctx.config.homeDir, `${item.filePath}.analysis`, 'analysis.json'),
    );
    if (!analysis) continue;
    const times = [...(analysis.sceneTimestamps ?? [])].sort((a, b) => a - b);
    for (let index = 1; index < times.length; index += 1) {
      const gap = (times[index] ?? 0) - (times[index - 1] ?? 0);
      if (gap > 0.2) cutGaps.push(gap);
    }
    const rawBpm = analysis.audio?.estimatedBpm;
    const fallback = analysis.estimatedBpm;
    if (typeof rawBpm === 'number' && Number.isFinite(rawBpm) && rawBpm > 0) bpms.push(rawBpm);
    else if (typeof fallback === 'number' && Number.isFinite(fallback) && fallback > 0) {
      bpms.push(fallback);
    }
    for (const color of analysis.dominantColors ?? []) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) continue;
      const key = color.toUpperCase();
      paletteCounts.set(key, (paletteCounts.get(key) ?? 0) + 1);
    }
  }

  const palette = [...paletteCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([color]) => color);
  const aspectRatios = [...ratioCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([ratio, count]) => ({ ratio, count }));
  const dna: VisualDna = {
    medianCutLengthSec: median(cutGaps),
    estimatedBpmRange:
      bpms.length > 0
        ? { min: Math.round(Math.min(...bpms)), max: Math.round(Math.max(...bpms)) }
        : null,
    palette,
    aspectRatios,
    rules: await collectTasteRules(ctx),
  };
  await atomicWriteJson(visualDnaPath(ctx.config.homeDir), dna);
  return dna;
}

/**
 * Compiled taste DNA for agents. Heavy measurements come from the cached
 * visual-dna.json (rebuilt on first call or after `rebuildVisualDna`); the
 * `rules` field is always refreshed from the inherited taste.md chain so a
 * folder's rules are never stale.
 */
export async function getVisualDna(ctx: CoreContext, folderId?: string): Promise<VisualDna> {
  const cached = await readJsonFile<Partial<VisualDna>>(visualDnaPath(ctx.config.homeDir));
  const valid =
    cached &&
    Array.isArray(cached.palette) &&
    Array.isArray(cached.aspectRatios) &&
    Array.isArray(cached.rules);
  const dna = valid ? (cached as VisualDna) : await rebuildVisualDna(ctx);
  return { ...dna, rules: await collectTasteRules(ctx, folderId) };
}

/** Compatibility alias used by MCP tools (Agent 6 probes this exact name). */
export async function readVisualDna(ctx: CoreContext): Promise<VisualDna> {
  return getVisualDna(ctx);
}
