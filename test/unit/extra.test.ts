import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// URL agent saves start a real background download in production. In this unit
// harness there is no yt-dlp binary and no network, so the downloader is a stub:
// an unawaited task must never outlive the temp library and break cleanup.
vi.mock('../../src/ingest/link-download.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ingest/link-download.js')>();
  return { ...actual, ingestAgentLink: vi.fn(() => 'unit-test-job') };
});
import { getFolderById, getItemById, putSetting } from '../../src/db/repos.js';
import { createFolder, getBreadcrumbs, moveFolder, setFolderMeta } from '../../src/core/folders.js';
import { createItem } from '../../src/core/items.js';
import { approveInboxItem, saveAgentItem } from '../../src/core/inbox.js';
import { realpathSafe } from '../../src/core/paths.js';
import {
  addItemToBoard,
  createBoard,
  deleteBoardById,
  getBoardDetail,
  getBoards,
  removeItemFromBoard,
  renameBoard,
  reorderBoard,
} from '../../src/core/moodboards.js';
import {
  listTrash,
  permanentDeleteFolder,
  permanentDeleteItem,
  restoreFolder,
  restoreItem,
  trashFolder,
  trashItem,
} from '../../src/core/trash.js';
import { tempCtx } from './support.js';

let harness: Awaited<ReturnType<typeof tempCtx>>;

beforeEach(async () => {
  harness = await tempCtx();
});
afterEach(async () => {
  await harness.cleanup();
});

describe('trash and restore', () => {
  it('trashes, restores and permanently deletes an item with its file', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Videos' });
    const relative = 'library/Videos/clip.mp4';
    await fs.writeFile(path.join(harness.ctx.config.homeDir, relative), 'media');
    const item = await createItem(harness.ctx, {
      type: 'video',
      title: 'clip',
      filePath: relative,
      folderId: folder.id,
      analysisStatus: 'pending',
    });
    await trashItem(harness.ctx, item.id);
    expect(getItemById(harness.ctx.db, item.id)?.trashed).toBe(true);
    expect(
      await fs.stat(path.join(harness.ctx.config.homeDir, relative)).then(
        () => true,
        () => false,
      ),
    ).toBe(false);
    expect((await listTrash(harness.ctx)).some((entry) => entry.id === item.id)).toBe(true);
    await restoreItem(harness.ctx, item.id);
    expect(getItemById(harness.ctx.db, item.id)?.trashed).toBe(false);
    expect(await fs.stat(path.join(harness.ctx.config.homeDir, relative))).toBeDefined();
    await trashItem(harness.ctx, item.id);
    await permanentDeleteItem(harness.ctx, item.id);
    expect(getItemById(harness.ctx.db, item.id)).toBeNull();
  });

  it('trashes and restores a folder with descendants', async () => {
    const parent = await createFolder(harness.ctx, { name: 'Parent' });
    const child = await createFolder(harness.ctx, { name: 'Child', parentId: parent.id });
    await trashFolder(harness.ctx, parent.id);
    expect(getFolderById(harness.ctx.db, child.id)?.trashed).toBe(true);
    await restoreFolder(harness.ctx, parent.id);
    expect(getFolderById(harness.ctx.db, child.id)?.trashed).toBe(false);
    await trashFolder(harness.ctx, parent.id);
    await permanentDeleteFolder(harness.ctx, parent.id);
    expect(getFolderById(harness.ctx.db, child.id)).toBeNull();
  });
});

describe('inbox and agent saves', () => {
  it('saves file paths, text notes and URLs into the Inbox', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Source' });
    const source = path.join(harness.ctx.config.libraryDir, 'Source', 'existing.jpg');
    await fs.writeFile(source, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    const fromFile = await saveAgentItem(
      harness.ctx,
      { kind: 'filePath', title: 'Saved image', filePath: source },
      'opencode',
    );
    expect(fromFile.status).toBe('inbox');
    const fromText = await saveAgentItem(
      harness.ctx,
      { kind: 'textNote', title: 'Saved note', text: 'hello' },
      'opencode',
    );
    expect(fromText.status).toBe('inbox');
    const fromUrl = await saveAgentItem(
      harness.ctx,
      { kind: 'url', title: 'Saved link', url: 'https://example.com/video' },
      'opencode',
    );
    expect(fromUrl.status).toBe('inbox');
    const savedUrlRow = getItemById(harness.ctx.db, fromUrl.id);
    expect(savedUrlRow?.type).toBe('link');
    expect(savedUrlRow?.createdBy).toBe('agent');
    expect(savedUrlRow?.agentName).toBe('opencode');

    const approved = await approveInboxItem(harness.ctx, fromText.id, folder.id);
    expect(approved.status).toBe('approved');
    expect(approved.folderId).toBe(folder.id);
  });

  it('auto-approves into the configured folder when enabled', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Auto' });
    putSetting(harness.ctx.db, 'auto_approve', true);
    putSetting(harness.ctx.db, 'auto_approve_folder_id', folder.id);
    const saved = await saveAgentItem(
      harness.ctx,
      { kind: 'textNote', title: 'Auto note', text: 'auto' },
      'opencode',
    );
    expect(saved.status).toBe('approved');
    expect(saved.folderPath).toBe('Auto');
  });
});

describe('moodboards and folder metadata', () => {
  it('renames, reorders and deletes boards without deleting items', async () => {
    const first = await createItem(harness.ctx, {
      type: 'note',
      title: 'One',
      filePath: null,
      analysisStatus: 'done',
    });
    const second = await createItem(harness.ctx, {
      type: 'note',
      title: 'Two',
      filePath: null,
      analysisStatus: 'done',
    });
    const board = createBoard(harness.ctx, 'Board');
    addItemToBoard(harness.ctx, board.id, first.id);
    addItemToBoard(harness.ctx, board.id, second.id);
    expect(() => addItemToBoard(harness.ctx, board.id, first.id)).toThrow(
      /already on this moodboard/,
    );
    reorderBoard(harness.ctx, board.id, [second.id, first.id]);
    expect(getBoardDetail(harness.ctx, board.id)).toMatchObject({ name: 'Board' });
    expect(getBoards(harness.ctx)).toHaveLength(1);
    renameBoard(harness.ctx, board.id, { name: 'Renamed' });
    removeItemFromBoard(harness.ctx, board.id, first.id);
    deleteBoardById(harness.ctx, board.id);
    expect(getBoards(harness.ctx)).toHaveLength(0);
    expect(getItemById(harness.ctx.db, second.id)).not.toBeNull();
  });

  it('stores emoji/colour and returns breadcrumbs', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Root' });
    const child = await createFolder(harness.ctx, { name: 'Child', parentId: folder.id });
    const updated = setFolderMeta(harness.ctx, child.id, {
      emoji: '🎬',
      color: '#E8805F',
      sortOrder: 2,
    });
    expect(updated.emoji).toBe('🎬');
    const crumbs = getBreadcrumbs(harness.ctx, child);
    expect(crumbs.map((crumb) => crumb.name)).toEqual(['Library', 'Root', 'Child']);
    await expect(moveFolder(harness.ctx, folder.id, child.id)).rejects.toThrow(/subtree/);
    expect(
      await realpathSafe(
        harness.ctx.config.homeDir,
        path.join(harness.ctx.config.homeDir, 'library'),
      ),
    ).toBe(harness.ctx.config.libraryDir);
  });
});
