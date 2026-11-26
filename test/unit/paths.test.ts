import { promises as fs } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  atomicWriteFile,
  deriveTitle,
  isInside,
  safeJoin,
  sanitizeFileName,
  slugify,
  uniqueFilePath,
} from '../../src/core/paths.js';

describe('paths', () => {
  it('joins inside home and rejects traversal/absolute paths', () => {
    const home = path.resolve('C:/tmp/home');
    expect(safeJoin(home, 'library', 'a b')).toBe(path.join(home, 'library', 'a b'));
    expect(() => safeJoin(home, '../secret')).toThrow(/inside the Inspiring Agent library/);
    expect(() => safeJoin(home, path.resolve(home, '..', 'outside'))).toThrow(
      /inside the Inspiring Agent library/,
    );
    expect(isInside(home, path.join(home, 'library'))).toBe(true);
    expect(isInside(home, 'C:/other')).toBe(false);
  });

  it('sanitises names and slugifies', () => {
    expect(sanitizeFileName('  a/b\\c\u0000.txt  ')).toBe('abc.txt');
    expect(() => sanitizeFileName('..')).toThrow(/Invalid name/);
    expect(() => sanitizeFileName('')).toThrow(/Invalid name/);
    expect(slugify('Launch Videos / SaaS!')).toBe('launch-videos-saas');
    expect(deriveTitle('my-file_name.mp4')).toBe('my file name');
  });

  it('writes atomically and suffixes collisions', async () => {
    const dir = await fs.mkdtemp(path.join(process.cwd(), '.tmp-paths-'));
    try {
      const file = path.join(dir, 'note.txt');
      await atomicWriteFile(file, 'hello');
      expect(await fs.readFile(file, 'utf8')).toBe('hello');
      const second = await uniqueFilePath(file);
      expect(second).toBe(path.join(dir, 'note-2.txt'));
      await atomicWriteFile(path.join(dir, 'media.mp4'), 'x');
      const media = await uniqueFilePath(path.join(dir, 'media.mp4'));
      expect(media).toMatch(/media-2\.mp4$/);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
