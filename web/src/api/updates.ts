import { api } from './client.js';

const CACHE_KEY = 'iam-update-check';

export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
}

function compare(a: string, b: string): number {
  const left = a.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const right = b.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Checks npm once per day (or on demand). Failures are silent — the library
 * works fully offline. This is the only non-local request the dashboard makes.
 */
export async function checkForUpdates(force = false): Promise<UpdateInfo | null> {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached && !force) {
      const parsed = JSON.parse(cached) as UpdateInfo & { at: number };
      if (Date.now() - parsed.at < 24 * 60 * 60 * 1000) return parsed;
    }
    const health = await api.health();
    // The search endpoint returns 200 even before the package is published.
    const response = await fetch(
      'https://registry.npmjs.org/-/v1/search?text=@swastiksinghdev/inspiring-agent-mcp&size=5',
      { cache: 'no-store' },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      objects?: Array<{ package: { name: string; version: string } }>;
    };
    const published = data.objects?.find((entry) => entry.package.name === '@swastiksinghdev/inspiring-agent-mcp');
    const latest = published?.package.version;
    if (!latest) return null;
    const info: UpdateInfo = {
      current: health.version,
      latest,
      available: compare(latest, health.version) > 0,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...info, at: Date.now() }));
    return info;
  } catch {
    return null;
  }
}
