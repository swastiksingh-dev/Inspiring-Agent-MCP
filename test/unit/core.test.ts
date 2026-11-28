import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getSettings,
  getItemById,
  listFrames,
  listItems,
  putSetting,
  rewriteItemPaths,
} from '../../src/db/repos.js';
import { createFolder, getFolderTree, renameFolder, moveFolder } from '../../src/core/folders.js';
import {
  createItem,
  listItemSummaries,
  searchItemSummaries,
  updateItem,
  getItemDetail,
} from '../../src/core/items.js';
import { getInheritedTaste, tasteTemplate } from '../../src/core/taste.js';
import { createBoard, addItemToBoard, getBoardDetail } from '../../src/core/moodboards.js';
import { logFetch, logPurpose, getUsageHistory, setUsageOutcome } from '../../src/core/usage.js';
import { tempCtx } from './support.js';

let harness: Awaited<ReturnType<typeof tempCtx>>;

beforeEach(async () => {
  harness = await tempCtx();
});

afterEach(async () => {
  await harness.cleanup();
});

describe('folders', () => {
  it('creates a real folder with the exact taste template', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Launch Videos' });
    expect(folder.path).toBe('Launch Videos');
    const file = path.join(harness.ctx.config.libraryDir, 'Launch Videos', 'taste.md');
    expect(await fs.readFile(file, 'utf8')).toBe(tasteTemplate('Launch Videos'));
    expect(getFolderTree(harness.ctx, null, 1)).toHaveLength(1);
  });

  it('supports six-level nesting, rename, move and collision errors', async () => {
    let parentId: string | null = null;
    for (let index = 0; index < 6; index += 1) {
      const folder = await createFolder(harness.ctx, { name: `Level ${index}`, parentId });
      parentId = folder.id;
    }
    expect(getFolderTree(harness.ctx, null, 10)).toHaveLength(6);
    const deepest = getFolderTree(harness.ctx, null, 10)[5];
    expect(deepest?.path).toBe('Level 0/Level 1/Level 2/Level 3/Level 4/Level 5');
    const renamed = await renameFolder(harness.ctx, deepest!.id, 'Renamed');
    expect(renamed.path).toBe('Level 0/Level 1/Level 2/Level 3/Level 4/Renamed');
    const moved = await moveFolder(harness.ctx, deepest!.id, null);
    expect(moved.path).toBe('Renamed');
    await expect(createFolder(harness.ctx, { name: 'Renamed' })).rejects.toThrow(/already exists/);
    await expect(moveFolder(harness.ctx, deepest!.id, deepest!.id)).rejects.toThrow(/itself/);
  });

  it('returns root → parent → child taste chain', async () => {
    const parent = await createFolder(harness.ctx, { name: 'Parent' });
    const child = await createFolder(harness.ctx, { name: 'Child', parentId: parent.id });
    const chain = await getInheritedTaste(harness.ctx, child.id);
    expect(chain.map((level) => level.level)).toEqual(['root', 'parent', 'child']);
    expect(chain.map((level) => level.path)).toEqual(['', 'Parent', 'Parent/Child']);
    expect(chain[0].content).toContain('# Taste:');
  });
});

describe('items', () => {
  it('writes sidecars, edits, FTS search and usage stats', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Launch Videos' });
    const item = await createItem(harness.ctx, {
      type: 'note',
      title: 'Vercel launch',
      description: 'Fast cuts and huge type',
      filePath: 'library/Launch Videos/vercel-launch.md',
      folderId: folder.id,
      analysisStatus: 'done',
    });
    await fs.writeFile(
      path.join(harness.ctx.config.homeDir, item.filePath as string),
      '# Launch\n',
      'utf8',
    );
    const sidecar = JSON.parse(
      await fs.readFile(
        path.join(harness.ctx.config.homeDir, 'library/Launch Videos/vercel-launch.item.json'),
        'utf8',
      ),
    ) as { title: string };
    expect(sidecar.title).toBe('Vercel launch');

    const found = searchItemSummaries(harness.ctx, 'huge type', { status: 'approved' });
    expect(found.items).toHaveLength(1);
    expect(listItemSummaries(harness.ctx, { folderId: folder.id }).total).toBe(1);

    await updateItem(harness.ctx, item.id, { description: 'Agent wrote this', agentWritten: true });
    const detail = await getItemDetail(harness.ctx, item.id);
    expect(detail.agentWritten).toBe(true);
    await updateItem(harness.ctx, item.id, { description: 'User edit' }, { userEdit: true });
    const afterUser = await getItemDetail(harness.ctx, item.id);
    expect(afterUser.agentWritten).toBe(false);
    expect(afterUser.description).toBe('User edit');

    logFetch(harness.ctx, item.id, 'opencode');
    logPurpose(harness.ctx, item.id, 'opencode', 'launch video for App X');
    const usage = getUsageHistory(harness.ctx, item.id);
    expect(usage.stats.total).toBe(1);
    expect(usage.rows[0].purpose).toBe('launch video for App X');
    setUsageOutcome(harness.ctx, usage.rows[0].id, 'good');
    expect(getUsageHistory(harness.ctx, item.id).stats.good).toBe(1);
  });

  it('searches tags and cross-field terms through FTS5, not the LIKE fallback', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Motion Systems' });
    await createItem(harness.ctx, {
      type: 'note',
      title: 'Vercel launch',
      description: 'Fast cuts and huge type',
      tags: ['kinetic-typography'],
      folderId: folder.id,
      filePath: 'library/Motion Systems/vercel.md',
      analysisStatus: 'done',
    });

    // Single-term, multi-word across fields, tag-only, and folder-path terms
    // all fail under the old naive `includes()` fallback (no FTS) but are
    // handled by a real FTS5 MATCH query.
    expect(searchItemSummaries(harness.ctx, 'kinetic', { status: 'approved' }).items).toHaveLength(1);
    expect(
      searchItemSummaries(harness.ctx, 'vercel kinetic', { status: 'approved' }).items,
    ).toHaveLength(1);
    expect(
      searchItemSummaries(harness.ctx, 'Motion Systems', { status: 'approved' }).items,
    ).toHaveLength(1);
  });

  it('paginates and filters items', async () => {
    for (let index = 0; index < 5; index += 1) {
      await createItem(harness.ctx, {
        type: 'image',
        title: `Image ${index}`,
        tags: index % 2 === 0 ? ['launch'] : [],
        rating: index + 1,
        filePath: `library/image-${index}.jpg`,
        analysisStatus: 'done',
      });
    }
    expect(listItems(harness.ctx.db, { limit: 2, offset: 0 })).toHaveLength(2);
    expect(listItemSummaries(harness.ctx, { tag: 'launch' }).total).toBe(3);
    expect(listItemSummaries(harness.ctx, { minRating: 4 }).total).toBe(2);
  });
});

describe('moving library paths', () => {
  it('rewrites item and key-frame paths together', async () => {
    const item = await createItem(harness.ctx, {
      type: 'note',
      title: 'Moved reference',
      filePath: 'inbox/moved.md',
      analysisStatus: 'done',
    });
    harness.ctx.db
      .prepare(
        'INSERT INTO item_frames (id, item_id, frame_index, timestamp_sec, file_path, is_scene_cut) VALUES (?, ?, 0, 0, ?, 0)',
      )
      .run(randomUUID(), item.id, 'inbox/moved.md.analysis/frames/frame-001.jpg');

    rewriteItemPaths(harness.ctx.db, 'inbox', 'library/Launch Videos', item.id);

    expect(getItemById(harness.ctx.db, item.id)?.filePath).toBe('library/Launch Videos/moved.md');
    expect(listFrames(harness.ctx.db, item.id)[0]?.filePath).toBe(
      'library/Launch Videos/moved.md.analysis/frames/frame-001.jpg',
    );
  });
});

describe('moodboards and settings', () => {
  it('creates a moodboard with ordered items and persists settings', async () => {
    const item = await createItem(harness.ctx, {
      type: 'note',
      title: 'Reference',
      filePath: 'library/reference.md',
      analysisStatus: 'done',
    });
    const board = createBoard(harness.ctx, 'Launch references');
    addItemToBoard(harness.ctx, board.id, item.id, 'opening style');
    expect(getBoardDetail(harness.ctx, board.id)).toMatchObject({ name: 'Launch references' });
    putSetting(harness.ctx.db, 'auto_approve', true);
    expect(getSettings(harness.ctx.db, harness.ctx.config.homeDir).autoApprove).toBe(true);
  });
});
