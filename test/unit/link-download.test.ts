import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns/promises';
import {
  assertPublicUrl,
  assertSafeUrl,
  isBlockedAddress,
  platformOf,
  safeFetch,
} from '../../src/ingest/link-download.js';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '8.8.8.8', family: 4 }]),
}));

const mockedLookup = vi.mocked(lookup);

beforeEach(() => {
  mockedLookup.mockReset();
  mockedLookup.mockResolvedValue([{ address: '8.8.8.8', family: 4 }] as unknown as Awaited<ReturnType<typeof lookup>>);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('link SSRF guards (no network calls)', () => {
  it('blocks loopback, RFC1918, link-local, CGNAT and IPv6 local addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '127.1',
      '0.0.0.0',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.4',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      '[::1]',
      '::',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888']) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });

  it('rejects literal private URLs, localhost, credentials and non-http schemes', () => {
    for (const url of [
      'http://127.0.0.1/x',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/x',
      'http://10.0.0.1/x',
      'http://192.168.1.4/x',
      'http://172.16.0.1/x',
      'http://localhost/x',
      'http://api.localhost/x',
      'ftp://example.com/x',
      'http://user:pass@example.com/x',
    ]) {
      expect(() => assertSafeUrl(url), url).toThrow();
    }
    expect(assertSafeUrl('https://example.com/clip.mp4').hostname).toBe('example.com');
  });

  it('re-resolves DNS and rejects public hostnames that point at private IPs', async () => {
    await expect(assertPublicUrl('https://example.com/clip.mp4')).resolves.toBeInstanceOf(URL);
    mockedLookup.mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }] as unknown as Awaited<
      ReturnType<typeof lookup>
    >);
    await expect(assertPublicUrl('https://example.com/clip.mp4')).rejects.toThrow(
      /public websites/,
    );
  });

  it('re-validates every redirect hop before fetching it', async () => {
    const fetched: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Parameters<typeof fetch>[0]) => {
        fetched.push(String(input));
        return new Response(null, {
          status: 302,
          headers: { location: 'http://127.0.0.1/secret.jpg' },
        });
      }),
    );
    await expect(safeFetch('https://example.com/page')).rejects.toThrow(/public websites/);
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toContain('example.com/page');
  });
});

describe('exact host matching for link platforms', () => {
  it('maps exact hosts and subdomains only', () => {
    expect(platformOf('https://youtube.com/watch?v=1')).toBe('youtube');
    expect(platformOf('https://www.youtube.com/watch?v=1')).toBe('youtube');
    expect(platformOf('https://youtu.be/abc')).toBe('youtube');
    expect(platformOf('https://x.com/user/status/1')).toBe('x');
    expect(platformOf('https://twitter.com/user/status/1')).toBe('x');
    // Lookalikes must not be treated as a trusted platform.
    expect(platformOf('https://youtube.com.evil.example/watch?v=1')).toBe('link');
    expect(platformOf('https://evil-youtube.com/watch?v=1')).toBe('link');
    expect(platformOf('https://x.com.evil.example/user/status/1')).toBe('link');
    expect(platformOf('https://notx.com/user/status/1')).toBe('link');
  });
});
