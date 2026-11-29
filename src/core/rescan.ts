import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  allFolders,
  insertFolder,
  insertItem,
  rebuildFts,
  replaceFrames,
  wipeIndexData,
} from '../db/repos.js';
import type { AiComment, CoreContext, Item, ItemFrame, ItemType } from '../types.js';
import { readJsonFile } from './paths.js';
import { readAnalysis, writeSidecar } from './items.js';
import { ensureTasteFile, tasteTemplate } from './taste.js';

const DATA_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.avif',
  '.mp4',
  '.m4v',
  '.mov',
  '.webm',
  '.mkv',
  '.pdf',
  '.md',
  '.txt',
]);

interface Sidecar {
  id?: string;
  type?: ItemType;
  title?: string;
  description?: string;
  whyILike?: string;
  tags?: string[];
  rating?: number | null;
  sourceUrl?: string | null;
  status?: 'approved' | 'inbox';
  createdBy?: 'user' | 'agent';
  agentName?: string | null;
  agentWritten?: boolean;
  createdAt?: string;
  updatedAt?: string;
  originalName?: string | null;
  comments?: AiComment[];
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join('/');
}

/** Home-level maintenance folders and downloaded tool binaries are never library content. */
const EXCLUDED_DIR_NAMES = new Set(['.trash', 'tools']);

async function walk(dir: string): Promise<{ dirs: string[]; files: string[] }> {
  const dirs: string[] = [];
  const files: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const hidden = entry.name.startsWith('.') && entry.name !== '.folder.json';
    if (
      hidden ||
      EXCLUDED_DIR_NAMES.has(entry.name.toLowerCase()) ||
      (entry.isDirectory() && entry.name.endsWith('.analysis'))
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      dirs.push(full);
      const nested = await walk(full);
      dirs.push(...nested.dirs);
      files.push(...nested.files);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return { dirs, files };
}

/** Rebuild index.db from files + sidecars (FR-LIB-08). */
export async function rescanLibrary(
  ctx: CoreContext,
): Promise<{ folders: number; items: number; durationMs: number }> {
  const started = Date.now();
  wipeIndexData(ctx.db);

  const pathToId = new Map<string, string>();
  const libraryTree = await walk(ctx.config.libraryDir);
  for (const dir of libraryTree.dirs) {
    const relative = toPosix(path.relative(ctx.config.libraryDir, dir));
    const segments = relative.split('/');
    const parentPath = segments.slice(0, -1).join('/');
    const now = new Date().toISOString();
    const id = (await readJsonFile<Record<string, unknown>>(path.join(dir, '.folder.json')))?.id;
    const folderId = typeof id === 'string' ? id : randomUUID();
    pathToId.set(relative, folderId);
    insertFolder(ctx.db, {
      id: folderId,
      parentId: parentPath ? (pathToId.get(parentPath) ?? null) : null,
      name: segments[segments.length - 1],
      slug: segments[segments.length - 1].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-'),
      path: relative,
      emoji: null,
      color: null,
      sortOrder: 0,
      agentCreated: false,
      trashed: false,
      createdAt: now,
      updatedAt: now,
    });
    await ensureTasteFile(dir, segments[segments.length - 1] ?? 'Folder');
  }

  let items = 0;
  const roots: Array<{ dir: string; inInbox: boolean }> = [
    { dir: ctx.config.libraryDir, inInbox: false },
    { dir: ctx.config.inboxDir, inInbox: true },
  ];
  for (const root of roots) {
    const tree = root.dir === ctx.config.libraryDir ? libraryTree : await walk(root.dir);
    for (const file of tree.files) {
      if (!file.endsWith('.item.json')) continue;
      const sidecar = await readJsonFile<Sidecar>(file);
      if (!sidecar) continue;
      const stem = path.basename(file, '.item.json');
      const dataFile = tree.files.find(
        (candidate) =>
          path.dirname(candidate) === path.dirname(file) &&
          path.basename(candidate, path.extname(candidate)) === stem &&
          DATA_EXTENSIONS.has(path.extname(candidate).toLowerCase()),
      );
      if (!dataFile) continue;
      const relativePath = toPosix(path.relative(ctx.config.homeDir, dataFile));
      const folderRelative = root.inInbox
        ? ''
        : toPosix(path.relative(ctx.config.libraryDir, path.dirname(dataFile)));
      const analysis = await readAnalysis(ctx, {
        filePath: relativePath,
      } as Item);
      const now = new Date().toISOString();
      const item: Item = {
        id: sidecar.id ?? randomUUID(),
        folderId: root.inInbox ? null : (pathToId.get(folderRelative) ?? null),
        type: sidecar.type ?? 'note',
        title: sidecar.title ?? stem,
        description: sidecar.description ?? '',
        whyILike: sidecar.whyILike ?? '',
        tags: sidecar.tags ?? [],
        rating: sidecar.rating ?? null,
        // Sidecars are the portable source of truth: never drop attribution,
        // source links or AI comments when the index is rebuilt from disk.
        sourceUrl: sidecar.sourceUrl ?? null,
        filePath: relativePath,
        status: root.inInbox ? 'inbox' : (sidecar.status ?? 'approved'),
        createdBy: sidecar.createdBy ?? (root.inInbox ? 'agent' : 'user'),
        agentName: sidecar.agentName ?? null,
        agentWritten: sidecar.agentWritten ?? false,
        sizeBytes: (await fs.stat(dataFile)).size,
        width: analysis?.width ?? null,
        height: analysis?.height ?? null,
        durationSec: analysis?.durationSec ?? null,
        dominantColors: analysis?.dominantColors ?? [],
        analysisStatus: analysis
          ? 'done'
          : ['note', 'link'].includes(sidecar.type ?? '')
            ? 'done'
            : 'pending',
        analysisError: null,
        comments: Array.isArray(sidecar.comments) ? sidecar.comments : [],
        trashed: false,
        createdAt: sidecar.createdAt ?? now,
        updatedAt: sidecar.updatedAt ?? now,
        originalName: sidecar.originalName ?? null,
      };
      insertItem(ctx.db, item);
      if (!root.inInbox && (sidecar.createdBy === 'agent' || sidecar.agentName)) {
        await writeSidecar(ctx, item);
      }

      const analysisFolder = path.join(
        path.dirname(dataFile),
        `${path.basename(dataFile)}.analysis`,
      );
      const framesFolder = path.join(analysisFolder, 'frames');
      if (
        analysis &&
        (await fs.stat(framesFolder).then(
          () => true,
          () => false,
        ))
      ) {
        const frames: ItemFrame[] = [];
        const files = (await fs.readdir(framesFolder)).sort();
        const reasons = analysis.frameReasons ?? [];
        files.forEach((frameFile, index) => {
          const reason = reasons[index];
          const timestamp = reason?.time ?? analysis.sceneTimestamps[index] ?? index;
          frames.push({
            id: randomUUID(),
            itemId: item.id,
            frameIndex: index,
            timestampSec: timestamp,
            filePath: toPosix(
              path.relative(ctx.config.homeDir, path.join(framesFolder, frameFile)),
            ),
            isSceneCut: reason
              ? reason.reason === 'cut'
              : analysis.sceneTimestamps.includes(timestamp),
          });
        });
        replaceFrames(ctx.db, item.id, frames);
      }
      items += 1;
    }
  }
  rebuildFts(ctx.db);
  ctx.events.emit('rescan.completed', { folders: pathToId.size, items });
  return { folders: pathToId.size, items, durationMs: Date.now() - started };
}

export async function ensureTasteOnRescan(ctx: CoreContext): Promise<void> {
  await ensureTasteFile(ctx.config.libraryDir, 'Library');
  for (const folder of allFolders(ctx.db)) {
    const dir = path.join(ctx.config.libraryDir, ...folder.path.split('/'));
    const file = path.join(dir, 'taste.md');
    if (
      !(await fs.stat(file).then(
        () => true,
        () => false,
      ))
    ) {
      await fs.writeFile(file, tasteTemplate(folder.name), 'utf8');
    }
  }
}
