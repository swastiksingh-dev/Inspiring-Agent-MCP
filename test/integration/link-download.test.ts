import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness, type Harness } from './harness.js';

const fixtures = path.dirname(fileURLToPath(import.meta.url)).replace(/integration$/, 'fixtures');
const realFetch = globalThis.fetch;

// All network is mocked. DNS resolves test hosts to a public IP so the SSRF
// guard runs, and no request ever leaves the test process.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async (hostname: string) => [
    { address: String(hostname).includes('public.example') ? '8.8.8.8' : '1.1.1.1' },
  ]),
}));

let h: Harness;
let emit: ReturnType<typeof vi.spyOn>;
let fetchCalls: string[];

let posterBytes: Buffer;

beforeEach(async () => {
  h = await createHarness();
  posterBytes = await fs.readFile(path.join(fixtures, 'sample.jpg'));
  fetchCalls = [];
  emit = vi.spyOn(h.deps.events, 'emit');
  vi.stubGlobal('fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    fetchCalls.push(url);
    if (url.includes('/poster.jpg')) {
      return Promise.resolve(
        new Response(new Uint8Array(posterBytes), {
          status: 200,
          headers: { 'content-length': String(posterBytes.length), 'content-type': 'image/jpeg' },
        }),
      );
    }
    if (url.includes('/page')) {
      return Promise.resolve(
        new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret.jpg' } }),
      );
    }
    return realFetch(input, init);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (h) await h.close();
});

async function makeFolder(name = 'Links'): Promise<string> {
  const response = await realFetch(`${h.url}/api/folders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function postLink(url: string, folderId: string): Promise<Response> {
  return realFetch(`${h.url}/api/links`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, folderId }),
  });
}

async function waitFor<T>(read: () => Promise<T | undefined>, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for link job state.');
}

describe('link download (network mocked)', () => {
  it('blocks SSRF targets before any download starts', async () => {
    const folderId = await makeFolder();
    const blocked = [
      'http://127.0.0.1/secret.jpg',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/secret.jpg',
      'http://10.0.0.1/secret.jpg',
      'http://192.168.1.4/secret.jpg',
      'http://172.16.0.1/secret.jpg',
      'http://localhost/secret.jpg',
      'http://user:pass@public.example/secret.jpg',
    ];
    for (const url of blocked) {
      const response = await postLink(url, folderId);
      expect(response.status, url).toBe(400);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(fetchCalls).toEqual([]);
    const inbox = (await (await realFetch(`${h.url}/api/inbox`)).json()) as { items: unknown[] };
    expect(inbox.items).toHaveLength(0);
  });

  it('saves a direct-media link into the Inbox with consistent author metadata', async () => {
    const folderId = await makeFolder();
    const url = 'https://public.example/poster.jpg';
    const response = await postLink(url, folderId);
    expect(response.status).toBe(202);
    const body = (await response.json()) as { jobId: string };
    expect(body.jobId).toBeTruthy();

    const item = await waitFor(async () => {
      const inbox = (await (await realFetch(`${h.url}/api/inbox`)).json()) as {
        items: Array<Record<string, unknown>>;
      };
      return inbox.items[0];
    });
    expect(item.type).toBe('image');
    expect(item.status).toBe('inbox');
    expect(item.sourceUrl).toBe(url);
    expect(item.createdBy).toBe('agent');
    expect(item.agentName).toBe('link-download');

    const detailBefore = (await (await realFetch(`${h.url}/api/items/${item.id}`)).json()) as {
      filePath: string;
    };
    const relative = path.relative(h.homeDir, detailBefore.filePath).split(path.sep).join('/');
    expect(relative).toMatch(/^inbox[\\/]/);
    const sidecarPathRelative = relative.replace(/\.[^.]+$/, '.item.json');
    const sidecar = JSON.parse(
      await fs.readFile(path.join(h.homeDir, sidecarPathRelative), 'utf8'),
    ) as Record<string, unknown>;
    expect(sidecar.id).toBe(item.id);
    expect(sidecar.status).toBe('inbox');
    expect(sidecar.createdBy).toBe(item.createdBy);
    expect(sidecar.agentName).toBe(item.agentName);
    expect(sidecar.sourceUrl).toBe(url);
    expect(await fs.stat(path.join(h.homeDir, relative))).toBeDefined();

    await h.deps.queue.waitForIdle(20_000);
    const detail = (await (await realFetch(`${h.url}/api/items/${item.id}`)).json()) as {
      analysisStatus: string;
      thumbnailPath: string | null;
    };
    expect(detail.analysisStatus).toBe('done');
    expect(detail.thumbnailPath).toBeTruthy();
    expect(emit).toHaveBeenCalledWith('link.completed', expect.objectContaining({ url }));
  });

  it('rejects a redirect to a private address and offers the manual-upload fallback', async () => {
    const folderId = await makeFolder();
    // A broken local binary makes the final yt-dlp fallback fail immediately,
    // so no external process can attempt a real network request.
    const broken = path.join(
      h.homeDir,
      'tools',
      process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp',
    );
    await fs.mkdir(path.dirname(broken), { recursive: true });
    await fs.writeFile(broken, 'not a binary');
    const response = await postLink('https://public.example/page', folderId);
    expect(response.status).toBe(202);
    await waitFor(async () => {
      const failure = emit.mock.calls.find((call: unknown[]) => call[0] === 'link.failed');
      return failure ? String((failure[1] as { error?: string }).error ?? '') : undefined;
    });
    const failure = emit.mock.calls.find((call: unknown[]) => call[0] === 'link.failed');
    expect(String((failure?.[1] as { error?: string }).error)).toMatch(/upload the file instead/i);
    // Only the original public URL was fetched — the private redirect was never followed.
    expect(fetchCalls.length).toBeGreaterThan(0);
    expect(fetchCalls.every((url) => url === 'https://public.example/page')).toBe(true);
    expect(fetchCalls.some((url) => url.includes('127.0.0.1'))).toBe(false);
    const inbox = (await (await realFetch(`${h.url}/api/inbox`)).json()) as { items: unknown[] };
    expect(inbox.items).toHaveLength(0);
  });
});
