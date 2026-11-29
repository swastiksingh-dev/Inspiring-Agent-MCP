import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Earshot is NOT installed in this environment and its listening models (~1.1 GB)
 * are NOT available. Every sound-engine call below is mocked at the module
 * boundary: this verifies the MCP wiring, NOT a live sound engine.
 */
vi.mock('../../src/sound/earshot.js', () => ({
  earshotStatus: vi.fn(async () => ({
    installed: false,
    python: 'MOCKED Python 3.14.3',
    path: null,
    version: null,
    listeningExtra: null,
    hint: 'MOCKED earshot status',
  })),
  installEarshot: vi.fn(async () => ({ ok: true as const, path: 'MOCKED', note: 'MOCKED install' })),
  makeSound: vi.fn(async (_ctx: unknown, request: string) => ({
    relativePath: 'generated-audio/mock.wav',
    absolutePath: 'generated-audio/mock.wav',
    report: `MOCKED sound: ${request}`,
  })),
  makeKit: vi.fn(async (_ctx: unknown, preset: string) => ({
    relativeDir: `generated-audio/kit-${preset}`,
    report: `MOCKED kit: ${preset}`,
  })),
  measureSound: vi.fn(async () => 'MOCKED loudness -18 LUFS, peak -1.5 dB'),
  soundTimeline: vi.fn(async () => ({ report: 'MOCKED timeline', events: [] })),
  buildSoundProfile: vi.fn(async () => ({ report: 'MOCKED profile', path: 'profiles/mine.json' })),
  critiqueSound: vi.fn(async () => ({ report: 'MOCKED critique', score: 80 })),
}));

import {
  buildSoundProfile,
  critiqueSound,
  earshotStatus,
  makeKit,
  makeSound,
  measureSound,
  soundTimeline,
} from '../../src/sound/earshot.js';
import { createHarness, type Harness } from './harness.js';

const fixtures = path.dirname(fileURLToPath(import.meta.url)).replace(/integration$/, 'fixtures');
const realFetch = globalThis.fetch;

type ToolResult = Awaited<ReturnType<Harness['client']['callTool']>>;
function jsonOf(result: ToolResult): Record<string, unknown> {
  const content = result.content as Array<{ type: string; text?: string }>;
  return JSON.parse(content.find((entry) => entry.type === 'text')?.text ?? '') as Record<
    string,
    unknown
  >;
}
function textOf(result: ToolResult): string {
  const content = result.content as Array<{ type: string; text?: string }>;
  return content.find((entry) => entry.type === 'text')?.text ?? '';
}

let h: Harness;
let openverseCalls: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  h = await createHarness();
  openverseCalls = [];
  // Only Openverse is intercepted; MCP client and REST calls use the real in-process server.
  vi.stubGlobal('fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    if (url.includes('api.openverse.org')) {
      openverseCalls.push(url);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            result_count: 1,
            results: [
              {
                id: 'mock-1',
                title: 'Mock asset',
                url: 'https://example.org/mock.mp3',
                thumbnail: 'https://example.org/mock.jpg',
                license: 'cc0',
                creator: 'Mock Creator',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    }
    return realFetch(input, init);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  if (h) await h.close();
});

const call = (name: string, args: Record<string, unknown> = {}): Promise<ToolResult> =>
  h.client.callTool({ name, arguments: args });

async function makeFolder(name: string): Promise<string> {
  const response = await fetch(`${h.url}/api/folders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function uploadFixture(folderId: string, name: string): Promise<{ id: string; filePath: string }> {
  const form = new FormData();
  form.append('folderId', folderId);
  form.append('files[]', new Blob([await fs.readFile(path.join(fixtures, name))]), name);
  const response = await realFetch(`${h.url}/api/upload`, { method: 'POST', body: form });
  expect(response.status).toBe(201);
  const result = (await response.json()) as { items: Array<{ id: string }>; errors: unknown[] };
  expect(result.errors).toEqual([]);
  const id = result.items[0]!.id;
  const detail = (await (await fetch(`${h.url}/api/items/${id}`)).json()) as { filePath: string };
  return { id, filePath: detail.filePath };
}

function scorecardOf(gate: Record<string, unknown>) {
  const scorecard = (gate.scorecard ?? gate) as {
    score: number;
    passed: boolean;
    blockers: string[];
    warnings: string[];
    passedChecks: string[];
  };
  return scorecard;
}

describe('sound engine and asset tools (mocked, no live earshot/Openverse)', () => {
  it('actually calls every tool that was previously uncalled', async () => {
    const called = new Set<string>();
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(name, args);
      expect(result.isError).toBeFalsy();
      called.add(name);
      return jsonOf(result);
    };

    const ready = await invoke('sound_ready', {});
    expect(ready.installed).toBe(false);
    expect(String(ready.hint)).toContain('MOCKED');
    expect(vi.mocked(earshotStatus)).toHaveBeenCalled();

    const made = await invoke('sound_make', {
      request: 'soft click',
      durationSec: 1,
      loudness: -18,
      seed: 7,
    });
    expect(String(made.report)).toContain('soft click');
    expect(vi.mocked(makeSound)).toHaveBeenCalledWith(
      expect.anything(),
      'soft click',
      expect.objectContaining({ seed: 7 }),
    );

    const kit = await invoke('sound_kit', { preset: 'calm' });
    expect(String(kit.relativeDir)).toContain('kit-calm');
    expect(vi.mocked(makeKit)).toHaveBeenCalledWith(expect.anything(), 'calm');

    const measured = await invoke('sound_measure', { filePath: 'generated-audio/mock.wav' });
    expect(String(measured.report)).toContain('MOCKED');
    expect(vi.mocked(measureSound)).toHaveBeenCalled();

    const timeline = await invoke('sound_timeline', { filePath: 'library/Clip/clip.mp4' });
    expect(String(timeline.report)).toContain('MOCKED timeline');
    expect(vi.mocked(soundTimeline)).toHaveBeenCalled();

    const profile = await invoke('sound_profile', {
      files: ['library/Clip/ref.mp4'],
      outPath: 'profiles/mine.json',
    });
    expect(profile.profile).toBe('profiles/mine.json');
    expect(vi.mocked(buildSoundProfile)).toHaveBeenCalled();

    const critique = await invoke('sound_critique', {
      filePath: 'library/Clip/draft.mp4',
      profilePath: 'profiles/mine.json',
    });
    expect(String(critique.report)).toContain('MOCKED critique');
    expect(vi.mocked(critiqueSound)).toHaveBeenCalled();

    const fonts = await invoke('get_assets', { kind: 'font', query: 'warm serif' });
    expect(JSON.stringify(fonts.results)).toContain('Newsreader');
    const texts = await invoke('get_assets', { kind: 'text', query: 'closing' });
    expect((texts.results as unknown[]).length).toBeGreaterThan(0);

    const images = await invoke('get_assets', { kind: 'image', query: 'paper', license: 'cc0' });
    expect((images.results as unknown[]).length).toBe(1);
    const audio = await invoke('get_audio_assets', { query: 'pulse', limit: 2 });
    expect(audio.kind).toBe('audio');
    expect(openverseCalls.length).toBe(2);
    expect(openverseCalls.every((url) => url.includes('api.openverse.org'))).toBe(true);

    expect([...called].sort()).toEqual(
      [
        'get_assets',
        'get_audio_assets',
        'sound_critique',
        'sound_kit',
        'sound_make',
        'sound_measure',
        'sound_profile',
        'sound_ready',
        'sound_timeline',
      ].sort(),
    );
  });

  it('reports a mocked failure through the standard MCP error shape', async () => {
    vi.mocked(measureSound).mockRejectedValueOnce(new Error('MOCKED engine failure'));
    const result = await call('sound_measure', { filePath: 'generated-audio/missing.wav' });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/MOCKED engine failure/);
  });

  it('uses the frozen scorecard shape: a clean draft passes, a silent draft fails', async () => {
    const folder = await makeFolder('Scorecard');
    const reference = await uploadFixture(folder, 'sample-audio.mp4');
    const cleanDraft = await uploadFixture(folder, 'sample-audio.mp4');
    const silentDraft = await uploadFixture(folder, 'sample.mp4');
    await h.deps.queue.waitForIdle(30_000);

    const clean = jsonOf(
      await call('check_my_edit', {
        itemId: reference.id,
        compareWith: cleanDraft.filePath,
      }),
    );
    const cleanCard = scorecardOf(clean);
    expect(typeof cleanCard.score).toBe('number');
    expect(cleanCard.score).toBeGreaterThanOrEqual(0);
    expect(cleanCard.score).toBeLessThanOrEqual(100);
    expect(Array.isArray(cleanCard.blockers)).toBe(true);
    expect(Array.isArray(cleanCard.warnings)).toBe(true);
    expect(Array.isArray(cleanCard.passedChecks)).toBe(true);
    expect(cleanCard.passed).toBe(cleanCard.blockers.length === 0);
    expect(cleanCard.passed).toBe(true);
    // Informational notes belong in passedChecks/warnings, never blockers.
    expect(cleanCard.blockers.join(' ').toLowerCase()).not.toMatch(/no large difference/);

    const drifted = jsonOf(
      await call('check_my_edit', {
        itemId: reference.id,
        compareWith: silentDraft.filePath,
      }),
    );
    const driftedCard = scorecardOf(drifted);
    expect(driftedCard.passed).toBe(false);
    expect(driftedCard.blockers.length).toBeGreaterThan(0);
    expect(driftedCard.blockers.join(' ').toLowerCase()).toMatch(/no audio|music|sound/);
    expect(driftedCard.score).toBeLessThan(cleanCard.score);
    expect(drifted.pass).toBe(false);
  });
});
