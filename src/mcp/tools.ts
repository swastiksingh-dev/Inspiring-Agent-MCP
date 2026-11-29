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
import { buildContactSheet, formatTimestamp } from '../analysis/contact-sheet.js';
import { readJsonFile, safeJoin } from '../core/paths.js';
import { compareSound, feelInfo, resolveDraftPath, reusePlan } from '../analysis/sound-report.js';
import { listSkills, skillText } from '../skills/index.js';
import { EDIT_PLAN } from '../skills/plan.js';
import { searchAssets, type AssetKind } from '../assets/openverse.js';
import {
  buildSoundProfile,
  critiqueSound,
  earshotStatus,
  installEarshot,
  makeKit,
  makeSound,
  measureSound,
  soundTimeline,
} from '../sound/earshot.js';
import { getMotion, MOTION_EVENTS } from '../sound/motion.js';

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
        "Call this FIRST, before any other tool. Returns the global taste profile (root taste.md) and the full folder tree with item counts. Use it to understand the user's taste and library structure before searching or creating anything.",
      inputSchema: {},
    },
    async () => {
      try {
        const taste = await readTasteFile(path.join(ctx.config.libraryDir, 'taste.md'));
        const folders = allFolders(ctx.db).map((folder) => ({
          path: folder.path,
          name: folder.name,
          itemCount: countItems(ctx.db, { folderId: folder.id }),
          childCount: allFolders(ctx.db).filter((child) => child.parentId === folder.id).length,
        }));
        return ok({
          taste,
          folders,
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
        'List folders in the library, optionally from a parent path and to a depth. Use it to browse categories before calling get_folder or list_items.',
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
        "Get one folder's details, its inherited taste.md chain (root → parent → this folder, each labelled), item summaries, and subfolders. Use it after get_taste_profile when the task matches a category.",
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
        'List items in one folder with optional type/tag/rating filters. Use it to see what references exist in a category. Defaults to approved items only.',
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
        'Full-text search across titles, descriptions, why-I-like notes, tags, and folder names. Use it when you know what you are looking for but not where it lives.',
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
        'Get full details for one reference: metadata, notes, absolute file path, key-frame paths, contact-sheet path, scene timestamps, and usage stats. Use it before using a reference in creative work. Calling this logs usage.',
      inputSchema: { itemId: z.string().min(1) },
    },
    async ({ itemId }) => {
      try {
        const detail = await getItemDetail(ctx, itemId);
        logFetch(ctx, itemId, agentName);
        return ok(detail);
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
        'Return a thumbnail, contact sheet, key frame or sound map as an image for vision-capable models. Use it to SEE a reference; kind=soundMap shows the waveform and loudness. For a frame use frameIndex or atSec (nearest second). For a contact sheet use startSec/endSec to build a sheet from a specific time window of the cached frames. Non-vision models: use get_item text (it lists every frame with its time and reason) and get_item_audio instead.',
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
        if (!item) throw new AppError('NOT_FOUND', 404, `Item '${itemId}' not found.`);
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
          const from = startSec ?? 0;
          const to = endSec ?? duration ?? Number.MAX_SAFE_INTEGER;
          if (to <= from) {
            throw new AppError('VALIDATION_ERROR', 400, 'endSec must be greater than startSec.');
          }
          const selected = frames
            .filter((entry) => entry.timestampSec >= from && entry.timestampSec <= to)
            .slice(0, windowLimit);
          if (!selected.length) {
            throw new AppError(
              'NOT_FOUND',
              404,
              `No cached frames between ${formatTimestamp(from)} and ${formatTimestamp(to)}. Use get_item to see the available frame times.`,
            );
          }
          const sheetFrames = await Promise.all(
            selected.map(async (entry, index) => {
              const file = toAbsolute(ctx, entry.filePath) as string;
              return {
                buffer: await fs.readFile(file),
                time: entry.timestampSec,
                reason:
                  analysis?.frameReasons?.[entry.frameIndex]?.reason ??
                  (entry.isSceneCut ? ('cut' as const) : ('checkpoint' as const)),
                index: index + 1,
              };
            }),
          );
          image = await buildContactSheet(sheetFrames, { durationSec: duration ?? undefined });
          notes.push(
            `Custom window ${formatTimestamp(from)}–${formatTimestamp(to)}: ${selected.length} cached frames, no new analysis run.`,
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
        'Get a short, plain-language report of how a video sounds: loudness, silences, estimated beat and the moments where the sound changes. Use it before commenting on music, pacing or sound design. Call this after get_item. It also logs usage.',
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
        'Fetch a whole moodboard (a curated set of references for a project) with item details in one call. Use it when a moodboard matches the task.',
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
        'List available moodboards with item counts. Use it to discover boards before calling get_moodboard.',
      inputSchema: {},
    },
    async () => ok({ moodboards: getBoards(ctx) }),
  );

  server.registerTool(
    'get_random_inspiration',
    {
      title: 'Get random inspiration',
      description:
        'Get N random approved references (optionally from a folder or tag) to break out of a rut or spark ideas. Use it when you need fresh inspiration, not a specific reference.',
      inputSchema: {
        count: z.number().int().min(1).max(20).default(5),
        folderPath: z.string().optional(),
        tag: z.string().optional(),
      },
    },
    async ({ count, folderPath, tag }) => {
      try {
        const folder = folderPath ? folderFor(ctx, folderPath) : null;
        const all = listItems(ctx.db, {
          folderId: folder?.id ?? undefined,
          tag,
          status: 'approved',
          limit: 100000,
        });
        for (let index = all.length - 1; index > 0; index -= 1) {
          const swap = Math.floor(Math.random() * (index + 1));
          [all[index], all[swap]] = [
            all[swap] as (typeof all)[number],
            all[index] as (typeof all)[number],
          ];
        }
        return ok({
          items: all.slice(0, count).map((item) => withAbsoluteSummary(ctx, toSummaryLike(item))),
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
        "Save a new reference (existing file path, text note, or URL) to the library. Items go to the user's Inbox for approval by default. Use it to save good references or outputs for the user to review.",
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
        "Edit an item's description, why-I-like note, or tags. Use it to write a description for a reference that lacks one. Your edit is marked agent-written until the user confirms it.",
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
        'Record what a reference was used for. Call it after using a reference in creative work so the user can see what inspired the output.',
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
        'Propose a new folder (created immediately, marked agent-created, with an empty taste.md template). Use it when a reference needs a home that does not exist yet.',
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
        'List the craft guides available for video editing (style, sound, GSAP, 3D, VFX, QA, and your own). Call this before get_skill when you need guidance on how to build or finish a video.',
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
        'Read one editing skill in full. Use it before writing composition code, designing sound, fetching assets or declaring a video finished. Names come from list_skills.',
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
        'Get a short, human-readable plan and the hard quality rules for a video edit. Show it to the user before you start building. Use get_skill for the full craft guides.',
      inputSchema: {},
    },
    async () => ok(EDIT_PLAN),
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
        'Search for free assets: images/audio from Openverse, plus bundled licensed fonts and tested copy patterns. Prefer these over drawing visuals in code. Returns licence and credit text — always credit when the licence asks for it.',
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
        'Search Openverse for free, Creative-Commons music and sound effects. Use it only after reading the reference sound with get_item_audio, and only when the user supplied no licensed audio. Returns licence and credit text.',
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
        'Check whether the local sound engine is installed. Call this before sound_make or sound_kit. With install:true it installs the small engine locally; listening models are never downloaded automatically.',
      inputSchema: { install: z.boolean().default(false) },
    },
    async ({ install }) => {
      try {
        if (install) return ok(await installEarshot(ctx));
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
        'Create a sound effect locally from a plain-language request, rendered from public-domain recordings. Use this instead of generating audio in code. Returns a file path and a short report.',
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
        'Render a set of film-sound roles (flash, impact, riser, whoosh, logo hit) with levels and cut positions measured from professional launch films. Use this to make sound fit the edit instead of choosing random tracks.',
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
        'Measure loudness, true peak, tempo and key of a sound file in the library with no AI model. Use it before mixing and after rendering.',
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
        'Find sound events, the beat grid and the sync between sound and picture cuts in a video in the library. Requires the optional listening models.',
      inputSchema: { filePath: z.string().min(1) },
    },
    async ({ filePath }) => {
      try {
        const relative = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
        return ok({ filePath: relative, report: await soundTimeline(ctx, relative) });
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
        'Build a sound profile from reference films you supply, so critiques match your taste instead of a generic scorecard. Requires the optional listening models.',
      inputSchema: {
        files: z.array(z.string().min(1)).min(1),
        outPath: z.string().min(1),
      },
    },
    async ({ files, outPath }) => {
      try {
        return ok({
          profile: outPath,
          report: await buildSoundProfile(
            ctx,
            files.map((file) => file.replace(/\\/g, '/').replace(/^\/+/, '')),
            outPath.replace(/\\/g, '/').replace(/^\/+/, ''),
          ),
        });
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
        'Score a video’s soundtrack against a launch-film profile and return timestamped fixes. Use a profile made from your own references when possible. Requires the optional listening models.',
      inputSchema: {
        filePath: z.string().min(1),
        profilePath: z.string().optional(),
      },
    },
    async ({ filePath, profilePath }) => {
      try {
        const relative = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
        return ok({
          filePath: relative,
          report: await critiqueSound(
            ctx,
            relative,
            profilePath?.replace(/\\/g, '/').replace(/^\/+/, ''),
          ),
        });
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
        'Read a copy-ready transition or VFX recipe tied to a sound event (flash, whip, slow push, match cut, light leak, 3D depth, finishing stack). Use this instead of inventing basic VFX.',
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
      title: 'Final sound fit check',
      description:
        'Compare a draft video with a reference and return a plain pass/fail with the three biggest sound fixes. Call this before rendering a final video. It uses the local analyser and needs no AI model.',
      inputSchema: {
        itemId: z.string().min(1),
        compareWith: z.string().min(1),
      },
    },
    async ({ itemId, compareWith }) => {
      try {
        const item = getItemById(ctx.db, itemId);
        if (!item) throw new AppError('NOT_FOUND', 404, `Item '${itemId}' not found.`);
        if (!item.filePath || item.type !== 'video') {
          throw new AppError('UNSUPPORTED_MEDIA', 415, 'Only uploaded videos have a sound report.');
        }
        const reference = await readJsonFile<AudioAnalysis>(
          safeJoin(ctx.config.homeDir, audioSummaryPath(item.filePath)),
        );
        if (!reference) {
          throw new AppError('NOT_FOUND', 404, 'No sound report for the reference. Retry its analysis first.');
        }
        const draftRelative = resolveDraftPath(ctx, compareWith);
        if (!(await fs.stat(safeJoin(ctx.config.homeDir, draftRelative)).then(() => true).catch(() => false))) {
          throw new AppError('NOT_FOUND', 404, `Draft '${draftRelative}' not found in the library.`);
        }
        const comparison = await compareSound(ctx, reference, draftRelative);
        const pass = comparison.draftHasAudio && comparison.feel.energyMatch !== 'different' && comparison.feel.fixes.length === 0;
        return ok({
          ...comparison,
          fixes: comparison.feel.fixes,
          pass,
          verdict: pass ? 'Pass — sound fits the reference.' : comparison.verdict,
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
