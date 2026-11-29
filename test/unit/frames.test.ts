import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { buildContactSheet } from '../../src/analysis/contact-sheet.js';
import {
  alternateCandidate,
  buildFrameCandidates,
  frameSignature,
  signaturesNear,
} from '../../src/analysis/frames.js';

const solid = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 160, height: 90, channels: 3, background: { r, g, b } } })
    .jpeg()
    .toBuffer();

describe('frame selection', () => {
  it('spreads frames across the whole film when cuts are clustered at the start', () => {
    const clustered = [0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4, 4.4, 4.8];
    const candidates = buildFrameCandidates(60, clustered);
    expect(candidates).toHaveLength(12);
    expect(new Set(candidates.map((entry) => entry.bucket)).size).toBe(12);
    expect(Math.min(...candidates.map((entry) => entry.time))).toBeLessThan(5);
    expect(Math.max(...candidates.map((entry) => entry.time))).toBeGreaterThan(30);
    expect(candidates.some((entry) => entry.reason === 'cut')).toBe(true);
    expect(candidates.some((entry) => entry.reason === 'checkpoint')).toBe(true);
  });

  it('prefers a sound change when a bucket has no visual cut', () => {
    const candidates = buildFrameCandidates(20, [], [2.5, 7.5]);
    expect(candidates.filter((entry) => entry.reason === 'beat')).toHaveLength(2);
    expect(candidates).toHaveLength(12);
  });

  it('offers a second moment for an emptied bucket', () => {
    const first = buildFrameCandidates(60, []);
    const alternate = alternateCandidate(
      60,
      0,
      first.map((entry) => entry.time),
    );
    expect(alternate).not.toBeNull();
    expect(alternate?.bucket).toBe(0);
    expect(alternate?.reason).toBe('checkpoint');
  });

  it('detects near-identical frames but keeps different shots', async () => {
    const a = await frameSignature(await solid(200, 30, 30));
    const b = await frameSignature(await solid(202, 31, 31));
    const c = await frameSignature(await solid(20, 20, 200));
    expect(signaturesNear(a, b)).toBe(true);
    expect(signaturesNear(a, c)).toBe(false);
  });
});

describe('contact sheet', () => {
  it('stays within a readable width and labels every frame', async () => {
    const buffer = await buildContactSheet(
      [
        { buffer: await solid(200, 30, 30), time: 6.64, reason: 'cut', index: 1 },
        { buffer: await solid(20, 20, 200), time: 30, reason: 'beat', index: 2 },
        { buffer: await solid(30, 200, 40), time: 60, reason: 'checkpoint', index: 3 },
      ],
      { durationSec: 72, columns: 4 },
    );
    const metadata = await sharp(buffer).metadata();
    expect(metadata.width).toBe(1600);
    expect(metadata.width).toBeLessThanOrEqual(1600);
    expect((metadata.height ?? 0)).toBeGreaterThan(300);
    expect(buffer.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });

  it('handles an empty sheet without throwing', async () => {
    const buffer = await buildContactSheet([], { durationSec: 10 });
    expect((await sharp(buffer).metadata()).width).toBeGreaterThan(0);
  });
});
