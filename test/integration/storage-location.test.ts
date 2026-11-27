import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readHomePointer } from '../../src/config.js';
import { createHarness } from './harness.js';

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

describe('storage location', () => {
  it('moves the whole library, remembers the choice and rejects nested paths', async () => {
    const h = await createHarness();
    let target = '';
    try {
      target = await fs.mkdtemp(path.join(os.tmpdir(), 'inspiring-moved-'));
      await fs.rm(target, { recursive: true, force: true });

      const created = await fetch(`${h.url}/api/folders`, postJson({ name: 'Move me' }));
      expect(created.status).toBe(201);

      const response = await fetch(`${h.url}/api/settings/move-library`, postJson({ newPath: target }));
      expect(response.status).toBe(200);

      const settings = (await (await fetch(`${h.url}/api/settings`)).json()) as {
        libraryLocation: string;
      };
      expect(settings.libraryLocation).toBe(path.resolve(target));
      expect(h.config.homeDir).toBe(path.resolve(target));
      expect(
        (await fs.stat(path.join(target, 'library', 'Move me', 'taste.md'))).isFile(),
      ).toBe(true);
      expect((await fs.stat(path.join(target, 'index.db'))).isFile()).toBe(true);
      expect(readHomePointer()).toBe(path.resolve(target));

      const nested = await fetch(
        `${h.url}/api/settings/move-library`,
        postJson({ newPath: path.join(target, 'inside') }),
      );
      expect(nested.status).toBe(400);
    } finally {
      await h.close();
      if (target) await fs.rm(target, { recursive: true, force: true });
    }
  });
});
