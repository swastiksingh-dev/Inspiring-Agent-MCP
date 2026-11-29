import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  getFolderById,
  getSettings,
  getItemById,
  rewriteItemPaths,
  updateItemRow,
} from '../db/repos.js';
import { validateFilePath } from '../ingest/validate.js';
import {
  assertSafeUrl,
  ingestAgentLink,
  type DownloadDeps,
} from '../ingest/link-download.js';
import { AppError, type CoreContext, type Item, type ItemStatus } from '../types.js';
import { atomicWriteFile, safeJoin, slugify, uniqueFilePath } from './paths.js';
import { analysisDir, copyIntoLibrary, createItem, sidecarPath, writeSidecar } from './items.js';
import { trashItem } from './trash.js';

export interface AgentSaveInput {
  kind: 'filePath' | 'textNote' | 'url';
  title: string;
  description?: string;
  whyILike?: string;
  tags?: string[];
  rating?: number | null;
  filePath?: string;
  text?: string;
  url?: string;
  folderPath?: string;
}

function resolveTarget(ctx: CoreContext): {
  status: ItemStatus;
  folderId: string | null;
  dir: string;
} {
  const settings = getSettings(ctx.db, ctx.config.homeDir);
  if (settings.autoApprove && settings.autoApproveFolderId) {
    const folder = getFolderById(ctx.db, settings.autoApproveFolderId);
    if (folder && !folder.trashed) {
      return {
        status: 'approved',
        folderId: folder.id,
        dir: safeJoin(ctx.config.libraryDir, folder.path),
      };
    }
  }
  return { status: 'inbox', folderId: null, dir: ctx.config.inboxDir };
}

export async function saveAgentItem(
  ctx: CoreContext,
  input: AgentSaveInput,
  agentName: string,
  deps?: DownloadDeps,
): Promise<{ id: string; status: ItemStatus; folderPath: string | null; message: string }> {
  if (!input.title.trim()) {
    throw new AppError('VALIDATION_ERROR', 400, 'A title is required to save an item.');
  }
  let target = resolveTarget(ctx);
  if (input.kind === 'url') {
    // Downloaded third-party media always needs human review. The downloader
    // writes into inbox/, so the DB row must agree — never auto-approve a URL.
    target = { status: 'inbox', folderId: null, dir: ctx.config.inboxDir };
  }
  let relativePath: string | null = null;
  let sizeBytes: number | null = null;
  let type: Item['type'] = 'note';
  let sourceUrl: string | null = null;
  let analysisStatus: Item['analysisStatus'] = 'done';
  let originalName: string | null = null;

  if (input.kind === 'filePath') {
    if (!input.filePath) throw new AppError('VALIDATION_ERROR', 400, 'filePath is required.');
    // Single choke point: realpath containment (blocks traversal + escaping
    // symlinks), extension allow/block lists, size limit and magic-byte sniff.
    const checked = await validateFilePath({
      homeDir: ctx.config.homeDir,
      uploadLimitBytes: ctx.config.uploadLimitBytes,
      filePath: input.filePath,
    });
    type = checked.type;
    sizeBytes = checked.sizeBytes;
    analysisStatus = type === 'link' || type === 'note' ? 'done' : 'pending';
    const saved = await copyIntoLibrary(ctx, checked.safePath, target.dir, checked.storedName);
    relativePath = saved.relativePath;
    originalName = checked.originalName;
  } else if (input.kind === 'textNote') {
    if (!input.text) throw new AppError('VALIDATION_ERROR', 400, 'text is required.');
    const bytes = Buffer.from(input.text, 'utf8');
    if (bytes.length > 1024 * 1024) {
      throw new AppError('PAYLOAD_TOO_LARGE', 413, 'A text note cannot exceed 1 MB.');
    }
    const name = `${slugify(input.title) || 'note'}.md`;
    const file = await uniqueFilePath(safeJoin(target.dir, name));
    await atomicWriteFile(file, bytes);
    relativePath = path.relative(ctx.config.homeDir, file).split(path.sep).join('/');
    sizeBytes = bytes.length;
    type = 'note';
    originalName = name;
  } else {
    if (!input.url) throw new AppError('VALIDATION_ERROR', 400, 'url is required.');
    // assertSafeUrl gives an actionable error immediately (bad scheme,
    // credentials, literal private IP); DNS/IP checks happen in the worker.
    assertSafeUrl(input.url);
    sourceUrl = input.url;
    type = 'link';
    relativePath = null;
    analysisStatus = 'done';
  }

  const item = await createItem(ctx, {
    type,
    title: input.title,
    description: input.description,
    whyILike: input.whyILike,
    tags: input.tags,
    rating: input.rating,
    sourceUrl,
    filePath: relativePath,
    folderId: target.folderId,
    status: target.status,
    createdBy: 'agent',
    agentName,
    sizeBytes,
    analysisStatus,
    originalName,
  });

  if (target.status === 'inbox') {
    ctx.events.emit('inbox.received', { id: item.id, agentName });
  }

  if (input.kind === 'url') {
    // The item is already in the Inbox with the real client attribution.
    // link-download fills it with media in the background and re-checks every
    // redirect for SSRF; failures arrive on link.failed with a fallback.
    ingestAgentLink(ctx, deps, input.url as string, item);
  }

  const folder = target.folderId ? getFolderById(ctx.db, target.folderId) : null;
  const routing =
    target.status === 'inbox'
      ? 'Saved to the user Inbox for approval.'
      : `Saved to folder '${folder?.path ?? ''}'.`;
  return {
    id: item.id,
    status: target.status,
    folderPath: folder?.path ?? null,
    message:
      input.kind === 'url'
        ? `${routing} Downloading the link in the background. If the media cannot be fetched, upload the file instead.`
        : routing,
  };
}

export async function approveInboxItem(
  ctx: CoreContext,
  id: string,
  folderId: string,
): Promise<Item> {
  const item = getItemById(ctx.db, id);
  if (!item) throw new AppError('NOT_FOUND', 404, `Item '${id}' not found.`);
  if (item.status !== 'inbox') {
    throw new AppError('CONFLICT', 409, 'This item is already approved.');
  }
  const folder = getFolderById(ctx.db, folderId);
  if (!folder || folder.trashed) {
    throw new AppError('NOT_FOUND', 404, `Folder '${folderId}' not found.`);
  }
  const dir = safeJoin(ctx.config.libraryDir, folder.path);
  await fs.mkdir(dir, { recursive: true });

  let newRelativePath = item.filePath;
  if (item.filePath) {
    const oldFile = safeJoin(ctx.config.homeDir, item.filePath);
    const newFile = await uniqueFilePath(safeJoin(dir, path.basename(oldFile)));
    await fs.rename(oldFile, newFile);
    newRelativePath = path.relative(ctx.config.homeDir, newFile);

    const oldSidecar = safeJoin(ctx.config.homeDir, sidecarPath(item.filePath));
    const newSidecar = safeJoin(ctx.config.homeDir, sidecarPath(newRelativePath));
    if (
      await fs.stat(oldSidecar).then(
        () => true,
        () => false,
      )
    ) {
      await fs.rename(oldSidecar, newSidecar);
    }
    const oldAnalysis = safeJoin(ctx.config.homeDir, analysisDir(item.filePath));
    const newAnalysis = safeJoin(ctx.config.homeDir, analysisDir(newRelativePath));
    if (
      await fs.stat(oldAnalysis).then(
        () => true,
        () => false,
      )
    ) {
      await fs.rename(oldAnalysis, newAnalysis);
    }
  }

  // Once a human approves it, the reference belongs to the library, not to the
  // agent that proposed it — clear the agent attribution/badge.
  updateItemRow(ctx.db, id, {
    status: 'approved',
    folderId,
    filePath: newRelativePath,
    createdBy: 'user',
    agentName: null,
  });
  // Key frames and the contact sheet were analysed while the file was still in
  // the Inbox. Their stored paths must follow the file into the library.
  if (item.filePath) {
    const newDir = path.relative(ctx.config.homeDir, dir).replace(/\\/g, '/');
    ctx.db.transaction(() => rewriteItemPaths(ctx.db, 'inbox', newDir, id))();
  }
  const approved = getItemById(ctx.db, id) as Item;
  await writeSidecar(ctx, approved);
  ctx.events.emit('item.updated', { id, folderId, status: 'approved' });
  return approved;
}

export async function rejectInboxItem(ctx: CoreContext, id: string): Promise<void> {
  await trashItem(ctx, id);
  ctx.events.emit('item.deleted', { id });
}
