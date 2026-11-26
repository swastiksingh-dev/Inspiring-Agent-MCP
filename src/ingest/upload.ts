import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createWriteStream } from 'node:fs';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getFolderById } from '../db/repos.js';
import { atomicWriteJson, removeWithRetry, safeJoin, uniqueFilePath } from '../core/paths.js';
import { createItem, sidecarPath } from '../core/items.js';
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
    let tmp: string | null = null;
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
      const finalPath = await uniqueFilePath(safeJoin(targetDir, validation.storedName));
      await fs.rename(tmp, finalPath);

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
      const item = await createItem(ctx, {
        type: validation.type,
        title: fields.title?.trim() || path.basename(originalName, path.extname(originalName)),
        description: fields.description ?? '',
        whyILike: fields.whyILike ?? '',
        tags,
        rating,
        filePath: path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/'),
        folderId,
        sizeBytes: written,
        analysisStatus: ['note', 'link'].includes(validation.type) ? 'done' : 'pending',
        originalName,
      });
      await atomicWriteJson(safeJoin(ctx.config.homeDir, sidecarPath(item.filePath as string)), {
        id: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        whyILike: item.whyILike,
        tags: item.tags,
        rating: item.rating,
        sourceUrl: null,
        status: 'approved',
        createdBy: 'user',
        agentName: null,
        agentWritten: false,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        originalName,
      });
      if (item.analysisStatus === 'pending') await deps.enqueue(item);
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
    }
  }
  return result;
}
