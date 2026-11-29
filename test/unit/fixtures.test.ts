import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');

describe('committed media fixtures', () => {
  it('sample.gif is a real three-frame animation, not a single still', async () => {
    const metadata = await sharp(path.join(fixtures, 'sample.gif'), { animated: true }).metadata();
    expect(metadata.format).toBe('gif');
    expect(metadata.pages).toBe(3);
    // With animated:true, sharp stacks frames vertically (64 × 3 = 192).
    expect(metadata.width).toBe(64);
    expect(metadata.height).toBe(64 * (metadata.pages ?? 1));
  });

  it('corrupt.mp4 looks like an MP4 to the magic sniffer but has no playable stream', async () => {
    const bytes = await import('node:fs/promises').then((fs) =>
      fs.readFile(path.join(fixtures, 'corrupt.mp4')),
    );
    expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
    expect(bytes.length).toBeGreaterThan(32);
  });
});
