/// <reference lib="dom" />
/**
 * OPTIONAL, LOCAL-ONLY screenshot capture for README/docs images.
 *
 *   npx tsx scripts/capture-readme-assets.ts
 *
 * This is a human-run helper, NOT part of CI or any gate: CI may not have
 * Playwright browsers installed. It expects an existing `web/dist` build and
 * the small committed fixtures in `test/fixtures/`. It never builds, installs,
 * publishes or calls a network service.
 *
 * Safety invariants (asserted at runtime):
 *  - The library lives in a fresh temp folder; the home pointer is redirected
 *    there. It never reads or writes D:\Inspiring-Labs.
 *  - The server is created in-process on a random loopback port. It never uses
 *    the live port 4747 and never connects to an already-running server.
 *
 * Outputs (deviceScaleFactor 2): docs/img/{dashboard-hero,
 * contact-sheet-comparison,skill-feeling-picker,inbox-approval}.png
 */
import { promises as fs } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { chromium } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { AnalysisQueue } from '../src/analysis/queue.js';
import { ensureSkeleton, parseCliArgs } from '../src/config.js';
import { openDb } from '../src/db/db.js';
import { createApp, type AppDeps } from '../src/server/app.js';
import { EventHub } from '../src/server/sse.js';
import type { Config, CoreContext } from '../src/types.js';

const OUT_DIR = path.resolve('docs/img');
/** The one library location that must never be touched by this script. */
const FORBIDDEN_HOME = path.resolve('D:/Inspiring-Labs').toLowerCase();

interface Folder {
  id: string;
  name: string;
  path: string;
}
interface Item {
  id: string;
  title: string;
  analysisStatus: string;
  contactSheetPath?: string | null;
}
interface UploadResult {
  items: Item[];
  errors: Array<{ filename: string; code: string; message: string }>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function fixture(name: string): string {
  return path.resolve('test/fixtures', name);
}

async function apiJson<T>(base: string, method: string, route: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${route} -> ${response.status}: ${await response.text()}`);
  }
  return (await response.json()) as T;
}

async function upload(base: string, folderId: string, fileName: string, title: string): Promise<Item> {
  const form = new FormData();
  form.append('folderId', folderId);
  form.append('title', title);
  form.append('description', 'Fast cuts, oversized typography, clean transitions.');
  form.append('whyILike', 'It ends on a single logo.');
  const bytes = await fs.readFile(fixture(fileName));
  form.append('files[]', new Blob([bytes]), fileName);
  const response = await fetch(`${base}/api/upload`, { method: 'POST', body: form });
  if (!response.ok) {
    throw new Error(`upload ${fileName} -> ${response.status}: ${await response.text()}`);
  }
  const result = (await response.json()) as UploadResult;
  if (result.errors.length > 0) {
    throw new Error(`upload ${fileName}: ${JSON.stringify(result.errors)}`);
  }
  const item = result.items[0];
  if (!item) throw new Error(`upload ${fileName}: no item returned`);
  return item;
}

async function waitForAnalysis(base: string, itemId: string): Promise<Item> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const item = await apiJson<Item>(base, 'GET', `/api/items/${itemId}`);
    if (item.analysisStatus === 'done' || item.analysisStatus === 'failed') return item;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Analysis for ${itemId} did not finish within 45 s.`);
}

async function main(): Promise<void> {
  // Fail early with an actionable message rather than silently capturing the
  // wrong thing or, worse, the user's real library.
  await fs.stat(path.resolve('web/dist/index.html')).catch(() => {
    throw new Error('web/dist is missing. Build the dashboard first: npm run build:web');
  });
  for (const name of ['sample.mp4', 'sample.jpg', 'sample.gif']) {
    await fs.stat(fixture(name)).catch(() => {
      throw new Error(`Fixture ${name} is missing. Generate fixtures: npx tsx test/fixtures/generate.ts`);
    });
  }

  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-agent-readme-'));
  if (path.resolve(homeDir).toLowerCase() === FORBIDDEN_HOME) {
    throw new Error('Refusing to use the live library home.');
  }
  const previousPointerDir = process.env.INSPIRING_AGENT_POINTER_DIR;
  process.env.INSPIRING_AGENT_POINTER_DIR = homeDir;

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let db: ReturnType<typeof openDb> | undefined;
  let events: EventHub | undefined;
  let queue: AnalysisQueue | undefined;
  let client: Client | undefined;

  try {
    const config: Config = {
      ...parseCliArgs(['--home', homeDir]).config,
      port: await freePort(),
      logLevel: 'silent',
    };
    if (config.port === 4747) throw new Error('Refusing to bind the live port 4747.');
    await ensureSkeleton(config);
    db = openDb(homeDir);
    events = new EventHub();
    const ctx: CoreContext = { db, config, events };
    queue = new AnalysisQueue(ctx);
    const deps: AppDeps = { config, db, ctx, queue, events, logger: pino({ level: 'silent' }) };
    app = createApp(deps);
    await app.listen({ host: '127.0.0.1', port: config.port });
    queue.start();
    const base = `http://127.0.0.1:${config.port}`;

    // Seed folders, a analysed video and a couple of stills through the real
    // REST paths so the screenshots show genuine library content.
    const parent = await apiJson<Folder>(base, 'POST', '/api/folders', { name: 'Launch Videos' });
    const child = await apiJson<Folder>(base, 'POST', '/api/folders', {
      parentId: parent.id,
      name: 'SaaS',
    });
    const uploadedVideo = await upload(base, child.id, 'sample.mp4', 'SaaS launch film');
    const video = await waitForAnalysis(base, uploadedVideo.id);
    if (video.analysisStatus !== 'done' || !video.contactSheetPath) {
      throw new Error(`Video analysis did not produce a contact sheet (${video.analysisStatus}).`);
    }
    await upload(base, child.id, 'sample.jpg', 'Poster study');
    await upload(base, parent.id, 'sample.gif', 'Motion study');

    // Two agent saves land in the Inbox through MCP (exactly like a real agent).
    client = new Client({ name: 'readme-capture', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { 'x-agent-name': 'readme-capture' } },
      }),
    );
    for (const title of ['Readme agent save 1', 'Readme agent save 2']) {
      await client.callTool({ name: 'save_item', arguments: { kind: 'textNote', title, text: 'A reference saved by an agent.' } });
    }

    await fs.mkdir(OUT_DIR, { recursive: true });
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await context.addInitScript(() => localStorage.setItem('iam-onboarded', '1'));
    const page = await context.newPage();

    // 1. Home / library hero.
    await page.goto(`${base}/`);
    await page.getByText('SaaS launch film').first().waitFor();
    await page.screenshot({ path: path.join(OUT_DIR, 'dashboard-hero.png') });

    // 2. Item detail with the expanded storyboard (contact sheet).
    await page.goto(`${base}/item/${video.id}`);
    await page.getByRole('heading', { level: 1, name: 'SaaS launch film' }).waitFor();
    await page.getByText(/Contact sheet/).first().click();
    await page.getByAltText(/Contact sheet for/).waitFor();
    await page.screenshot({ path: path.join(OUT_DIR, 'contact-sheet-comparison.png'), fullPage: true });

    // 3. Skill tab feeling picker, after a choice has been saved.
    await page.goto(`${base}/skills`);
    await page.getByRole('heading', { name: /How should the edit feel/ }).waitFor();
    await page.getByRole('button', { name: /Calm and prestigious/ }).click();
    await page.getByText(/Saved as the skill/).waitFor();
    const picker = page.locator('section').filter({ hasText: 'How should the edit feel?' }).last();
    await picker.screenshot({ path: path.join(OUT_DIR, 'skill-feeling-picker.png') });

    // 4. Inbox review queue with two agent saves.
    await page.goto(`${base}/inbox`);
    await page.getByText('Readme agent save 1').waitFor();
    await page.getByText('Readme agent save 2').waitFor();
    await page.screenshot({ path: path.join(OUT_DIR, 'inbox-approval.png') });

    process.stdout.write(`Captured 4 images into ${OUT_DIR}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/Executable doesn't exist|browserType\.launch|ENOENT/i.test(message)) {
      process.stderr.write(
        `Playwright browser is not installed. This script is optional; install Chromium by hand with\n` +
          `  npx playwright install chromium\n` +
          `then rerun. Original error: ${message}\n`,
      );
    } else {
      process.stderr.write(`Capture failed: ${message}\n`);
    }
    process.exitCode = 1;
  } finally {
    await client?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (queue && app) {
      await queue.waitForIdle(3_000).catch(() => undefined);
      queue.stop();
    }
    await app?.close().catch(() => undefined);
    events?.close();
    try {
      db?.close();
    } catch {
      // Already closed.
    }
    if (previousPointerDir === undefined) delete process.env.INSPIRING_AGENT_POINTER_DIR;
    else process.env.INSPIRING_AGENT_POINTER_DIR = previousPointerDir;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        await fs.rm(homeDir, { recursive: true, force: true });
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (!['EBUSY', 'EPERM'].includes(code ?? '') || attempt === 9) break;
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
      }
    }
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Capture setup failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
