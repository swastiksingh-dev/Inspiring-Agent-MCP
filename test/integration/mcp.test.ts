import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness.js';

const fixtures = path.dirname(fileURLToPath(import.meta.url)).replace(/integration$/, 'fixtures');

type ToolResult = Awaited<ReturnType<Harness['client']['callTool']>>;
function textOf(result: ToolResult): string {
  const content = result.content as Array<{ type: string; text?: string }>;
  return content.find((entry) => entry.type === 'text')?.text ?? '';
}
function jsonOf(result: ToolResult): Record<string, unknown> {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

let h: Harness;
let boardId: string;

beforeAll(async () => {
  h = await createHarness();
});

afterAll(async () => {
  if (h) await h.close();
});

async function call(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  return h.client.callTool({ name, arguments: args });
}

describe('MCP handshake and tools', () => {
  it('advertises exact instructions and all 29 tools, with no agent delete/rename tools', async () => {
    expect(h.client.getInstructions()).toContain('Call get_taste_profile first.');
    const { tools } = await h.client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    expect(names).toEqual(
      [
        'check_my_edit',
        'create_folder',
        'get_folder',
        'get_item',
        'get_item_audio',
        'get_item_image',
        'get_audio_assets',
        'get_assets',
        'get_edit_plan',
        'get_moodboard',
        'get_motion',
        'get_random_inspiration',
        'get_taste_profile',
        'list_folders',
        'list_items',
        'list_moodboards',
        'list_skills',
        'log_usage',
        'save_item',
        'search_items',
        'get_skill',
        'sound_critique',
        'sound_kit',
        'sound_make',
        'sound_measure',
        'sound_profile',
        'sound_ready',
        'sound_timeline',
        'update_item',
      ].sort(),
    );
    expect(names.some((name) => /delete|rename|approve|backup|settings/.test(name))).toBe(false);
  });

  it('get_taste_profile → create_folder → get_folder inheritance', async () => {
    const profile = jsonOf(await call('get_taste_profile'));
    expect(String(profile.taste)).toContain('# Taste:');
    expect(profile.totals).toBeDefined();

    jsonOf(await call('create_folder', { name: 'Launch Videos' }));
    const child = jsonOf(
      await call('create_folder', { name: 'SaaS', parentPath: 'Launch Videos' }),
    );
    expect(child.path).toBe('Launch Videos/SaaS');
    expect(child.agentCreated).toBe(true);

    const detail = jsonOf(await call('get_folder', { path: 'Launch Videos/SaaS' }));
    const chain = detail.inheritedTaste as Array<{ level: string; path: string; content: string }>;
    expect(chain.map((level) => level.level)).toEqual(['root', 'parent', 'child']);
    expect(chain.map((level) => level.path)).toEqual(['', 'Launch Videos', 'Launch Videos/SaaS']);
    expect(String(chain[0].content)).toContain('## Rules for the agent');

    const folders = jsonOf(await call('list_folders', { parentPath: '', depth: 2 }));
    expect((folders.folders as unknown[]).length).toBeGreaterThanOrEqual(2);
  });

  it('upload → analysis → list/search/get_item/get_item_image', async () => {
    const foldersResponse = await fetch(`${h.url}/api/folders?depth=2`);
    const folders = (await foldersResponse.json()) as {
      folders: Array<{ id: string; path: string }>;
    };
    const folder = folders.folders.find((entry) => entry.path === 'Launch Videos/SaaS');
    expect(folder).toBeDefined();
    const form = new FormData();
    form.append('folderId', folder!.id);
    form.append(
      'files[]',
      new Blob([await fs.readFile(path.join(fixtures, 'sample.png'))]),
      'sample.png',
    );
    const uploaded = await fetch(`${h.url}/api/upload`, { method: 'POST', body: form });
    expect(uploaded.status).toBe(201);
    const uploadResult = (await uploaded.json()) as {
      items: Array<{ id: string }>;
      errors: unknown[];
    };
    expect(uploadResult.errors).toEqual([]);
    expect(uploadResult.items).toHaveLength(1);
    const itemId = uploadResult.items[0]!.id;
    await h.deps.queue.waitForIdle(20_000);

    const listed = jsonOf(await call('list_items', { folderPath: 'Launch Videos/SaaS' }));
    expect(listed.total).toBe(1);
    expect(listed.hasMore).toBe(false);

    const searched = jsonOf(await call('search_items', { query: 'sample' }));
    expect((searched.items as unknown[]).length).toBeGreaterThanOrEqual(1);

    const detail = jsonOf(await call('get_item', { itemId }));
    expect(String(detail.filePath)).toMatch(/[\\/]library[\\/]/);
    expect(await fs.stat(String(detail.filePath))).toBeDefined();
    const usageBefore = detail.usage as { total: number };
    expect(usageBefore.total).toBe(0);
    const again = jsonOf(await call('get_item', { itemId }));
    expect((again.usage as { total: number }).total).toBe(1);

    const imageResult = await call('get_item_image', { itemId, kind: 'thumbnail' });
    const image = (imageResult.content as Array<{ type: string; data?: string }>).find(
      (entry) => entry.type === 'image',
    );
    expect(image?.data).toBeTruthy();
    expect(Buffer.from(image!.data as string, 'base64').subarray(0, 2)).toEqual(
      Buffer.from([0xff, 0xd8]),
    );
    expect((await call('get_item_image', { itemId, kind: 'frame', frameIndex: 0 })).isError).toBe(
      true,
    );
  });

  it('video frames are fetchable by time and by window, with a readable sheet note', async () => {
    const foldersResponse = await fetch(`${h.url}/api/folders?depth=2`);
    const folders = (await foldersResponse.json()) as {
      folders: Array<{ id: string; path: string }>;
    };
    const folder = folders.folders.find((entry) => entry.path === 'Launch Videos/SaaS');
    expect(folder).toBeDefined();
    const form = new FormData();
    form.append('folderId', folder!.id);
    form.append(
      'files[]',
      new Blob([await fs.readFile(path.join(fixtures, 'sample.mp4'))]),
      'sample.mp4',
    );
    const uploaded = await fetch(`${h.url}/api/upload`, { method: 'POST', body: form });
    expect(uploaded.status).toBe(201);
    const uploadResult = (await uploaded.json()) as { items: Array<{ id: string }> };
    const itemId = uploadResult.items[0]!.id;
    await h.deps.queue.waitForIdle(20_000);

    const detail = jsonOf(await call('get_item', { itemId }));
    const frames = detail.frames as Array<{ index: number; timestampSec: number; reason: string }>;
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.every((frame) => Boolean(frame.reason))).toBe(true);
    const info = detail.contactSheetInfo as {
      frameCount: number;
      firstSec: number;
      lastSec: number;
    };
    expect(info.frameCount).toBe(frames.length);

    const byIndex = await call('get_item_image', { itemId, kind: 'frame', frameIndex: 0 });
    expect(byIndex.isError).toBeFalsy();
    expect(textOf(byIndex)).toContain('Frame #1');
    const byTime = await call('get_item_image', { itemId, kind: 'frame', atSec: 1.5 });
    expect(byTime.isError).toBeFalsy();

    const window = await call('get_item_image', {
      itemId,
      kind: 'contactSheet',
      startSec: 0,
      endSec: 5,
    });
    expect(window.isError).toBeFalsy();
    expect(textOf(window)).toContain('Custom window');
    const block = (window.content as Array<{ type: string; data?: string }>).find(
      (entry) => entry.type === 'image',
    );
    expect(Buffer.from(block?.data ?? '', 'base64').subarray(0, 2)).toEqual(
      Buffer.from([0xff, 0xd8]),
    );

    const fullSheet = await call('get_item_image', { itemId, kind: 'contactSheet' });
    expect(textOf(fullSheet)).toContain('Contact sheet:');
    expect((await call('get_item_image', { itemId, kind: 'frame', frameIndex: 999 })).isError).toBe(
      true,
    );
    expect(
      (
        await call('get_item_image', {
          itemId,
          kind: 'contactSheet',
          startSec: 5,
          endSec: 1,
        })
      ).isError,
    ).toBe(true);
  });

  it('save_item → Inbox → REST approve → update/log → moodboards → random', async () => {
    const saved = jsonOf(
      await call('save_item', {
        kind: 'textNote',
        title: 'Agent idea',
        text: 'A note from the agent.',
      }),
    );
    expect(saved.status).toBe('inbox');
    const savedId = String(saved.id);

    const inbox = (await (await fetch(`${h.url}/api/inbox`)).json()) as {
      items: Array<{ id: string }>;
    };
    expect(inbox.items.some((item) => item.id === savedId)).toBe(true);

    const folders = (await (await fetch(`${h.url}/api/folders?depth=1`)).json()) as {
      folders: Array<{ id: string; path: string }>;
    };
    const target = folders.folders.find((folder) => folder.path === 'Launch Videos');
    const approved = await fetch(`${h.url}/api/inbox/${savedId}/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ folderId: target!.id }),
    });
    expect(approved.status).toBe(200);
    expect(((await approved.json()) as { status: string }).status).toBe('approved');

    const updated = jsonOf(
      await call('update_item', { itemId: savedId, description: 'Agent-written description' }),
    );
    expect(updated.agentWritten).toBe(true);
    const logged = jsonOf(
      await call('log_usage', { itemId: savedId, purpose: 'launch video for App X' }),
    );
    expect(logged.ok).toBe(true);

    const boards = jsonOf(await call('list_moodboards'));
    expect(boards.moodboards).toBeDefined();

    const boardResponse = await fetch(`${h.url}/api/moodboards`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Launch board' }),
    });
    const board = (await boardResponse.json()) as { id: string };
    boardId = board.id;
    const boardDetail = jsonOf(await call('get_moodboard', { moodboardId: board.id }));
    expect(boardDetail.name).toBe('Launch board');

    const random = jsonOf(await call('get_random_inspiration', { count: 3 }));
    expect((random.items as unknown[]).length).toBeGreaterThan(0);
  });

  it('rejects unsafe paths and reports actionable errors', async () => {
    const unsafe = await call('save_item', {
      kind: 'filePath',
      title: 'Escape',
      filePath: '/etc/passwd',
    });
    expect(unsafe.isError).toBe(true);
    expect(textOf(unsafe)).toMatch(/inside the Inspiring Agent library/);
    const missing = await call('get_folder', { path: 'Launc' });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toMatch(/Did you mean/);
    expect((await call('list_items', { folderPath: 'Nowhere' })).isError).toBe(true);
    expect((await call('get_item', { itemId: 'missing' })).isError).toBe(true);
    expect((await call('get_item_image', { itemId: 'missing' })).isError).toBe(true);
    expect((await call('search_items', { query: 'nothing-matches-this' })).isError).not.toBe(true);
    expect(
      (await call('get_random_inspiration', { folderPath: 'Launch Videos', tag: 'none' })).isError,
    ).not.toBe(true);
    expect(
      (await call('save_item', { kind: 'url', title: 'Link', url: 'not-a-url' })).isError,
    ).toBe(true);

    // Usage logging must validate the item instead of leaking a raw FK error.
    const badUsage = await call('log_usage', { itemId: 'missing', purpose: 'x' });
    expect(badUsage.isError).toBe(true);
    expect(textOf(badUsage)).toMatch(/Item 'missing' not found/);
  });

  it('returns 413 for an oversized MCP request body', async () => {
    const response = await fetch(`${h.url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(1024 * 1024 + 10),
    });
    expect(response.status).toBe(413);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'PAYLOAD_TOO_LARGE',
    );
  });

  it('exposes editing skills, a plain-language plan and a sound reuse plan', async () => {
    const skills = jsonOf(await call('list_skills'));
    const names = (skills.skills as Array<{ name: string }>).map((entry) => entry.name);
    expect(names).toContain('edit-workflow');
    expect(names).toContain('sound-design');
    expect(names).toContain('gsap-3');
    expect(names).toContain('three-js-3d');
    expect(names).toContain('shader-vfx');
    const guide = jsonOf(await call('get_skill', { name: 'sound-design' }));
    expect(String(guide.content)).toContain('get_item_audio');
    expect((await call('get_skill', { name: 'no-such-skill' })).isError).toBe(true);
    const plan = jsonOf(await call('get_edit_plan'));
    expect(String((plan.steps as string[])[0])).toMatch(/one sentence/);
    expect((plan.hardRules as string[]).some((rule) => /AI-generated video/.test(rule))).toBe(true);

    // A user-supplied skill is visible to the agent through the same tool.
    const saved = await fetch(`${h.url}/api/skills/my-style`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: '# My Style\n\nKeep it quiet.\n' }),
    });
    expect(saved.status).toBe(201);
    const custom = jsonOf(await call('get_skill', { name: 'my-style' }));
    expect(String(custom.content)).toContain('Keep it quiet.');
    expect(jsonOf(await call('list_skills')).skills).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'my-style', source: 'user' })]),
    );
  });

  it('exposes sound-engine status and tested motion recipes', async () => {
    const ready = jsonOf(await call('sound_ready'));
    expect(typeof ready.installed).toBe('boolean');
    expect(String(ready.hint)).toBeTruthy();
    const motion = jsonOf(await call('get_motion', { event: 'beat or hit' }));
    expect(String(motion.recipe)).toContain('Flash-through-warm-white');
    expect((motion.available as string[])).toContain('quiet open');
    expect((await call('get_motion', { event: 'no-such-event' })).isError).toBe(true);
  });

  it('compares a draft’s sound with the reference in plain words', async () => {
    const folders = (await (await fetch(`${h.url}/api/folders?depth=2`)).json()) as {
      folders: Array<{ id: string; path: string }>;
    };
    const folder = folders.folders.find((entry) => entry.path === 'Launch Videos/SaaS');
    async function uploadFixture(name: string): Promise<void> {
      const form = new FormData();
      form.append('folderId', folder!.id);
      form.append('files[]', new Blob([await fs.readFile(path.join(fixtures, name))]), name);
      expect((await fetch(`${h.url}/api/upload`, { method: 'POST', body: form })).status).toBe(201);
    }
    await uploadFixture('sample-audio.mp4');
    await uploadFixture('sample.mp4');
    await h.deps.queue.waitForIdle(30_000);
    const items = (await (await fetch(`${h.url}/api/items?limit=100`)).json()) as {
      items: Array<{ id: string; title: string }>;
    };
    const reference = items.items.find((item) => item.title === 'sample-audio');
    expect(reference).toBeDefined();
    const report = jsonOf(
      await call('get_item_audio', {
        itemId: reference!.id,
        detail: 'brief',
        compareWith: 'library/Launch Videos/SaaS/sample.mp4',
      }),
    );
    expect(String(report.reusePlan)).toMatch(/calm|quiet|beat/i);
    const comparison = report.comparison as { differences: string[]; verdict: string };
    expect(comparison.verdict).toBeTruthy();
    expect(comparison.differences.join(' ')).toMatch(/no audio track/i);
    const gate = jsonOf(
      await call('check_my_edit', {
        itemId: reference!.id,
        compareWith: 'library/Launch Videos/SaaS/sample.mp4',
      }),
    );
    expect(gate.pass).toBe(false);
    expect(String(gate.verdict)).toBeTruthy();
    expect((gate.fixes as string[]).length).toBeGreaterThan(0);
    expect((await call('get_item_audio', {
      itemId: reference!.id,
      compareWith: '/etc/passwd',
    })).isError).toBe(true);
  });

  it('exposes all three resources and the use_my_taste prompt', async () => {
    const resources = await h.client.listResources();
    expect(resources.resources.some((resource) => resource.uri === 'inspiring://taste')).toBe(true);
    const templates = await h.client.listResourceTemplates();
    expect(templates.resourceTemplates.map((template) => template.uriTemplate)).toEqual(
      expect.arrayContaining(['inspiring://folder/{path}/taste', 'inspiring://moodboard/{id}']),
    );
    const resourceText = (contents: readonly unknown[]): string =>
      String((contents[0] as { text?: string } | undefined)?.text ?? '');
    const root = await h.client.readResource({ uri: 'inspiring://taste' });
    expect(resourceText(root.contents)).toContain('# Taste:');
    const folderTaste = await h.client.readResource({
      uri: 'inspiring://folder/Launch%20Videos%2FSaaS/taste',
    });
    expect(resourceText(folderTaste.contents)).toContain('root');
    expect(resourceText(folderTaste.contents)).toContain('child');
    const boardResource = await h.client.readResource({ uri: `inspiring://moodboard/${boardId}` });
    expect(resourceText(boardResource.contents)).toContain('Launch board');
    const missingBoard = await h.client.readResource({
      uri: 'inspiring://moodboard/does-not-exist',
    });
    expect(resourceText(missingBoard.contents)).toContain('not found');
    // An unknown folder path must not silently fall back to the root taste.
    await expect(
      h.client.readResource({ uri: 'inspiring://folder/No%20Such%20Folder/taste' }),
    ).rejects.toThrow(/not found/);

    const prompts = await h.client.listPrompts();
    expect(prompts.prompts.some((prompt) => prompt.name === 'use_my_taste')).toBe(true);
    const prompt = await h.client.getPrompt({ name: 'use_my_taste' });
    const content = prompt.messages[0]?.content as { text?: string };
    expect(String(content?.text ?? '')).toContain('read my taste profile');
  });
});
