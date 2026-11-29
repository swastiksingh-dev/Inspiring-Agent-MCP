import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import sharp from 'sharp';
import {
  allFolders,
  countItems,
  getFolderByPath,
  getItemById,
  listFrames,
  listItems,
  updateItemRow,
} from '../db/repos.js';
import {
  createFolder,
  folderNotFoundError,
  getFolderDetail,
  getFolderTree,
} from '../core/folders.js';
import { saveAgentItem } from '../core/inbox.js';
import {
  getItemDetail,
  itemNotFound,
  listItemSummaries,
  readAnalysis,
  searchItemSummaries,
  toAbsolute,
  updateItem,
} from '../core/items.js';
import { getBoardDetail, getBoards } from '../core/moodboards.js';
import { logFetch, logPurpose } from '../core/usage.js';
import { readTasteFile } from '../core/taste.js';
import { AppError, type AudioAnalysis, type CoreContext } from '../types.js';
import { audioSummaryPath, soundMapPath } from '../analysis/audio.js';
import {
  buildContactSheet,
  formatTimestamp,
  selectWindowFrames,
} from '../analysis/contact-sheet.js';
import { readJsonFile, safeJoin } from '../core/paths.js';
import {
  assessEditFit,
  compareSound,
  feelInfo,
  readCutGrid,
  resolveDraftPath,
  reusePlan,
  type CutGridPoint,
  type EditFitAssessment,
  type FitScorecard,
  type SoundComparison,
} from '../analysis/sound-report.js';
import { listSkills, skillText } from '../skills/index.js';
import { EDIT_PLAN } from '../skills/plan.js';
import { searchAssets, type AssetKind } from '../assets/openverse.js';
import {
  buildSoundProfile,
  critiqueSound,
  earshotStatus,
  getListeningCapability,
  installAuthorization,
  makeKit,
  makeSound,
  measureSound,
  soundInstallInstructions,
  soundTimeline,
} from '../sound/earshot.js';
import { getMotion, MOTION_EVENTS } from '../sound/motion.js';
import { readVisualDna, type VisualDna } from '../core/taste.js';

export interface ToolDeps {
  ctx: CoreContext;
  agentName: string;
}

const limit = z.number().int().min(1).max(100).default(20);
const offset = z.number().int().min(0).default(0);
const itemType = z.enum(['video', 'image', 'gif', 'pdf', 'note', 'link']);
const status = z.enum(['approved', 'inbox']);

function ok(output: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(output, null, 2) }] };
}

function fail(error: unknown) {
  const message =
    error instanceof AppError || error instanceof Error
      ? error.message
      : 'Something went wrong. Try again.';
  return { content: [{ type: 'text' as const, text: message }], isError: true as const };
}

/** Informational notes must never become blockers (frozen contract). */
const INFORMATIONAL_NOTE = /no large difference|close to the reference|keep it|already matches/i;

/** Fallback only: Agent 3's assessEditFit is the authoritative scorecard. */
function scorecardFromComparison(comparison: SoundComparison): FitScorecard {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const passedChecks: string[] = [];
  if (!comparison.draftHasAudio) {
    blockers.push('The draft has no audio track. Add licensed music before rendering.');
  }
  for (const line of comparison.differences) {
    if (/no audio track/i.test(line)) continue;
    if (INFORMATIONAL_NOTE.test(line)) {
      passedChecks.push(line);
    } else if (
      /does not feel like|far from|clipping|almost continuously loud|fewer sound changes|goes quiet before the end/i.test(
        line,
      )
    ) {
      blockers.push(line);
    } else {
      warnings.push(line);
    }
  }
  return {
    score: Math.max(0, 100 - blockers.length * 25 - warnings.length * 5),
    passed: blockers.length === 0,
    blockers,
    warnings,
    passedChecks,
  };
}

/** Compact visual context for image calls; no extra analysis is ever run. */
function describeVisualContext(
  visualDna: VisualDna | null,
  analysis: Record<string, unknown> | null,
  cutGrid: CutGridPoint[] | null,
): string | null {
  const parts: string[] = [];
  if (analysis && Array.isArray(analysis.motionCurve) && analysis.motionCurve.length) {
    parts.push(`motionCurve: ${analysis.motionCurve.length} measured stretches`);
  }
  const roles = analysis?.colorRoles ?? analysis?.colorTokens;
  if (roles && typeof roles === 'object') {
    parts.push(`colorRoles: ${JSON.stringify(roles)}`);
  }
  if (cutGrid?.length) {
    parts.push(`cutGrid: ${cutGrid.length} measured cut points (BPM estimated)`);
  }
  if (visualDna?.palette?.length) {
    parts.push(`palette: ${JSON.stringify(visualDna.palette)}`);
  }
  return parts.length ? `Visual context — ${parts.join('; ')}.` : null;
}

function withAbsoluteSummary(
  ctx: CoreContext,
  item: ReturnType<typeof listItemSummaries>['items'][number],
) {
  return { ...item, thumbnailPath: toAbsolute(ctx, item.thumbnailPath) };
}

function folderFor(ctx: CoreContext, folderPath: string) {
  const normalized = folderPath.replace(/^\/+|\/+$/g, '');
  if (!normalized) return null;
  const folder = getFolderByPath(ctx.db, normalized);
  if (!folder) throw folderNotFoundError(ctx, normalized);
  return folder;
}

export function registerTools(server: McpServer, deps: ToolDeps): void {
  const { ctx, agentName } = deps;

  server.registerTool(
    'get_taste_profile',
    {
      title: 'Get taste profile',
      description:
        "Call this FIRST, before any other tool. Use it to understand the user's taste and library structure before searching or creating anything: returns the global taste profile (root taste.md), the full folder tree with item counts, and the visual DNA cache (palette roles and edit rules).",
      inputSchema: {},
    },
    async () => {
      try {
        const taste = await readTasteFile(path.join(ctx.config.libraryDir, 'taste.md'));
        const visualDna = await readVisualDna(ctx);
        const folders = allFolders(ctx.db).map((folder) => ({
          path: folder.path,
          name: folder.name,
          itemCount: countItems(ctx.db, { folderId: folder.id }),
          childCount: allFolders(ctx.db).filter((child) => child.parentId === folder.id).length,
        }));
        return ok({
          taste,
          folders,
          visualDna,
          palette: visualDna?.palette ?? null,
          totals: { folders: folders.length, items: countItems(ctx.db, {}) },
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'list_folders',
    {
      title: 'List folders',
      description:
        'Use this to browse the library structure before calling get_folder or list_items. Lists folders from an optional parent path down to the requested depth.',
      inputSchema: {
        parentPath: z.string().default(''),
        depth: z.number().int().min(1).max(10).default(1),
      },
    },
    async ({ parentPath, depth }) => {
      try {
        const parent = folderFor(ctx, parentPath);
        return ok({ folders: getFolderTree(ctx, parent?.id ?? null, depth) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_folder',
    {
      title: 'Get folder',
      description:
        "Use this after get_taste_profile when the task matches a category: returns one folder's inherited taste.md chain (root → parent → child, each labelled), item summaries and subfolders.",
      inputSchema: { path: z.string() },
    },
    async ({ path: folderPath }) => {
      try {
        const detail = await getFolderDetail(ctx, folderPath);
        return ok({ ...detail, items: detail.items.map((item) => withAbsoluteSummary(ctx, item)) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'list_items',
    {
      title: 'List items',
      description:
        'Use it to see what references exist in a category. Lists one folder with optional type/tag/rating filters, paginated with total and hasMore. Defaults to approved items only.',
      inputSchema: {
        folderPath: z.string().default(''),
        type: itemType.optional(),
        tag: z.string().optional(),
        minRating: z.number().int().min(1).max(5).optional(),
        status: status.default('approved'),
        limit,
        offset,
      },
    },
    async ({ folderPath, type, tag, minRating, status: itemStatus, limit: n, offset: start }) => {
      try {
        const folder = folderFor(ctx, folderPath);
        const result = listItemSummaries(ctx, {
          folderId: folder?.id ?? null,
          type,
          tag,
          minRating,
          status: itemStatus,
          limit: n,
          offset: start,
        });
        return ok({
          items: result.items.map((item) => withAbsoluteSummary(ctx, item)),
          total: result.total,
          hasMore: start + result.items.length < result.total,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'search_items',
    {
      title: 'Search items',
      description:
        'Use it when you know what you are looking for but not where it lives. Full-text search across titles, descriptions, why-I-like notes, tags and folder names; paginated with total and hasMore.',
      inputSchema: {
        query: z.string().min(1),
        type: itemType.optional(),
        tag: z.string().optional(),
        folderPath: z.string().optional(),
        minRating: z.number().int().min(1).max(5).optional(),
        limit,
        offset,
      },
    },
    async ({ query, type, tag, folderPath, minRating, limit: n, offset: start }) => {
      try {
        const folder = folderPath ? folderFor(ctx, folderPath) : null;
        const result = searchItemSummaries(ctx, query, {
          folderId: folder?.id ?? undefined,
          type,
          tag,
          minRating,
          status: 'approved',
          limit: n,
          offset: start,
        });
        return ok({
          items: result.items.map((item) => withAbsoluteSummary(ctx, item)),
          total: result.total,
          hasMore: start + result.items.length < result.total,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_item',
    {
      title: 'Get item',
      description:
        'Use it before using a reference in creative work: returns metadata, notes, absolute file path, key frames, contact sheet, sound map, the measured motionCurve/cutGrid and visualDna palette, plus usage stats. Calling this logs usage.',
      inputSchema: { itemId: z.string().min(1) },
    },
    async ({ itemId }) => {
      try {
        const item = getItemById(ctx.db, itemId);
        if (!item) throw itemNotFound(itemId);
        const analysis = await readAnalysis(ctx, item);
        const detail = await getItemDetail(ctx, itemId);
        const visualDna = await readVisualDna(ctx);
        const cutGrid = await readCutGrid(ctx, analysis ?? item.filePath);
        logFetch(ctx, itemId, agentName);
        return ok({
          ...detail,
          motionCurve: analysis?.motionCurve ?? [],
          motionPeaks: analysis?.motionPeaks ?? [],
          colorRoles: analysis?.colorRoles ?? analysis?.colorTokens ?? null,
          cutGrid,
          visualDna,
          palette: visualDna.palette,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_item_image',
    {
      title: 'Get item image',
      description:
        'Use this to SEE a reference (vision-capable models only): returns a thumbnail, contact sheet, key frame or sound map, plus cached visualDna/motionCurve/cutGrid notes. kind=soundMap shows the waveform; frameIndex or atSec picks a frame; startSec/endSec builds a sheet from a time window. Non-vision models: use get_item text and get_item_audio instead.',
      inputSchema: {
        itemId: z.string().min(1),
        kind: z.enum(['thumbnail', 'contactSheet', 'frame', 'soundMap']).default('thumbnail'),
        frameIndex: z.number().int().min(0).optional(),
        atSec: z.number().min(0).optional(),
        startSec: z.number().min(0).optional(),
        endSec: z.number().min(0).optional(),
        limit: z.number().int().min(1).max(12).default(12),
      },
    },
    async ({ itemId, kind, frameIndex, atSec, startSec, endSec, limit: windowLimit }) => {
      try {
        const item = getItemById(ctx.db, itemId);
        if (!item) throw itemNotFound(itemId);
        const frames = listFrames(ctx.db, itemId);
        const analysis = await readAnalysis(ctx, item);
        const duration = analysis?.durationSec ?? item.durationSec ?? null;
        const notes: string[] = [];
        let image: Buffer | null = null;

        if (kind === 'frame') {
          let frame = frameIndex === undefined ? undefined : frames.find((entry) => entry.frameIndex === frameIndex);
          if (atSec !== undefined) {
            frame = frames.reduce<typeof frames[number] | undefined>(
              (best, entry) =>
                !best || Math.abs(entry.timestampSec - atSec) < Math.abs(best.timestampSec - atSec)
                  ? entry
                  : best,
              undefined,
            );
          }
          if (!frame) {
            const total = frames.length;
            const range = total
              ? ` Frames cover ${formatTimestamp(Math.min(...frames.map((entry) => entry.timestampSec)))}–${formatTimestamp(
                  Math.max(...frames.map((entry) => entry.timestampSec)),
                )}.`
              : '';
            throw new AppError(
              'NOT_FOUND',
              404,
              `No such frame. This item has ${total} frames (0–${Math.max(0, total - 1)}).${range}`,
            );
          }
          const file = toAbsolute(ctx, frame.filePath);
          if (!file || !(await fs.stat(file).catch(() => null))) {
            throw new AppError('NOT_FOUND', 404, 'Frame file is missing. Retry analysis to rebuild it.');
          }
          image = await fs.readFile(file);
          notes.push(
            `Frame #${frame.frameIndex + 1} at ${formatTimestamp(frame.timestampSec)} (${analysis?.frameReasons?.[frame.frameIndex]?.reason ?? 'checkpoint'}).`,
          );
        } else if (kind === 'soundMap') {
          const relative = item.filePath ? soundMapPath(item.filePath) : null;
          const file = relative ? toAbsolute(ctx, relative) : null;
          if (!file || !(await fs.stat(file).catch(() => null))) {
            throw new AppError('NOT_FOUND', 404, 'No sound map for this item. Retry analysis to rebuild it.');
          }
          image = await fs.readFile(file);
        } else if (kind === 'contactSheet' && (startSec !== undefined || endSec !== undefined)) {
          const requestedFrom = startSec ?? 0;
          const requestedTo = endSec ?? duration ?? Number.MAX_SAFE_INTEGER;
          if (!Number.isFinite(requestedTo) || requestedTo <= requestedFrom) {
            throw new AppError(
              'VALIDATION_ERROR',
              400,
              `endSec (${formatTimestamp(requestedTo)}) must be greater than startSec (${formatTimestamp(requestedFrom)}). Try a window inside the film, for example startSec:0, endSec:30.`,
            );
          }
          // Agent 2's shared helper clamps bounds and falls back to nearest
          // cached frames, with an explicit note baked into the sheet header.
          const candidates = await Promise.all(
            frames.map(async (entry, index) => ({
              buffer: await fs.readFile(toAbsolute(ctx, entry.filePath) as string),
              time: entry.timestampSec,
              reason:
                analysis?.frameReasons?.[entry.frameIndex]?.reason ??
                (entry.isSceneCut ? ('cut' as const) : ('checkpoint' as const)),
              index: index + 1,
            })),
          );
          const result = selectWindowFrames({
            frames: candidates,
            startSec: requestedFrom,
            endSec: requestedTo,
            limit: windowLimit,
            durationSec: duration,
          });
          image = await buildContactSheet(result.frames, {
            durationSec: duration ?? undefined,
            note: result.note,
          });
          notes.push(
            `Custom window ${formatTimestamp(result.fromSec)}–${formatTimestamp(result.toSec)}: ${result.note}`,
          );
        } else {
          const relative = item.filePath
            ? `${item.filePath}.analysis/${kind === 'thumbnail' ? 'thumb.jpg' : 'contact-sheet.jpg'}`
            : null;
          const file = relative ? toAbsolute(ctx, relative) : null;
          if (!file || !(await fs.stat(file).catch(() => null))) {
            throw new AppError(
              'NOT_FOUND',
              404,
              `No ${kind} image on disk for this item. Retry analysis to rebuild it.`,
            );
          }
          image = await fs.readFile(file);
          if (kind === 'contactSheet') {
            const times = frames.map((entry) => entry.timestampSec);
            const range = times.length
              ? `${formatTimestamp(Math.min(...times))}–${formatTimestamp(Math.max(...times))}`
              : 'none';
            notes.push(
              `Contact sheet: ${frames.length} frames from ${range}${duration ? ` of ${formatTimestamp(duration)}` : ''}. ● cut  ◆ sound change  · checkpoint. Ask with startSec/endSec for a specific window.`,
            );
          }
        }

        if (image.length > 5 * 1024 * 1024) {
          image = await sharp(image).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
          notes.push('Image was large; returning a smaller version.');
        }
        const visualDna = await readVisualDna(ctx);
        const cutGrid = await readCutGrid(ctx, analysis ?? item.filePath);
        const contextNote = describeVisualContext(visualDna, analysis, cutGrid);
        if (contextNote) notes.push(contextNote);
        logFetch(ctx, itemId, agentName);
        return {
          content: [
            ...notes.map((text) => ({ type: 'text' as const, text })),
            { type: 'image' as const, data: image.toString('base64'), mimeType: 'image/jpeg' },
          ],
        };
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_item_audio',
    {
      title: 'Get video sound report',
      description:
        'Use it before commenting on music, pacing or sound design, after calling get_item. Returns a short plain-language report of loudness, silences, estimated beat and sound changes; compareWith measures a draft. Calling it logs usage.',
      inputSchema: {
        itemId: z.string().min(1),
        detail: z.enum(['brief', 'full']).default('brief'),
        compareWith: z
          .string()
          .optional()
          .describe('Path to a draft video inside the library, to compare its sound with this reference.'),
      },
    },
    async ({ itemId, detail, compareWith }) => {
      try {
        const item = getItemById(ctx.db, itemId);
        if (!item) throw new AppError('NOT_FOUND', 404, `Item '${itemId}' not found. Use search_items or list_items to find it.`);
        if (item.type !== 'video' || !item.filePath) {
          throw new AppError('UNSUPPORTED_MEDIA', 415, 'Only uploaded videos have a sound report.');
        }
        const audio = await readJsonFile<AudioAnalysis>(
          safeJoin(ctx.config.homeDir, audioSummaryPath(item.filePath)),
        );
        if (!audio) {
          throw new AppError('NOT_FOUND', 404, 'No sound report yet. Retry analysis for this item, then call again.');
        }
        const map = soundMapPath(item.filePath);
        const mapFile = safeJoin(ctx.config.homeDir, map);
        const soundMap = await fs
          .stat(mapFile)
          .then(() => toAbsolute(ctx, map))
          .catch(() => null);
        const base = {
          title: item.title,
          hasAudio: audio.hasAudio,
          summary: audio.summary,
          reusePlan: reusePlan(audio),
          feel: feelInfo(audio),
          warnings: audio.warnings,
          peakMoments: audio.peaks.slice(0, detail === 'brief' ? 6 : 40),
          soundMapPath: soundMap,
        };
        if (compareWith) {
          const draftRelative = resolveDraftPath(ctx, compareWith);
          const draftFile = safeJoin(ctx.config.homeDir, draftRelative);
          if (!(await fs.stat(draftFile).then(() => true).catch(() => false))) {
            throw new AppError(
              'NOT_FOUND',
              404,
              `Draft '${draftRelative}' not found in the library. Put it there first, then try again.`,
            );
          }
          Object.assign(base, { comparison: await compareSound(ctx, audio, draftRelative) });
        }
        const output =
          detail === 'brief'
            ? base
            : {
                ...base,
                codec: audio.codec,
                channels: audio.channels,
                sampleRate: audio.sampleRate,
                durationSec: audio.durationSec,
                meanDb: audio.meanDb,
                maxDb: audio.maxDb,
                silences: audio.silences,
                timeline: audio.timeline,
                estimatedBpm: audio.estimatedBpm,
                character: audio.character,
              };
        logFetch(ctx, itemId, agentName);
        return ok(output);
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_moodboard',
    {
      title: 'Get moodboard',
      description:
        'Use it when a moodboard matches the task: fetches the whole board (curated references for a project) with item details in one call.',
      inputSchema: { moodboardId: z.string().min(1) },
    },
    async ({ moodboardId }) => {
      try {
        return ok(getBoardDetail(ctx, moodboardId));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'list_moodboards',
    {
      title: 'List moodboards',
      description:
        'Use it to discover boards before calling get_moodboard. Lists available moodboards with item counts.',
      inputSchema: {},
    },
    async () => {
      try {
        return ok({ moodboards: getBoards(ctx) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_random_inspiration',
    {
      title: 'Get random inspiration',
      description:
        'Use it when you need fresh inspiration, not a specific reference: returns N random approved items (optionally from a folder or tag). Bounded sampling never loads the whole library.',
      inputSchema: {
        count: z.number().int().min(1).max(20).default(5),
        folderPath: z.string().optional(),
        tag: z.string().optional(),
      },
    },
    async ({ count, folderPath, tag }) => {
      try {
        const folder = folderPath ? folderFor(ctx, folderPath) : null;
        const filters = {
          folderId: folder?.id ?? undefined,
          tag,
          status: 'approved' as const,
        };
        const total = countItems(ctx.db, filters);
        if (!total) {
          return ok({
            items: [],
            total: 0,
            hasMore: false,
            message: 'No approved references match. Try another folder/tag or browse with list_folders.',
          });
        }
        const wanted = Math.min(count, total);
        const selected: ReturnType<typeof listItems>[number][] = [];
        const seen = new Set<string>();
        // Random-offset pages keep the query bounded even for huge libraries.
        for (let attempt = 0; attempt < wanted * 6 && selected.length < wanted; attempt += 1) {
          const page = listItems(ctx.db, {
            ...filters,
            limit: Math.min(20, wanted + 4),
            offset: Math.floor(Math.random() * total),
          });
          for (const row of page) {
            if (selected.length >= wanted) break;
            if (seen.has(row.id)) continue;
            seen.add(row.id);
            selected.push(row);
          }
        }
        return ok({
          items: selected.map((item) => withAbsoluteSummary(ctx, toSummaryLike(item))),
          total,
          hasMore: false,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'save_item',
    {
      title: 'Save item',
      description:
        "Use it to save good references or outputs for the user to review: creates a file-path, text-note or URL item. Items go to the user's Inbox for approval by default.",
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional(),
        whyILike: z.string().optional(),
        tags: z.array(z.string()).optional(),
        rating: z.number().int().min(1).max(5).optional(),
        kind: z.enum(['filePath', 'textNote', 'url']),
        filePath: z.string().optional(),
        text: z.string().optional(),
        url: z.string().optional(),
        folderPath: z.string().optional(),
      },
    },
    async (input) => {
      try {
        return ok(await saveAgentItem(ctx, input, agentName));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'update_item',
    {
      title: 'Update item',
      description:
        "Use it to write a description, why-I-like note or tags for a reference that lacks them. Your edit is marked agent-written until the user confirms it; file paths, rating, status and folder cannot be changed.",
      inputSchema: {
        itemId: z.string().min(1),
        description: z.string().optional(),
        whyILike: z.string().optional(),
        tags: z.array(z.string()).optional(),
      },
    },
    async ({ itemId, description, whyILike, tags }) => {
      try {
        const updated = await updateItem(ctx, itemId, {
          ...(description !== undefined ? { description } : {}),
          ...(whyILike !== undefined ? { whyILike } : {}),
          ...(tags !== undefined ? { tags } : {}),
          agentWritten: true,
        });
        updateItemRow(ctx.db, itemId, { agentWritten: true });
        return ok({ id: updated.id, agentWritten: true, updatedAt: updated.updatedAt });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'log_usage',
    {
      title: 'Log usage',
      description:
        'Call it after using a reference in creative work so the user can see what inspired the output. Records what the reference was used for.',
      inputSchema: { itemId: z.string().min(1), purpose: z.string().min(1) },
    },
    async ({ itemId, purpose }) => {
      try {
        return ok(logPurpose(ctx, itemId, agentName, purpose));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'create_folder',
    {
      title: 'Create folder',
      description:
        'Use it when a reference needs a home that does not exist yet: proposes a folder (created immediately, marked agent-created, with an empty taste.md template).',
      inputSchema: {
        parentPath: z.string().default(''),
        name: z.string().min(1),
        emoji: z.string().optional(),
        color: z.string().optional(),
      },
    },
    async ({ parentPath, name, emoji, color }) => {
      try {
        const parent = folderFor(ctx, parentPath);
        const folder = await createFolder(ctx, {
          name,
          parentId: parent?.id ?? null,
          emoji,
          color,
          agentCreated: true,
        });
        return ok({ id: folder.id, path: folder.path, agentCreated: true });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'list_skills',
    {
      title: 'List editing skills',
      description:
        'Call this before get_skill when you need guidance on how to build or finish a video. Lists craft guides (style, sound, GSAP, 3D, VFX, QA and your own).',
      inputSchema: {},
    },
    async () => {
      try {
        return ok({ skills: await listSkills(ctx.config.homeDir) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_skill',
    {
      title: 'Get editing skill',
      description:
        'Use it before writing composition code, designing sound, fetching assets or declaring a video finished. Reads one guide in full; names come from list_skills.',
      inputSchema: { name: z.string().min(1) },
    },
    async ({ name }) => {
      try {
        return ok({ name, content: await skillText(ctx.config.homeDir, name) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_edit_plan',
    {
      title: 'Get a plain-English edit plan',
      description:
        'Use this before you start building and show the plan to the user: short human-readable steps, hard quality rules and the visualDna palette/rules cache. Call get_item on a reference for its per-item motionCurve and cutGrid; use get_skill for full craft guides.',
      inputSchema: {},
    },
    async () => {
      try {
        const visualDna = await readVisualDna(ctx);
        return ok({
          ...EDIT_PLAN,
          visualDna,
          palette: visualDna?.palette ?? null,
          // No item context in this tool: fetch get_item for measured curves/grids.
          motionCurve: null,
          cutGrid: null,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  const assetInput = {
    kind: z.enum(['image', 'audio', 'font', 'text']).default('image'),
    query: z.string().min(1),
    license: z.string().optional(),
    limit: z.number().int().min(1).max(20).default(8),
  };

  server.registerTool(
    'get_assets',
    {
      title: 'Get free assets and fonts',
      description:
        'Use this instead of drawing visuals in code: searches free Openverse images/audio, bundled licensed fonts and tested copy patterns. Returns licence and credit text — always credit when the licence asks for it.',
      inputSchema: assetInput,
    },
    async (input) => {
      try {
        return ok(await searchAssets(input.kind as AssetKind, input));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_audio_assets',
    {
      title: 'Get free licensed audio',
      description:
        'Use it only after reading the reference sound with get_item_audio, and only when the user supplied no licensed audio. Searches Openverse for Creative-Commons music/SFX with licence and credit text.',
      inputSchema: assetInput,
    },
    async (input) => {
      try {
        return ok(await searchAssets('audio' as AssetKind, input));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_ready',
    {
      title: 'Sound engine status',
      description:
        'Call this before sound_make or sound_kit to check the optional local sound engine. An agent must never install software: install:true only returns human-readable instructions, it never runs pip/git or downloads models.',
      inputSchema: { install: z.boolean().default(false) },
    },
    async ({ install }) => {
      try {
        // Hard gate: an MCP tool call must never install a package or run git.
        if (install) {
          const status = await earshotStatus(ctx);
          const capability = await getListeningCapability(ctx);
          const auth = installAuthorization();
          return ok({
            ...status,
            ...soundInstallInstructions(ctx),
            capabilityState: capability.capabilityState,
            installAuthorization: {
              authorized: auth.authorized,
              reason: auth.reason,
              hint: auth.hint,
            },
          });
        }
        return ok(await earshotStatus(ctx));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_make',
    {
      title: 'Make a licensed sound from words',
      description:
        'Use this instead of generating audio in code: creates a sound effect locally from a plain-language request using public-domain recordings. Returns a file path and a short report.',
      inputSchema: {
        request: z.string().min(1),
        durationSec: z.number().min(0.1).max(30).optional(),
        loudness: z.number().min(-40).max(-1).optional(),
        seed: z.number().int().min(0).optional(),
      },
    },
    async (input) => {
      try {
        return ok(await makeSound(ctx, input.request, input));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_kit',
    {
      title: 'Get a launch-film sound kit',
      description:
        'Use this to make sound fit the edit instead of choosing random tracks: renders film-sound roles (flash, impact, riser, whoosh, logo hit) with levels and cut positions measured from professional launch films.',
      inputSchema: { preset: z.enum(['launch', 'calm', 'crisp', 'minimal']).default('launch') },
    },
    async ({ preset }) => {
      try {
        return ok(await makeKit(ctx, preset));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_measure',
    {
      title: 'Measure a sound file',
      description:
        'Use it before mixing and after rendering: measures loudness, true peak, tempo and key of a library sound file with no AI model.',
      inputSchema: { filePath: z.string().min(1) },
    },
    async ({ filePath }) => {
      try {
        const relative = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
        return ok({ filePath: relative, report: await measureSound(ctx, relative) });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_timeline',
    {
      title: 'Read a video’s sound timeline',
      description:
        'Use it when you need measured sound events, a beat grid and sound/picture cut sync in a library video. Requires the optional listening models; without them, use get_item_audio instead.',
      inputSchema: { filePath: z.string().min(1) },
    },
    async ({ filePath }) => {
      try {
        const relative = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
        const result = await soundTimeline(ctx, relative);
        return ok({ ...result, filePath: relative });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_profile',
    {
      title: 'Learn the feel of your references',
      description:
        'Use this before sound_critique when critiques should match your taste: builds a sound profile from reference films you supply. Requires the optional listening models.',
      inputSchema: {
        files: z.array(z.string().min(1)).min(1),
        outPath: z.string().min(1),
      },
    },
    async ({ files, outPath }) => {
      try {
        const result = await buildSoundProfile(
          ctx,
          files.map((file) => file.replace(/\\/g, '/').replace(/^\/+/, '')),
          outPath.replace(/\\/g, '/').replace(/^\/+/, ''),
        );
        return ok({ ...result, profile: outPath });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'sound_critique',
    {
      title: 'Critique a soundtrack',
      description:
        'Use this to get timestamped fixes for a soundtrack; prefer a profile made from your own references. Scores a library video against that profile. Requires the optional listening models.',
      inputSchema: {
        filePath: z.string().min(1),
        profilePath: z.string().optional(),
      },
    },
    async ({ filePath, profilePath }) => {
      try {
        const relative = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
        const result = await critiqueSound(
          ctx,
          relative,
          profilePath?.replace(/\\/g, '/').replace(/^\/+/, ''),
        );
        return ok({ ...result, filePath: relative });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_motion',
    {
      title: 'Get a tested motion recipe',
      description:
        'Use this instead of inventing basic VFX: reads a copy-ready transition/VFX recipe tied to a sound event (flash, whip, slow push, match cut, light leak, 3D depth, finishing stack).',
      inputSchema: { event: z.string().optional() },
    },
    async ({ event }) => {
      try {
        return ok({
          event: event ?? 'all',
          available: MOTION_EVENTS,
          recipe: await getMotion(ctx.config.homeDir, event),
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'check_my_edit',
    {
      title: 'Final sound and visual fit check',
      description:
        'Call this before rendering a final video and do not render until it passes. Compares a draft with a reference, returns a fit scorecard (score/passed/blockers/warnings/passedChecks) and a plain-language verdict. Uses the local analyser — no AI model.',
      inputSchema: {
        itemId: z.string().min(1),
        compareWith: z.string().min(1),
      },
    },
    async ({ itemId, compareWith }) => {
      try {
        const item = getItemById(ctx.db, itemId);
        if (!item) throw itemNotFound(itemId);
        if (!item.filePath || item.type !== 'video') {
          throw new AppError(
            'UNSUPPORTED_MEDIA',
            415,
            'Only uploaded videos have a sound report. Use search_items or list_items to find a video reference.',
          );
        }
        const reference = await readJsonFile<AudioAnalysis>(
          safeJoin(ctx.config.homeDir, audioSummaryPath(item.filePath)),
        );
        if (!reference) {
          throw new AppError('NOT_FOUND', 404, 'No sound report for the reference. Retry its analysis first, then call again.');
        }
        const draftRelative = resolveDraftPath(ctx, compareWith);
        if (!(await fs.stat(safeJoin(ctx.config.homeDir, draftRelative)).then(() => true).catch(() => false))) {
          throw new AppError(
            'NOT_FOUND',
            404,
            `Draft '${draftRelative}' not found in the library. Put it in the library first, then try again.`,
          );
        }
        const analysis = await readAnalysis(ctx, item);
        let assessment: EditFitAssessment | null = null;
        try {
          assessment = await assessEditFit(ctx, reference, draftRelative, {
            cuts: analysis?.sceneTimestamps ?? [],
          });
        } catch {
          // An unreadable draft falls back to the cached comparison; the gate
          // still returns an actionable scorecard instead of a stack trace.
        }
        const comparison: SoundComparison =
          assessment ?? (await compareSound(ctx, reference, draftRelative));
        const scorecard: FitScorecard =
          assessment?.scorecard ?? scorecardFromComparison(comparison);
        const cutGrid: CutGridPoint[] =
          assessment?.cutGrid ?? (await readCutGrid(ctx, analysis ?? item.filePath)) ?? [];
        const visualDna = await readVisualDna(ctx);
        const pass = scorecard.passed;
        const verdict = pass
          ? 'Pass — the draft fits the reference. You can render the final.'
          : `Not ready — fix ${scorecard.blockers.length} blocker${scorecard.blockers.length === 1 ? '' : 's'} before rendering: ${scorecard.blockers[0] ?? 'the draft has no audio track'}. ${comparison.verdict}`;
        return ok({
          ...comparison,
          cutGrid,
          motionCurve: analysis?.motionCurve ?? [],
          visualDna,
          palette: visualDna.palette,
          colorRoles: analysis?.colorRoles ?? analysis?.colorTokens ?? null,
          fixes: scorecard.blockers,
          scorecard,
          score: scorecard.score,
          passed: pass,
          pass,
          blockers: scorecard.blockers,
          warnings: scorecard.warnings,
          passedChecks: scorecard.passedChecks,
          verdict,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );
}

function toSummaryLike(item: ReturnType<typeof listItems>[number]) {
  return {
    id: item.id,
    folderId: item.folderId,
    type: item.type,
    title: item.title,
    description: item.description,
    tags: item.tags,
    rating: item.rating,
    status: item.status,
    createdBy: item.createdBy,
    agentName: item.agentName,
    sourceUrl: item.sourceUrl,
    thumbnailPath:
      item.filePath && item.analysisStatus === 'done'
        ? `${item.filePath}.analysis/thumb.jpg`
        : null,
    width: item.width,
    height: item.height,
    durationSec: item.durationSec,
    dominantColors: item.dominantColors,
    analysisStatus: item.analysisStatus,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
