import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PACKAGE_VERSION, writeHomePointer } from '../config.js';
import { reopenDatabaseAtNewHome } from '../db/db.js';
import { getFolderById, getItemById, getSettings, getUsageById, putSetting } from '../db/repos.js';
import {
  createBackup,
  exportFolder,
  exportMoodboard,
  listBackups,
  restoreBackup,
} from '../core/backup.js';
import {
  createFolder,
  getBreadcrumbs,
  getFolderTree,
  moveFolder,
  readFolderTaste,
  renameFolder,
  setFolderMeta,
  writeFolderTaste,
} from '../core/folders.js';
import { approveInboxItem, rejectInboxItem } from '../core/inbox.js';
import {
  addComment,
  getItemDetail,
  listItemSummaries,
  searchItemSummaries,
  updateItem,
  type ItemQueryFilters,
} from '../core/items.js';
import { homePaths, isInside, safeJoin, sanitizeFileName } from '../core/paths.js';
import { rescanLibrary } from '../core/rescan.js';
import {
  permanentDeleteFolder,
  permanentDeleteItem,
  listTrash,
  restoreFolder,
  restoreItem,
  trashFolder,
  trashItem,
} from '../core/trash.js';
import {
  addItemToBoard,
  createBoard,
  deleteBoardById,
  getBoardDetail,
  getBoards,
  removeItemFromBoard,
  renameBoard,
  reorderBoard,
  setBoardItemNote,
} from '../core/moodboards.js';
import { getUsageHistory, setUsageOutcome } from '../core/usage.js';
import { handleUpload } from '../ingest/upload.js';
import {
  downloadLink,
  downloaderStatus,
  updateDownloader,
} from '../ingest/link-download.js';
import { AppError, type CoreContext } from '../types.js';
import type { AppDeps } from './app.js';
import { paginationSchema } from './guards.js';

const idParam = z.object({ id: z.string().min(1) });
const folderIdParam = z.object({ folderId: z.string().min(1) });
// Query strings arrive as text; accept both real booleans (inject/tests) and
// the strings "true"/"false"/"1"/"0" without coercing "false" into true.
const boolQuery = z
  .union([z.boolean(), z.string()])
  .default(false)
  .transform((value) => value === true || value === 'true' || value === '1');
const listQuery = paginationSchema.extend({
  folderId: z.string().optional(),
  includeSubfolders: boolQuery,
  type: z.enum(['video', 'image', 'gif', 'pdf', 'note', 'link']).optional(),
  tag: z.string().optional(),
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  status: z.enum(['approved', 'inbox']).optional(),
  createdBy: z.enum(['user', 'agent']).optional(),
  sort: z.enum(['newest', 'rating', 'mostUsed']).optional(),
});

/** Translate the REST query into Agent 5's core/repo filter shape. */
function buildItemFilters(ctx: CoreContext, query: z.infer<typeof listQuery>): ItemQueryFilters {
  const filters: ItemQueryFilters = {
    folderId: query.folderId ?? undefined,
    // repos.withSubfolderPath resolves folderId → folder path and drops the
    // exact-id clause, so descendants are included (Agent 5's contract).
    includeSubfolders: query.includeSubfolders,
    type: query.type,
    tag: query.tag,
    minRating: query.minRating,
    status: query.status,
    createdBy: query.createdBy,
    sort: query.sort,
    limit: query.limit,
    offset: query.offset,
  };
  if (query.includeSubfolders && query.folderId && !getFolderById(ctx.db, query.folderId)) {
    throw new AppError('NOT_FOUND', 404, `Folder '${query.folderId}' not found.`);
  }
  return filters;
}

function wrap<T>(rows: T[], total: number, limit: number, offset: number) {
  return { items: rows, total, limit, offset };
}

export function registerRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { ctx, queue } = deps;

  app.get('/api/health', async () => ({
    ok: true,
    version: PACKAGE_VERSION,
    homeDir: ctx.config.homeDir,
    port: ctx.config.port,
  }));

  app.get('/api/settings', async () => getSettings(ctx.db, ctx.config.homeDir));
  app.put('/api/settings', async (request) => {
    const body = z
      .object({
        uploadLimitMb: z.number().int().min(1).max(2048).optional(),
        autoApprove: z.boolean().optional(),
        autoApproveFolderId: z.string().nullable().optional(),
        theme: z.enum(['dark', 'light']).optional(),
        reducedMotion: z.boolean().optional(),
        hideAgentBadge: z.boolean().optional(),
        linksEnabled: z.boolean().optional(),
      })
      .parse(request.body);
    const keys: Record<string, string> = {
      uploadLimitMb: 'upload_limit_mb',
      autoApprove: 'auto_approve',
      autoApproveFolderId: 'auto_approve_folder_id',
      theme: 'theme',
      reducedMotion: 'reduced_motion',
      hideAgentBadge: 'hide_agent_badge',
      linksEnabled: 'links_enabled',
    };
    for (const [key, column] of Object.entries(keys)) {
      const value = body[key as keyof typeof body];
      if (value !== undefined) putSetting(ctx.db, column, value);
    }
    return getSettings(ctx.db, ctx.config.homeDir);
  });
  app.post('/api/settings/browse-folders', async (request) => {
    const { path: requested } = z
      .object({ path: z.string().optional() })
      .parse(request.body ?? {});
    const target = path.resolve(requested || os.homedir());
    const stat = await fs.stat(target).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `'${path.basename(target)}' is not a folder. Choose an existing folder.`,
      );
    }
    const entries = (await fs.readdir(target, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => ({ name: entry.name, path: path.join(target, entry.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const roots: string[] =
      process.platform === 'win32'
        ? (
            await Promise.all(
              Array.from({ length: 26 }, (_, index) => `${String.fromCharCode(65 + index)}:\\`).map(
                async (drive) =>
                  (await fs.stat(drive).then((s) => s.isDirectory()).catch(() => false)) ? drive : null,
              ),
            )
          ).filter((drive): drive is string => drive !== null)
        : ['/', os.homedir()];
    return { path: target, entries, roots };
  });

  app.post('/api/settings/make-folder', async (request) => {
    const { parent, name } = z
      .object({ parent: z.string().min(1), name: z.string().min(1) })
      .parse(request.body);
    const root = path.resolve(parent);
    const target = path.resolve(root, sanitizeFileName(name));
    if (!isInside(root, target)) {
      throw new AppError('VALIDATION_ERROR', 400, 'Invalid folder name.');
    }
    const stat = await fs.stat(root).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new AppError('VALIDATION_ERROR', 400, 'The parent folder no longer exists.');
    }
    try {
      await fs.mkdir(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new AppError('CONFLICT', 409, `A folder named '${path.basename(target)}' already exists here.`);
      }
      throw error;
    }
    return { path: target };
  });

  app.post('/api/settings/move-library', async (request) => {
    const { newPath } = z.object({ newPath: z.string().min(1) }).parse(request.body);
    const target = path.resolve(newPath);
    if (isInside(ctx.config.homeDir, target)) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'The new library path cannot be inside the current library.',
      );
    }
    await fs.mkdir(target, { recursive: true });
    await fs.access(target, fs.constants.W_OK);
    const existing = await fs.readdir(safeJoin(target, 'library')).catch(() => []);
    if (existing.some((entry) => entry !== 'taste.md')) {
      throw new AppError(
        'CONFLICT',
        409,
        'The chosen folder already contains a library. Pick an empty folder or move its contents first.',
      );
    }

    // Move the whole library: files, sidecars, analysis artefacts, inbox and DB.
    await fs.cp(ctx.config.libraryDir, safeJoin(target, 'library'), { recursive: true, force: true });
    await fs.cp(ctx.config.inboxDir, safeJoin(target, 'inbox'), { recursive: true, force: true });
    for (const dir of ['backups', 'tools', '.trash']) {
      const source = safeJoin(ctx.config.homeDir, dir);
      if (await fs.stat(source).then((stat) => stat.isDirectory()).catch(() => false)) {
        await fs.cp(source, safeJoin(target, dir), { recursive: true, force: true });
      }
    }
    // Persist the new location in the index before copying it so the moved DB
    // already carries the setting.
    putSetting(ctx.db, 'library_location', target);
    // Flush WAL so the copied index file is complete and consistent.
    ctx.db.pragma('wal_checkpoint(TRUNCATE)');
    await fs.copyFile(path.join(ctx.config.homeDir, 'index.db'), safeJoin(target, 'index.db'));
    const mirror = path.join(ctx.config.homeDir, 'settings.json');
    if (await fs.stat(mirror).then((stat) => stat.isFile()).catch(() => false)) {
      await fs.copyFile(mirror, safeJoin(target, 'settings.json'));
    }

    // Remember the choice outside the library so the next start uses it too.
    writeHomePointer(target);
    // Switch the running process as well — new uploads and downloads land in
    // the chosen location immediately, without a restart.
    Object.assign(ctx.config, homePaths(target));
    // Re-point the live SQLite connection at the moved index.db. Without this,
    // writes would keep landing in the orphaned old DB until restart.
    // Agent 5's helper checkpoints/closes the old handle and returns the new one.
    const reopened = reopenDatabaseAtNewHome(ctx.db, target);
    ctx.db = reopened;
    deps.db = reopened;
    putSetting(ctx.db, 'library_location', target);
    return { ok: true, newPath: target };
  });

  app.get('/api/folders', async (request) => {
    const query = z
      .object({
        parentId: z.string().optional(),
        depth: z.coerce.number().int().min(1).max(10).default(1),
      })
      .parse(request.query);
    return { folders: getFolderTree(ctx, query.parentId ?? null, query.depth) };
  });
  app.post('/api/folders', async (request, reply) => {
    const body = z
      .object({
        parentId: z.string().nullable().optional(),
        name: z.string().min(1),
        emoji: z.string().nullable().optional(),
        color: z.string().nullable().optional(),
      })
      .parse(request.body);
    return reply.code(201).send(await createFolder(ctx, body));
  });
  app.patch('/api/folders/:id', async (request) => {
    const { id } = idParam.parse(request.params);
    const body = z
      .object({
        name: z.string().min(1).optional(),
        emoji: z.string().nullable().optional(),
        color: z.string().nullable().optional(),
        sortOrder: z.number().int().optional(),
      })
      .parse(request.body);
    if (body.name) await renameFolder(ctx, id, body.name);
    return setFolderMeta(ctx, id, {
      ...(body.emoji !== undefined ? { emoji: body.emoji } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
    });
  });
  app.post('/api/folders/:id/move', async (request) => {
    const { id } = idParam.parse(request.params);
    const { newParentId } = z.object({ newParentId: z.string().nullable() }).parse(request.body);
    return moveFolder(ctx, id, newParentId);
  });
  // Trash-first (REST_API_SPEC.md §3): this never hard-deletes the folder or
  // its items. Restore and permanent delete live under /api/trash only.
  app.delete('/api/folders/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params);
    await trashFolder(ctx, id);
    return reply.code(204).send();
  });
  app.get('/api/folders/:id/breadcrumbs', async (request) => {
    const { id } = idParam.parse(request.params);
    const folder = getFolderById(ctx.db, id);
    if (!folder) throw new AppError('NOT_FOUND', 404, `Folder '${id}' not found.`);
    return { breadcrumbs: getBreadcrumbs(ctx, folder) };
  });
  app.get('/api/folders/:id/taste', async (request) =>
    readFolderTaste(ctx, idParam.parse(request.params).id),
  );
  app.put('/api/folders/:id/taste', async (request) => {
    const { id } = idParam.parse(request.params);
    const { content } = z.object({ content: z.string().max(200_000) }).parse(request.body);
    return writeFolderTaste(ctx, id, content);
  });

  app.get('/api/items', async (request) => {
    const query = listQuery.parse(request.query);
    const { items, total } = listItemSummaries(ctx, buildItemFilters(ctx, query));
    return wrap(items, total, query.limit, query.offset);
  });
  app.get('/api/items/:id', async (request) =>
    getItemDetail(ctx, idParam.parse(request.params).id),
  );
  app.patch('/api/items/:id', async (request) => {
    const { id } = idParam.parse(request.params);
    const body = z
      .object({
        title: z.string().min(1).optional(),
        description: z.string().optional(),
        whyILike: z.string().optional(),
        tags: z.array(z.string()).optional(),
        rating: z.number().int().min(1).max(5).nullable().optional(),
      })
      .parse(request.body);
    return updateItem(ctx, id, body, { userEdit: true });
  });
  app.post('/api/items/:id/comments', async (request, reply) => {
    const { id } = idParam.parse(request.params);
    const body = z
      .object({ text: z.string().min(1).max(4000), timestampSec: z.number().min(0).optional() })
      .parse(request.body);
    return reply.code(201).send(await addComment(ctx, id, body.text, 'user', body.timestampSec ?? null));
  });
  // Trash-first: every user-facing delete is soft. Permanent deletion exists
  // ONLY at DELETE /api/trash/:kind/:id with explicit confirmation in the UI.
  app.delete('/api/items/:id', async (request, reply) => {
    await trashItem(ctx, idParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.post('/api/items/:id/retry-analysis', async (request) => {
    const { id } = idParam.parse(request.params);
    if (!getItemById(ctx.db, id)) throw new AppError('NOT_FOUND', 404, `Item '${id}' not found.`);
    try {
      return await queue.retry(id);
    } catch (error) {
      if (error instanceof AppError) throw error;
      const message = error instanceof Error ? error.message : '';
      if (/already running/i.test(message)) throw new AppError('CONFLICT', 409, message);
      if (/no analysis job/i.test(message)) throw new AppError('NOT_FOUND', 404, message);
      deps.logger.error({ err: error, itemId: id }, 'retry-analysis failed');
      throw new AppError('INTERNAL', 500, 'Could not retry analysis. Try again in a moment.');
    }
  });
  app.get('/api/search', async (request) => {
    const query = listQuery.extend({ q: z.string().default('') }).parse(request.query);
    const filters: ItemQueryFilters = {
      ...buildItemFilters(ctx, query),
      status: query.status ?? 'approved',
    };
    const result = query.q.trim()
      ? searchItemSummaries(ctx, query.q, filters)
      : listItemSummaries(ctx, filters);
    return wrap(result.items, result.total, query.limit, query.offset);
  });
  app.post('/api/upload', async (request, reply) => {
    const result = await handleUpload(ctx, queue, request.parts());
    return reply.code(201).send(result);
  });

  app.get('/api/inbox', async (request) => {
    const query = paginationSchema.parse(request.query);
    const result = listItemSummaries(ctx, {
      status: 'inbox',
      limit: query.limit,
      offset: query.offset,
    });
    return wrap(result.items, result.total, query.limit, query.offset);
  });
  app.post('/api/inbox/:id/approve', async (request) => {
    const { id } = idParam.parse(request.params);
    const { folderId } = folderIdParam.parse(request.body);
    return approveInboxItem(ctx, id, folderId);
  });
  app.post('/api/inbox/:id/reject', async (request, reply) => {
    await rejectInboxItem(ctx, idParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.post('/api/inbox/bulk-approve', async (request) => {
    const { ids, folderId } = z
      .object({ ids: z.array(z.string()), folderId: z.string() })
      .parse(request.body);
    const approved: string[] = [];
    const failed: Array<{ id: string; message: string }> = [];
    for (const id of ids) {
      try {
        await approveInboxItem(ctx, id, folderId);
        approved.push(id);
      } catch (error) {
        failed.push({ id, message: error instanceof Error ? error.message : 'Failed' });
      }
    }
    return { approved: approved.length, failed };
  });
  app.post('/api/inbox/bulk-reject', async (request) => {
    const { ids } = z.object({ ids: z.array(z.string()) }).parse(request.body);
    const rejected: string[] = [];
    const failed: Array<{ id: string; message: string }> = [];
    for (const id of ids) {
      try {
        await rejectInboxItem(ctx, id);
        rejected.push(id);
      } catch (error) {
        failed.push({ id, message: error instanceof Error ? error.message : 'Failed' });
      }
    }
    return { rejected: rejected.length, failed };
  });

  app.get('/api/moodboards', async () => ({ moodboards: getBoards(ctx) }));
  app.post('/api/moodboards', async (request, reply) => {
    const body = z
      .object({ name: z.string().min(1), description: z.string().optional() })
      .parse(request.body);
    return reply.code(201).send(createBoard(ctx, body.name, body.description));
  });
  app.get('/api/moodboards/:id', async (request) =>
    getBoardDetail(ctx, idParam.parse(request.params).id),
  );
  app.patch('/api/moodboards/:id', async (request) => {
    const { id } = idParam.parse(request.params);
    const body = z
      .object({ name: z.string().min(1).optional(), description: z.string().optional() })
      .parse(request.body);
    return renameBoard(ctx, id, body);
  });
  app.delete('/api/moodboards/:id', async (request, reply) => {
    deleteBoardById(ctx, idParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.post('/api/moodboards/:id/items', async (request, reply) => {
    const { id } = idParam.parse(request.params);
    const body = z
      .object({ itemId: z.string().min(1), note: z.string().optional() })
      .parse(request.body);
    addItemToBoard(ctx, id, body.itemId, body.note);
    return reply.code(201).send({ ok: true });
  });
  app.patch('/api/moodboards/:id/items/:itemId', async (request) => {
    const { id, itemId } = z.object({ id: z.string(), itemId: z.string() }).parse(request.params);
    const { note } = z.object({ note: z.string().max(4000) }).parse(request.body);
    return setBoardItemNote(ctx, id, itemId, note);
  });
  app.delete('/api/moodboards/:id/items/:itemId', async (request, reply) => {
    const { id, itemId } = z.object({ id: z.string(), itemId: z.string() }).parse(request.params);
    removeItemFromBoard(ctx, id, itemId);
    return reply.code(204).send();
  });
  app.post('/api/moodboards/:id/reorder', async (request) => {
    const { id } = idParam.parse(request.params);
    const { itemIds } = z.object({ itemIds: z.array(z.string()) }).parse(request.body);
    reorderBoard(ctx, id, itemIds);
    return { ok: true };
  });

  app.get('/api/items/:id/usage', async (request) =>
    getUsageHistory(ctx, idParam.parse(request.params).id),
  );
  app.patch('/api/usage/:id', async (request) => {
    const { id } = idParam.parse(request.params);
    const { outcome } = z
      .object({ outcome: z.enum(['good', 'bad', 'unknown']) })
      .parse(request.body);
    if (!getUsageById(ctx.db, id))
      throw new AppError('NOT_FOUND', 404, `Usage entry '${id}' not found.`);
    return setUsageOutcome(ctx, id, outcome);
  });

  app.post('/api/backup', async (_request, reply) => reply.code(201).send(await createBackup(ctx)));
  app.get('/api/backup', async () => ({ backups: await listBackups(ctx) }));
  app.post('/api/backup/restore', async (request) => {
    const body = z
      .object({ path: z.string().min(1), confirmed: z.boolean().default(false) })
      .parse(request.body);
    return restoreBackup(ctx, body.path, body.confirmed);
  });
  app.post('/api/folders/:id/export', async (request) =>
    exportFolder(ctx, idParam.parse(request.params).id),
  );
  app.post('/api/moodboards/:id/export', async (request) =>
    exportMoodboard(ctx, idParam.parse(request.params).id),
  );
  app.post('/api/rescan', async () => rescanLibrary(ctx));

  app.get('/api/trash', async () => ({ entries: await listTrash(ctx) }));
  app.post('/api/trash/:kind/:id/restore', async (request) => {
    const { kind, id } = z
      .object({ kind: z.enum(['folder', 'item']), id: z.string() })
      .parse(request.params);
    if (kind === 'folder') await restoreFolder(ctx, id);
    else await restoreItem(ctx, id);
    return { ok: true };
  });
  app.delete('/api/trash/:kind/:id', async (request, reply) => {
    const { kind, id } = z
      .object({ kind: z.enum(['folder', 'item']), id: z.string() })
      .parse(request.params);
    if (kind === 'folder') await permanentDeleteFolder(ctx, id);
    else await permanentDeleteItem(ctx, id);
    return reply.code(204).send();
  });

  app.post('/api/links', async (request, reply) => {
    const { url, folderId } = z
      .object({ url: z.string().url(), folderId: z.string().min(1) })
      .parse(request.body);
    const settings = getSettings(ctx.db, ctx.config.homeDir);
    if (!settings.linksEnabled) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Link downloads are turned off in Settings. Enable them before pasting a link.',
      );
    }
    const jobId = downloadLink(ctx, queue, url, folderId);
    return reply.code(202).send({ jobId });
  });
  app.get('/api/links/downloader', async () => downloaderStatus(ctx));
  app.post('/api/links/downloader/update', async () => updateDownloader(ctx));
}
