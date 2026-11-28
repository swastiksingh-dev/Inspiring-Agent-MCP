import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { analyzeAudio } from '../../src/analysis/audio.js';
import { tempCtx } from './support.js';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');

let harness: Awaited<ReturnType<typeof tempCtx>>;

beforeEach(async () => {
  harness = await tempCtx();
});
afterEach(async () => {
  await harness.cleanup();
});

async function fixture(name: string): Promise<string> {
  const relative = `library/${name}`;
  const target = path.join(harness.ctx.config.homeDir, relative);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(path.join(fixtures, name), target);
  return relative;
}

describe('deterministic audio analysis', () => {
  it('reports a tone/silence clip with a sound map, without any AI model', async () => {
    const relative = await fixture('sample-audio.mp4');
    const audio = await analyzeAudio(harness.ctx, 'item-1', relative);
    expect(audio.hasAudio).toBe(true);
    expect(audio.channels).toBeGreaterThan(0);
    expect(audio.durationSec).toBeGreaterThan(1);
    expect(audio.meanDb).toBeLessThan(0);
    expect(audio.silences.length + audio.timeline.length).toBeGreaterThan(0);
    expect(audio.summary).toContain('audio');
    const outDir = path.join(harness.ctx.config.homeDir, `${relative}.analysis`);
    expect(await fs.readFile(path.join(outDir, 'audio.json'), 'utf8')).toContain('"hasAudio"');
    expect((await fs.stat(path.join(outDir, 'sound-map.jpg'))).size).toBeGreaterThan(100);
  });

  it('returns a usable no-audio report for a silent video', async () => {
    const relative = await fixture('sample.mp4');
    const audio = await analyzeAudio(harness.ctx, 'item-2', relative);
    expect(audio.hasAudio).toBe(false);
    expect(audio.summary).toContain('no audio track');
    expect(audio.warnings).toContain('No audio track was found.');
  });
});
