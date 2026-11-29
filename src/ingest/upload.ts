import { promises as fs, createWriteStream } from 'node:fs';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getFolderById } from '../db/repos.js';
import { removeWithRetry, safeJoin, uniqueFilePath } from '../core/paths.js';
import { analysisDir, createItem, sidecarPath, writeSidecar } from '../core/items.js';
import { permanentDeleteItem } from '../core/trash.js';
import { AppError, type CoreContext, type Item } from '../types.js';
import { validateFile } from './validate.js';

interface UploadPart {
  type: 'field' | 'file';
  fieldname: string;
  filename?: string;
  value?: unknown;
  file?: Readable;
}

export interface UploadError {
  filename: string;
  code: string;
  message: string;
}

export interface UploadResult {
  items: Item[];
  errors: UploadError[];
}

export interface UploadDeps {
  enqueue: (item: Item) => Promise<{ jobId: string }>;
}

function fieldString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'value' in value) {
    const inner = (value as { value: unknown }).value;
    return typeof inner === 'string' ? inner : undefined;
  }
  return undefined;
}

/**
 * Remove every artefact of an item whose ingest failed part-way through.
 * `permanentDeleteItem()` only removes the DB row (and a trash entry, if any),
 * so the on-disk file, sidecar and analysis cache must be removed explicitly.
 */
async function cleanupFailedUpload(ctx: CoreContext, itemId: string, filePath: string | null) {
  if (filePath) {
    await removeWithRetry(safeJoin(ctx.config.homeDir, filePath));
    await removeWithRetry(safeJoin(ctx.config.homeDir, sidecarPath(filePath)));
    await removeWithRetry(safeJoin(ctx.config.homeDir, analysisDir(filePath)), true);
  }
  await permanentDeleteItem(ctx, itemId);
}

/** Streaming multipart ingest with per-file results (FR-INGEST-01…05). */
export async function handleUpload(
  ctx: CoreContext,
  deps: UploadDeps,
  parts: AsyncIterable<UploadPart>,
  fallbackFolderId?: string,
): Promise<UploadResult> {
  const result: UploadResult = { items: [], errors: [] };
  const fields: Record<string, string> = {};
  let folderId: string | undefined = fallbackFolderId;

  for await (const part of parts) {
    if (part.type === 'field') {
      const value = fieldString(part.value);
      if (value !== undefined) fields[part.fieldname] = value;
      if (part.fieldname === 'folderId' && value) folderId = value;
      continue;
    }
    const originalName = part.filename ?? 'upload';
    // Every path is tracked so an error at *any* stage can roll the file back.
    let tmp: string | null = null;
    let finalPath: string | null = null;
    let relativePath: string | null = null;
    let createdItemId: string | null = null;
    try {
      if (!folderId) {
        throw new AppError('VALIDATION_ERROR', 400, 'folderId is required for uploads.');
      }
      const folder = getFolderById(ctx.db, folderId);
      if (!folder || folder.trashed) {
        throw new AppError('NOT_FOUND', 404, `Folder '${folderId}' not found.`);
      }
      const targetDir = safeJoin(ctx.config.libraryDir, folder.path);
      await fs.mkdir(targetDir, { recursive: true });
      tmp = safeJoin(
        targetDir,
        `.upload-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`,
      );
      let written = 0;
      if (!part.file) throw new AppError('VALIDATION_ERROR', 400, 'Empty file part.');
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          written += chunk.length;
          if (written > ctx.config.uploadLimitBytes) {
            callback(
              new AppError(
                'PAYLOAD_TOO_LARGE',
                413,
                `File exceeds the ${Math.round(ctx.config.uploadLimitBytes / (1024 * 1024))} MB limit.`,
              ),
            );
            return;
          }
          callback(null, chunk);
        },
      });
      await pipeline(part.file, counter, createWriteStream(tmp));
      const handle = await fs.open(tmp, 'r');
      const head = Buffer.alloc(32);
      await handle.read(head, 0, 32, 0);
      await handle.close();
      const validation = validateFile({
        fileName: originalName,
        sizeBytes: written,
        uploadLimitBytes: ctx.config.uploadLimitBytes,
        head,
      });

      // Validate metadata *before* the atomic rename so an invalid tag/rating
      // cannot strand a renamed file with no DB row.
      let tags: string[] = [];
      if (fields.tags) {
        try {
          const parsed: unknown = JSON.parse(fields.tags);
          if (Array.isArray(parsed))
            tags = parsed.filter((tag): tag is string => typeof tag === 'string');
        } catch {
          throw new AppError('VALIDATION_ERROR', 400, 'tags must be a JSON array of strings.');
        }
      }
      const rating = fields.rating ? Number(fields.rating) : null;
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
        throw new AppError('VALIDATION_ERROR', 400, 'rating must be an integer from 1 to 5.');
      }

      finalPath = await uniqueFilePath(safeJoin(targetDir, validation.storedName));
      await fs.rename(tmp, finalPath);
      tmp = null; // ownership transferred to finalPath
      relativePath = path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/');

      // createItem() delegates to writeSidecar(), so SQLite and item.json
      // always agree. Dashboard uploads are user-created by default.
      const item = await createItem(ctx, {
        type: validation.type,
        title: fields.title?.trim() || path.basename(originalName, path.extname(originalName)),
        description: fields.description ?? '',
        whyILike: fields.whyILike ?? '',
        tags,
        rating,
        filePath: relativePath,
        folderId,
        sizeBytes: written,
        analysisStatus: ['note', 'link'].includes(validation.type) ? 'done' : 'pending',
        originalName,
        createdBy: 'user',
      });
      createdItemId = item.id;

      if (item.analysisStatus === 'pending') {
        await deps.enqueue(item);
      } else {
        // Notes/links have no analysis pass; keep the sidecar in sync with the
        // final row (createItem already wrote it, this is a cheap idempotent
        // refresh that also covers any row changes made above).
        await writeSidecar(ctx, item, originalName);
      }
      result.items.push(item);
    } catch (error) {
      const appError =
        error instanceof AppError
          ? error
          : new AppError(
              'INTERNAL',
              500,
              'Could not save this file. Your other files are unaffected.',
            );
      result.errors.push({
        filename: originalName,
        code: appError.code,
        message: appError.message,
      });
      // A file part must be drained even when validation fails before pipeline():
      // @fastify/multipart cannot end the iterator otherwise, hanging the request.
      part.file?.resume();
      if (tmp) await removeWithRetry(tmp);
      if (createdItemId) {
        // A failed enqueue (or a later failure) must never leave an item with
        // no analysis job behind — roll back the file and the DB row together.
        await cleanupFailedUpload(ctx, createdItemId, relativePath ?? finalPath);
      } else if (finalPath) {
        await removeWithRetry(finalPath);
        await removeWithRetry(safeJoin(ctx.config.homeDir, sidecarPath(finalPath)));
      }
    }
  }
  return result;
}
