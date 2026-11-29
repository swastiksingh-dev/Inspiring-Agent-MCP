import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AppError, type ItemType } from '../types.js';
import { realpathSafe, sanitizeFileName, slugify } from '../core/paths.js';

export const ALLOWED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'avif',
  'mp4',
  'mov',
  'webm',
  'mkv',
  'pdf',
  'md',
  'txt',
]);
export const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'com',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'msi',
  'dmg',
  'pkg',
  'app',
]);

export function extensionOf(fileName: string): string {
  const ext = fileName.includes('.') ? (fileName.split('.').pop()?.toLowerCase() ?? '') : '';
  return ext.replace(/[^a-z0-9]/g, '');
}

export function detectType(fileName: string): ItemType {
  switch (extensionOf(fileName)) {
    case 'mp4':
    case 'mov':
    case 'webm':
    case 'mkv':
      return 'video';
    case 'gif':
      return 'gif';
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'webp':
    case 'avif':
      return 'image';
    case 'pdf':
      return 'pdf';
    case 'md':
    case 'txt':
      return 'note';
    default:
      return 'link';
  }
}

/** Stored names are slugified; the original name is preserved in the sidecar. */
export function storedFileName(originalName: string): string {
  const safe = sanitizeFileName(originalName);
  const ext = extensionOf(safe);
  const stem = ext ? safe.slice(0, -(ext.length + 1)) : safe;
  const slug = slugify(stem) || 'file';
  return ext ? `${slug}.${ext}` : slug;
}

export interface FileValidation {
  fileName: string;
  sizeBytes: number;
  uploadLimitBytes: number;
  head?: Buffer | null;
}

/** Shared validation for uploads, agent file saves, and link downloads. */
export function validateFile(input: FileValidation): {
  type: ItemType;
  storedName: string;
  extension: string;
} {
  const original = sanitizeFileName(input.fileName);
  const parts = original.toLowerCase().split('.').slice(1).filter(Boolean);
  if (parts.some((part) => BLOCKED_EXTENSIONS.has(part))) {
    throw new AppError(
      'UNSUPPORTED_MEDIA',
      415,
      `'.${parts.find((part) => BLOCKED_EXTENSIONS.has(part))}' files are not supported. Upload an image, video, PDF, or note.`,
    );
  }
  const extension = extensionOf(original);
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new AppError(
      'UNSUPPORTED_MEDIA',
      415,
      `'.${extension || 'unknown'}' files are not supported. Upload an image, video, PDF, or note.`,
    );
  }
  if (input.sizeBytes > input.uploadLimitBytes) {
    throw new AppError(
      'PAYLOAD_TOO_LARGE',
      413,
      `File exceeds the ${Math.round(input.uploadLimitBytes / (1024 * 1024))} MB limit. Increase it in Settings or compress the file.`,
    );
  }
  if (input.head) sniffMagic(extension, input.head);
  return { type: detectType(original), storedName: storedFileName(original), extension };
}

/** Magic-byte agreement for images/video/PDF; rejects obvious HTML-as-jpg tricks. */
export function sniffMagic(extension: string, head: Buffer): void {
  const reject = (): never => {
    throw new AppError(
      'UNSUPPORTED_MEDIA',
      415,
      `File contents do not match its .${extension} extension. Upload a valid media file.`,
    );
  };
  if (head.length < 4) reject();
  const startsWith = (bytes: number[]): boolean =>
    bytes.every((byte, index) => head[index] === byte);
  switch (extension) {
    case 'jpg':
    case 'jpeg':
      if (!startsWith([0xff, 0xd8, 0xff])) reject();
      break;
    case 'png':
      if (!startsWith([0x89, 0x50, 0x4e, 0x47])) reject();
      break;
    case 'gif':
      if (!startsWith([0x47, 0x49, 0x46])) reject();
      break;
    case 'webp':
      if (!startsWith([0x52, 0x49, 0x46, 0x46]) || head.toString('ascii', 8, 12) !== 'WEBP')
        reject();
      break;
    case 'avif':
      if (
        head.toString('ascii', 4, 8) !== 'ftyp' ||
        !head.toString('ascii', 8, 12).includes('avif')
      )
        reject();
      break;
    case 'pdf':
      if (!startsWith([0x25, 0x50, 0x44, 0x46])) reject();
      break;
    case 'mp4':
    case 'mov':
      if (head.toString('ascii', 4, 8) !== 'ftyp') reject();
      break;
    case 'webm':
    case 'mkv':
      if (!startsWith([0x1a, 0x45, 0xdf, 0xa3])) reject();
      break;
    default:
      break;
  }
}

export interface PathValidationInput {
  homeDir: string;
  uploadLimitBytes: number;
  filePath: string;
}

/**
 * Validate an agent-supplied file path before it enters the library.
 *
 * This is the single choke point for `save_item({ kind: 'filePath' })`:
 * realpath containment rejects `../` traversal and symlinks that escape the
 * library, then `validateFile()` applies the extension allowlist, executable
 * blocklist, size limit and magic-byte sniff. Errors are deliberately generic
 * — the attempted absolute path is never echoed back to the caller.
 */
export async function validateFilePath(input: PathValidationInput): Promise<{
  type: ItemType;
  storedName: string;
  extension: string;
  safePath: string;
  sizeBytes: number;
  originalName: string;
}> {
  const safePath = await realpathSafe(input.homeDir, input.filePath);
  const stat = await fs.stat(safePath);
  if (!stat.isFile()) {
    throw new AppError('VALIDATION_ERROR', 400, 'That path is not a file.');
  }
  const handle = await fs.open(safePath, 'r');
  const head = Buffer.alloc(32);
  await handle.read(head, 0, 32, 0);
  await handle.close();
  const originalName = path.basename(safePath);
  const validation = validateFile({
    fileName: originalName,
    sizeBytes: stat.size,
    uploadLimitBytes: input.uploadLimitBytes,
    head,
  });
  return {
    ...validation,
    safePath,
    sizeBytes: stat.size,
    originalName,
  };
}
