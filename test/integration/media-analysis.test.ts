import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readAnalysis } from '../../src/core/items.js';
import { createHarness, type Harness } from './harness.js';

const fixtures = path.dirname(fileURLToPath(import.meta.url)).replace(/integration$/, 'fixtures');

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(async () => {
  sharp.cache(false);
  if (h) await h.close();
});

async function makeFolder(name: string): Promise<string> {
  const response = await fetch(`${h.url}/api/folders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function upload(folderId: string, name: string): Promise<string> {
  const form = new FormData();
  form.append('folderId', folderId);
  form.append('files[]', new Blob([await fs.readFile(path.join(fixtures, name))]), name);
  const response = await fetch(`${h.url}/api/upload`, { method: 'POST', body: form });
  expect(response.status).toBe(201);
  const result = (await response.json()) as { items: Array<{ id: string }>; errors: unknown[] };
  expect(result.errors).toEqual([]);
  return result.items[0]!.id;
}

async function detail(id: string): Promise<Record<string, unknown>> {
  return (await (await fetch(`${h.url}/api/items/${id}`)).json()) as Record<string, unknown>;
}

function relativePath(item: Record<string, unknown>): string {
  return path.relative(h.homeDir, String(item.filePath)).split(path.sep).join('/');
}

describe('media fixtures and analysis caching', () => {
  it('analyses a real 3-frame GIF', async () => {
    const folderId = await makeFolder('Gifs');
    const id = await upload(folderId, 'sample.gif');
    await h.deps.queue.waitForIdle(20_000);
    const item = await detail(id);
    expect(item.type).toBe('gif');
    expect(item.analysisStatus).toBe('done');
    expect(item.width).toBe(64);
    expect(item.height).toBe(64);
    expect((item.dominantColors as unknown[]).length).toBeGreaterThan(0);
    const analysis = await readAnalysis(h.ctx, { filePath: relativePath(item) });
    expect(analysis?.dominantColors?.length).toBeGreaterThan(0);
    expect(await fs.stat(path.join(h.homeDir, `${relativePath(item)}.analysis`, 'thumb.jpg'))).toBeDefined();
  });

  it('reads the PDF page count and records best-effort preview status', async () => {
    const folderId = await makeFolder('Documents');
    const id = await upload(folderId, 'sample.pdf');
    await h.deps.queue.waitForIdle(60_000);
    const item = await detail(id);
    expect(item.analysisStatus).toBe('done');
    const analysis = await readAnalysis(h.ctx, { filePath: relativePath(item) });
    expect(analysis?.pageCount).toBe(2);

    const thumb = path.join(h.homeDir, `${relativePath(item)}.analysis`, 'thumb.jpg');
    const hasThumb = await fs.stat(thumb).then(() => true, () => false);
    if (hasThumb) {
      expect((await sharp(thumb).metadata()).format).toBe('jpeg');
    } else {
      // @napi-rs/canvas is not installed here, so preview is explicitly skipped.
      expect(analysis?.pdfThumbError).toBeTruthy();
    }
  }, 90_000);

  it('keeps a corrupt video saved with a failed analysis, then accepts a retry', async () => {
    const folderId = await makeFolder('Broken');
    const id = await upload(folderId, 'corrupt.mp4');
    await h.deps.queue.waitForIdle(55_000);
    const failed = await detail(id);
    expect(failed.analysisStatus).toBe('failed');
    expect(failed.analysisError).toBeTruthy();
    expect(await fs.stat(String(failed.filePath))).toBeDefined();

    const response = await fetch(`${h.url}/api/items/${id}/retry-analysis`, { method: 'POST' });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { jobId: string };
    expect(body.jobId).toBeTruthy();
    const pending = await detail(id);
    expect(['pending', 'running']).toContain(pending.analysisStatus);
  }, 90_000);

  it('serves cached thumbnails and regenerates artefacts on retry', async () => {
    const folderId = await makeFolder('Cache');
    const id = await upload(folderId, 'sample.mp4');
    await h.deps.queue.waitForIdle(30_000);
    const item = await detail(id);
    const analysisDir = path.join(h.homeDir, `${relativePath(item)}.analysis`);
    const thumb = path.join(analysisDir, 'thumb.jpg');
    const analysisJson = path.join(analysisDir, 'analysis.json');
    expect((await fs.stat(thumb)).size).toBeGreaterThan(100);
    expect((await fs.stat(analysisJson)).size).toBeGreaterThan(10);

    const first = await h.client.callTool({ name: 'get_item_image', arguments: { itemId: id } });
    const firstData = (first.content as Array<{ type: string; data?: string }>).find(
      (entry) => entry.type === 'image',
    )?.data;
    const second = await h.client.callTool({ name: 'get_item_image', arguments: { itemId: id } });
    const secondData = (second.content as Array<{ type: string; data?: string }>).find(
      (entry) => entry.type === 'image',
    )?.data;
    expect(firstData).toBeTruthy();
    expect(secondData).toBe(firstData);
    const afterRead = await fs.stat(analysisJson);
    expect(afterRead.mtimeMs).toBe((await fs.stat(analysisJson)).mtimeMs);

    // Delete only regenerable caches; the original media and sidecar stay.
    await fs.rm(thumb);
    await fs.rm(analysisJson);
    const retry = await fetch(`${h.url}/api/items/${id}/retry-analysis`, { method: 'POST' });
    expect(retry.status).toBe(200);
    await h.deps.queue.waitForIdle(30_000);
    const regenerated = await detail(id);
    expect(regenerated.analysisStatus).toBe('done');
    expect((await fs.stat(thumb)).size).toBeGreaterThan(100);
    expect((await readAnalysis(h.ctx, { filePath: relativePath(item) }))?.fps).toBeGreaterThan(0);
  });
});
