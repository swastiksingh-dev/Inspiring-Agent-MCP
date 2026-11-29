import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectType,
  storedFileName,
  validateFile,
  validateFilePath,
} from '../../src/ingest/validate.js';

const tempDirs: string[] = [];
afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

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

describe('agent filePath validation', () => {
  async function home(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-validate-'));
    tempDirs.push(dir);
    return dir;
  }

  it('accepts a real image inside the library and rejects traversal/executables', async () => {
    const dir = await home();
    const image = path.join(dir, 'poster.jpg');
    await fs.writeFile(image, Buffer.concat([jpegHead, Buffer.alloc(20)]));
    const ok = await validateFilePath({
      homeDir: dir,
      filePath: image,
      uploadLimitBytes: limit,
    });
    expect(ok.type).toBe('image');
    expect(ok.safePath).toBe(image);

    await expect(
      validateFilePath({
        homeDir: dir,
        filePath: path.join(dir, '..', 'outside.jpg'),
        uploadLimitBytes: limit,
      }),
    ).rejects.toThrow(/inside the Inspiring Agent library/);

    const exe = path.join(dir, 'setup.exe');
    await fs.writeFile(exe, 'x');
    await expect(
      validateFilePath({ homeDir: dir, filePath: exe, uploadLimitBytes: limit }),
    ).rejects.toThrow(/not supported/);
  });

  it('rejects an escaping symlink, an oversize file and HTML-as-jpg', async () => {
    const dir = await home();
    const outside = path.join(dir, '..', `outside-${path.basename(dir)}.jpg`);
    await fs.writeFile(outside, Buffer.concat([jpegHead, Buffer.alloc(20)]));
    const link = path.join(dir, 'linked.jpg');
    let linked = false;
    try {
      await fs.symlink(outside, link);
      linked = true;
    } catch (error) {
      // Windows may require elevated rights for symlink creation.
      if (!['EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    }
    if (linked) {
      await expect(
        validateFilePath({ homeDir: dir, filePath: link, uploadLimitBytes: limit }),
      ).rejects.toThrow(/inside the Inspiring Agent library/);
      await fs.rm(outside).catch(() => undefined);
    }

    const big = path.join(dir, 'big.jpg');
    await fs.writeFile(big, Buffer.concat([jpegHead, Buffer.alloc(64)]));
    await expect(
      validateFilePath({ homeDir: dir, filePath: big, uploadLimitBytes: 32 }),
    ).rejects.toThrow(/limit/);

    const fake = path.join(dir, 'fake.jpg');
    await fs.writeFile(fake, '<html>not a jpg</html>');
    await expect(
      validateFilePath({ homeDir: dir, filePath: fake, uploadLimitBytes: limit }),
    ).rejects.toThrow(/do not match/);
  });
});
