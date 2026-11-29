import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { finished } from 'node:stream/promises';
import * as archiverModule from 'archiver';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness.js';

const fixtures = path.dirname(fileURLToPath(import.meta.url)).replace(/integration$/, 'fixtures');

// Fresh home/DB/server for every test; helpers create whatever state a test needs.
let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(async () => {
  if (h) await h.close();
});

async function api(pathname: string, init?: RequestInit): Promise<Response> {
  return fetch(`${h.url}${pathname}`, init);
}

async function jsonApi<T>(pathname: string, init?: RequestInit): Promise<T> {
  const response = await api(pathname, init);
  expect(response.status).toBeLessThan(400);
  return (await response.json()) as T;
}

function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function makeFolder(name = 'Launch Videos'): Promise<string> {
  const folder = await jsonApi<{ id: string; path: string }>('/api/folders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  expect(folder.path).toBe(name);
  expect(await fs.stat(path.join(h.config.libraryDir, name, 'taste.md'))).toBeDefined();
  return folder.id;
}

async function upload(
  folderId: string,
  fileName: string,
): Promise<{ items: Array<{ id: string }>; errors: Array<{ code: string }> }> {
  const form = new FormData();
  form.append('folderId', folderId);
  form.append('files[]', new Blob([await fs.readFile(path.join(fixtures, fileName))]), fileName);
  const response = await api('/api/upload', { method: 'POST', body: form });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    items: Array<{ id: string }>;
    errors: Array<{ code: string }>;
  };
}

async function makeVideo(): Promise<{ folderId: string; videoId: string }> {
  const folderId = await makeFolder();
  const uploaded = await upload(folderId, 'sample.mp4');
  expect(uploaded.errors).toEqual([]);
  expect(uploaded.items).toHaveLength(1);
  return { folderId, videoId: uploaded.items[0]!.id };
}

describe('REST API', () => {
  it('starts on loopback only and serves health + placeholder page', async () => {
    const address = h.app.server.address() as AddressInfo;
    expect(address.address).toBe('127.0.0.1');
    const health = await jsonApi<{ ok: boolean; port: number; homeDir: string }>('/api/health');
    expect(health).toMatchObject({ ok: true, port: address.port, homeDir: h.homeDir });
    const page = await api('/');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Give your AI agent taste.');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('does the full folder, taste, upload, analysis, search flow', async () => {
    const folderId = await makeFolder();
    const taste = await jsonApi<{ content: string }>(`/api/folders/${folderId}/taste`);
    expect(taste.content).toContain('## What I like here');
    const written = await jsonApi<{ content: string }>(`/api/folders/${folderId}/taste`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: '# My taste\nfast cuts' }),
    });
    expect(written.content).toContain('fast cuts');

    const uploaded = await upload(folderId, 'sample.mp4');
    const videoId = uploaded.items[0]!.id;
    const pending = await jsonApi<{ items: Array<{ analysisStatus: string }> }>('/api/items');
    expect(['pending', 'running', 'done']).toContain(pending.items[0]?.analysisStatus);
    await h.deps.queue.waitForIdle(30_000);

    const detail = await jsonApi<{
      analysisStatus: string;
      dominantColors: string[];
      frames: Array<{ filePath: string; isSceneCut: boolean }>;
      contactSheetPath: string;
      filePath: string;
      usage: { total: number };
    }>(`/api/items/${videoId}`);
    expect(detail.analysisStatus).toBe('done');
    expect(detail.dominantColors.length).toBeGreaterThan(0);
    expect(detail.frames.length).toBeGreaterThanOrEqual(1);
    expect(await fs.stat(detail.contactSheetPath)).toBeDefined();
    expect(await fs.stat(detail.filePath)).toBeDefined();
    expect(detail.frames.some((frame) => frame.isSceneCut)).toBe(true);

    const analysisFile = path.join(
      h.homeDir,
      `library/Launch Videos/sample.mp4.analysis/analysis.json`,
    );
    const analysis = JSON.parse(await fs.readFile(analysisFile, 'utf8')) as { fps: number };
    expect(analysis.fps).toBeGreaterThan(0);

    const search = await jsonApi<{ items: Array<{ id: string }>; total: number }>(
      '/api/search?q=sample',
    );
    expect(search.items.some((item) => item.id === videoId)).toBe(true);
  });

  it('handles moodboards, usage feedback, trash/restore, backup and rescan', async () => {
    const { folderId, videoId } = await makeVideo();
    const board = await jsonApi<{ id: string }>('/api/moodboards', postJson({ name: 'Board' }));
    await api(`/api/moodboards/${board.id}/items`, postJson({ itemId: videoId, note: 'hero' }));
    const boardDetail = await jsonApi<{ items: unknown[] }>(`/api/moodboards/${board.id}`);
    expect(boardDetail.items).toHaveLength(1);

    await h.client.callTool({ name: 'get_item', arguments: { itemId: videoId } });
    const usage = await jsonApi<{ rows: Array<{ id: string }> }>(`/api/items/${videoId}/usage`);
    expect(usage.rows.length).toBeGreaterThan(0);
    await api(`/api/usage/${usage.rows[0]!.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ outcome: 'good' }),
    });
    const stats = await jsonApi<{ stats: { good: number } }>(`/api/items/${videoId}/usage`);
    expect(stats.stats.good).toBe(1);

    const backup = await jsonApi<{ path: string; sizeBytes: number }>('/api/backup', {
      method: 'POST',
    });
    expect(backup.sizeBytes).toBeGreaterThan(0);
    const backups = await jsonApi<{ backups: unknown[] }>('/api/backup');
    expect(backups.backups.length).toBe(1);
    const restored = await jsonApi<{ ok: boolean; items: number }>(
      '/api/backup/restore',
      postJson({
        path: backup.path,
        confirmed: true,
      }),
    );
    expect(restored.ok).toBe(true);
    expect(restored.items).toBeGreaterThan(0);

    const rescan = await jsonApi<{ folders: number; items: number }>('/api/rescan', {
      method: 'POST',
    });
    expect(rescan.folders).toBeGreaterThanOrEqual(1);
    expect(rescan.items).toBeGreaterThanOrEqual(1);

    const folderExport = await jsonApi<{ path: string }>(`/api/folders/${folderId}/export`, {
      method: 'POST',
    });
    expect(folderExport.path).toMatch(/\.zip$/);
    const boardExport = await jsonApi<{ path: string }>(`/api/moodboards/${board.id}/export`, {
      method: 'POST',
    });
    expect(boardExport.path).toMatch(/\.zip$/);

    const pane = await jsonApi<{ id: string }>('/api/folders', postJson({ name: 'To trash' }));
    await api(`/api/folders/${pane.id}`, { method: 'DELETE' });
    const trashed = await jsonApi<{ entries: Array<{ kind: string }> }>('/api/trash');
    expect(trashed.entries.some((entry) => entry.kind === 'folder')).toBe(true);
    await api(`/api/trash/folder/${pane.id}/restore`, { method: 'POST' });
    const restoredFolder = await jsonApi<{ folders: Array<{ id: string }> }>(
      '/api/folders?depth=1',
    );
    expect(restoredFolder.folders.some((folder) => folder.id === pane.id)).toBe(true);
  });

  it('streams SSE events for mutations', async () => {
    const stream = await api('/api/events');
    const reader = stream.body!.getReader();
    await jsonApi<{ id: string }>('/api/folders', postJson({ name: 'SSE folder' }));
    const deadline = Date.now() + 4000;
    let payload = '';
    while (Date.now() < deadline && !payload.includes('folder.changed')) {
      const { value, done } = await Promise.race([
        reader.read(),
        new Promise<{ value: undefined; done: boolean }>((resolve) =>
          setTimeout(() => resolve({ value: undefined, done: false }), 500),
        ),
      ]);
      if (done) break;
      if (value) payload += new TextDecoder().decode(value);
    }
    await reader.cancel();
    expect(payload).toContain('folder.changed');
  });
});

describe('security suite', () => {
  it('rejects hostile Host and Origin headers', async () => {
    const evilHost = await h.app.inject({ url: '/api/health', headers: { host: 'evil.com' } });
    expect(evilHost.statusCode).toBe(403);
    const evilOrigin = await h.app.inject({
      url: '/api/health',
      headers: { host: '127.0.0.1:4747', origin: 'https://evil.com' },
    });
    expect(evilOrigin.statusCode).toBe(403);
    const legit = await h.app.inject({ url: '/api/health', headers: { host: 'localhost:4747' } });
    expect(legit.statusCode).toBe(200);
  });

  it('blocks traversal, executables and HTML-as-jpg', async () => {
    const folderId = await makeFolder('Security');
    const traversal = await h.app.inject({ url: '/files/..%2f..%2fetc%2fpasswd' });
    expect([400, 403, 404]).toContain(traversal.statusCode);
    const form = new FormData();
    form.append('folderId', folderId);
    form.append(
      'files[]',
      new Blob([await fs.readFile(path.join(fixtures, 'fake.jpg'))]),
      'fake.jpg',
    );
    const response = await api('/api/upload', { method: 'POST', body: form });
    const result = (await response.json()) as { errors: Array<{ code: string }> };
    expect(result.errors[0]?.code).toBe('UNSUPPORTED_MEDIA');
    await expect(upload(folderId, 'sample.md')).resolves.toMatchObject({ errors: [] });
  });

  it('stores taste.md as inert text and sets CSP on HTML', async () => {
    const folderId = await makeFolder('Markdown');
    const content = '# Taste: test\n<script>alert(1)</script>';
    await jsonApi(`/api/folders/${folderId}/taste`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const stored = await jsonApi<{ content: string }>(`/api/folders/${folderId}/taste`);
    expect(stored.content).toBe(content);
    const page = await api('/');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
    // Consume the body: an unconsumed undici response keeps the connection open
    // and makes app.close() hang in afterEach.
    await page.text();
  });

  it('rejects zip-slip restore entries', async () => {
    const zipName = 'slip.zip';
    const target = path.join(h.config.backupsDir, zipName);
    const output = await fs.open(target, 'w');
    const stream = output.createWriteStream();
    const archive = new archiverModule.ZipArchive();
    archive.pipe(stream);
    archive.append('evil', { name: '../../evil.txt' });
    await archive.finalize();
    await finished(stream);
    const response = await api(
      '/api/backup/restore',
      postJson({ path: `backups/${zipName}`, confirmed: true }),
    );
    expect(response.status).toBe(400);
    expect(
      await fs.stat(path.resolve(h.homeDir, '..', 'evil.txt')).then(
        () => true,
        () => false,
      ),
    ).toBe(false);
  });

  it('enforces the configured upload size limit', async () => {
    const small = await createHarness({ uploadLimitBytes: 1024 });
    try {
      const created = await fetch(`${small.url}/api/folders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Small limit' }),
      }).then((r) => r.json() as Promise<{ id: string }>);
      const form = new FormData();
      form.append('folderId', created.id);
      form.append(
        'files[]',
        new Blob([await fs.readFile(path.join(fixtures, 'sample.mp4'))]),
        'sample.mp4',
      );
      const response = await fetch(`${small.url}/api/upload`, { method: 'POST', body: form });
      const result = (await response.json()) as {
        errors?: Array<{ code: string }>;
        error?: { code: string };
      };
      expect(result.errors?.[0]?.code ?? result.error?.code).toBe('PAYLOAD_TOO_LARGE');
    } finally {
      await small.close();
    }
  });
});
