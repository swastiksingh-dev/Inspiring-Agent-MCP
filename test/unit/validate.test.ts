import { describe, expect, it } from 'vitest';
import { detectType, storedFileName, validateFile } from '../../src/ingest/validate.js';

const limit = 2 * 1024 * 1024 * 1024;
const jpegHead = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);

describe('upload validation', () => {
  it('allows known types and detects item type', () => {
    expect(
      validateFile({ fileName: 'Clip.MP4', sizeBytes: 10, uploadLimitBytes: limit }),
    ).toMatchObject({
      type: 'video',
      extension: 'mp4',
    });
    expect(detectType('notes.md')).toBe('note');
    expect(detectType('anim.gif')).toBe('gif');
    expect(detectType('poster.PNG')).toBe('image');
    expect(storedFileName('My Clip!.mp4')).toMatch(/^my-clip\.mp4$/);
  });

  it('blocks executables, double extensions and unknown types', () => {
    expect(() =>
      validateFile({ fileName: 'setup.exe', sizeBytes: 1, uploadLimitBytes: limit }),
    ).toThrow(/not supported/);
    expect(() =>
      validateFile({ fileName: 'clip.mp4.exe', sizeBytes: 1, uploadLimitBytes: limit }),
    ).toThrow(/not supported/);
    expect(() =>
      validateFile({ fileName: ' evil.sh ', sizeBytes: 1, uploadLimitBytes: limit }),
    ).toThrow(/not supported/);
  });

  it('enforces size and magic-byte agreement', () => {
    expect(() =>
      validateFile({ fileName: 'big.mp4', sizeBytes: limit + 1, uploadLimitBytes: limit }),
    ).toThrow(/limit/);
    expect(() =>
      validateFile({
        fileName: 'fake.jpg',
        sizeBytes: 40,
        uploadLimitBytes: limit,
        head: Buffer.from('<html>'),
      }),
    ).toThrow(/do not match/);
    expect(() =>
      validateFile({
        fileName: 'real.jpg',
        sizeBytes: 40,
        uploadLimitBytes: limit,
        head: jpegHead,
      }),
    ).not.toThrow();
  });
});
