import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteUserSkill, getSkill, listSkills, saveUserSkill, skillText } from '../../src/skills/index.js';
import { EDIT_PLAN } from '../../src/skills/plan.js';
import { mapAsset, searchAssets } from '../../src/assets/openverse.js';
import { getFont, listFonts } from '../../src/assets/fonts.js';
import { listTexts } from '../../src/assets/text.js';
import { feelInfo } from '../../src/analysis/sound-report.js';
import { getMotion } from '../../src/sound/motion.js';
import type { AudioAnalysis } from '../../src/types.js';
import { tempCtx } from './support.js';

let harness: Awaited<ReturnType<typeof tempCtx>>;

beforeEach(async () => {
  harness = await tempCtx();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await harness.cleanup();
});

describe('editing skills', () => {
  it('bundles the craft guides and rejects unknown names with suggestions', async () => {
    const skills = await listSkills(harness.ctx.config.homeDir);
    const names = skills.map((skill) => skill.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'sound-design',
        'edit-workflow',
        'editor-agent',
        'assets-and-rights',
        'gsap-3',
        'three-js-3d',
        'shader-vfx',
        'earshot',
        'real-sound',
        'motion-recipes',
      ]),
    );
    await expect(skillText(harness.ctx.config.homeDir, 'missing')).rejects.toThrow(/Available skills/);
  });

  it('saves, reads and deletes a user skill without touching bundled ones', async () => {
    await saveUserSkill(harness.ctx.config.homeDir, 'my-notes', '# My Notes\n\nKeep it quiet.\n');
    expect((await getSkill(harness.ctx.config.homeDir, 'my-notes'))?.content).toContain('Keep it quiet.');
    await expect(saveUserSkill(harness.ctx.config.homeDir, 'sound-design', 'x')).rejects.toThrow(/bundled/);
    await expect(saveUserSkill(harness.ctx.config.homeDir, '../escape', 'x')).rejects.toThrow(/simple skill name/);
    await deleteUserSkill(harness.ctx.config.homeDir, 'my-notes');
    expect(await getSkill(harness.ctx.config.homeDir, 'my-notes')).toBeNull();
  });

  it('keeps the edit plan in plain language with hard rules', () => {
    expect(EDIT_PLAN.steps[0]).toMatch(/one sentence/);
    expect(EDIT_PLAN.hardRules.join(' ')).toMatch(/No AI-generated video clips/);
  });

  it('returns a tested motion recipe for one sound event', async () => {
    const recipe = await getMotion(harness.ctx.config.homeDir, 'silence');
    expect(recipe).toContain('Stop moving');
    await expect(getMotion(harness.ctx.config.homeDir, 'not-an-event')).rejects.toThrow(/Available/);
  });
});

describe('local fonts and copy', () => {
  it('offers curated licensed fonts with mood tags and real files', async () => {
    const fonts = await listFonts();
    expect(fonts.map((font) => font.family)).toEqual(
      expect.arrayContaining(['Newsreader', 'Geist Mono', 'Archivo', 'Inter', 'JetBrains Mono']),
    );
    const serif = await getFont('Newsreader');
    expect(serif.mood).toMatch(/editorial/);
    expect(serif.files[0]).toMatch(/\.woff2$/);
    expect(serif.css).toContain('@font-face');
    expect(serif.licensePath).toContain('LICENSE');
    const found = await searchAssets('font', { query: 'warm serif' });
    expect(found.results.some((item) => 'family' in item && item.family === 'Newsreader')).toBe(true);
    expect(listTexts('closing').some((item) => item.text.includes('moment'))).toBe(true);
  });
});

describe('how the sound feels', () => {
  it('writes an editor-style narration and a sound-to-picture map', () => {
    const audio: AudioAnalysis = {
      hasAudio: true,
      codec: 'aac',
      channels: 2,
      sampleRate: 44100,
      durationSec: 60,
      meanDb: -18,
      maxDb: -2,
      silenceRatio: 0.1,
      silences: [{ start: 2, end: 6 }, { start: 47, end: 49 }],
      timeline: [
        { time: 1, rmsDb: -50 },
        { time: 10, rmsDb: -20 },
        { time: 30, rmsDb: -15 },
        { time: 58, rmsDb: -50 },
      ],
      peaks: [8, 12, 20, 30],
      estimatedBpm: 96,
      character: 'music-like pulse',
      summary: 'test',
      warnings: [],
      analyzedAt: '2026-01-01',
    };
    const feel = feelInfo(audio);
    expect(feel.narration).toMatch(/held breath/);
    expect(feel.narration).toMatch(/96 BPM/);
    expect(feel.rules.map((rule) => rule.sound)).toContain('quiet finish');
    expect(feel.energyShape).toHaveLength(8);
  });
});

describe('free licensed assets', () => {
  it('builds a credit line from raw Openverse metadata', () => {
    const asset = mapAsset('audio', {
      id: '1',
      title: 'Warm Pulse',
      url: 'https://example.com/pulse.mp3',
      license: 'by',
      license_version: '4.0',
      creator: 'A. Creator',
      duration: 12,
    });
    expect(asset.attribution).toContain('Warm Pulse');
    expect(asset.attribution).toContain('by A. Creator');
    expect(asset.attribution).toContain('by 4.0');
    expect(asset.durationSec).toBe(12);
  });

  it('searches both images and audio without an API key', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string) => {
        const url = String(input);
        calls.push(url);
        return new Response(
          JSON.stringify({
            result_count: 1,
            results: [
              {
                id: 'a1',
                title: 'Paper texture',
                url: 'https://example.com/paper.jpg',
                thumbnail: 'https://example.com/thumb.jpg',
                license: 'cc0',
                creator: 'Openverse User',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );
    const images = await searchAssets('image', { query: 'paper', license: 'cc0', limit: 4 });
    expect(images.results).toHaveLength(1);
    const first = images.results[0];
    expect(first && 'url' in first ? first.url : '').toContain('paper.jpg');
    expect(calls[0]).toContain('api.openverse.org/v1/images/');
    expect(calls[0]).toContain('license=cc0');
    const audio = await searchAssets('audio', { query: 'pulse', limit: 2 });
    expect(audio.kind).toBe('audio');
    expect(calls[1]).toContain('api.openverse.org/v1/audio/');
  });
});
