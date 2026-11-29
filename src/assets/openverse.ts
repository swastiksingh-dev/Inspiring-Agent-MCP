import { AppError } from '../types.js';
import { listFonts, type FontAsset } from './fonts.js';
import { listTexts, type TextAsset } from './text.js';

/** Images/audio come from Openverse; fonts and copy are bundled locally. */
export type AssetKind = 'image' | 'audio' | 'font' | 'text';
export type AssetItem = AssetResult | FontAsset | TextAsset;

export interface AssetResult {
  id: string;
  title: string;
  url: string;
  thumbnail: string | null;
  license: string;
  licenseVersion: string | null;
  creator: string | null;
  source: string | null;
  attribution: string;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
}

const ENDPOINT: Record<'image' | 'audio', string> = {
  image: 'https://api.openverse.org/v1/images/',
  audio: 'https://api.openverse.org/v1/audio/',
};

interface OpenverseItem {
  id?: unknown;
  title?: unknown;
  url?: unknown;
  thumbnail?: unknown;
  license?: unknown;
  license_version?: unknown;
  creator?: unknown;
  source?: unknown;
  foreign_landing_url?: unknown;
  duration?: unknown;
  width?: unknown;
  height?: unknown;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanLicense(raw: string): string {
  return str(raw) || 'unknown';
}

/** Map a raw Openverse item to a compact, agent-safe result with a credit line. */
export function mapAsset(kind: AssetKind, item: OpenverseItem): AssetResult {
  const title = str(item.title) || 'Untitled';
  const creator = str(item.creator) || null;
  const license = cleanLicense(str(item.license));
  const version = str(item.license_version) || null;
  const source = str(item.source) || str(item.foreign_landing_url) || null;
  const parts = [`"${title}"`];
  if (creator) parts.push(`by ${creator}`);
  parts.push(`${license}${version ? ` ${version}` : ''}`);
  if (source) parts.push(`via ${source}`);
  return {
    id: str(item.id),
    title,
    url: str(item.url),
    thumbnail: str(item.thumbnail) || null,
    license,
    licenseVersion: version,
    creator,
    source,
    attribution: `${parts.join(' — ')}. Verify the license before publishing.`,
    ...(kind === 'audio' ? { durationSec: typeof item.duration === 'number' ? item.duration : null } : {}),
    ...(kind === 'image'
      ? {
          width: typeof item.width === 'number' ? item.width : null,
          height: typeof item.height === 'number' ? item.height : null,
        }
      : {}),
  };
}

export interface AssetSearchOptions {
  query: string;
  license?: string;
  limit?: number;
}

/** Search Openverse. Returns only public metadata — nothing is downloaded here. */
export async function searchAssets(
  kind: AssetKind,
  options: AssetSearchOptions,
): Promise<{ kind: AssetKind; query: string; total: number; results: AssetItem[]; note: string }> {
  const query = options.query.trim();
  if (!query) {
    throw new AppError('VALIDATION_ERROR', 400, 'Enter a search term for the asset you need.');
  }
  if (kind === 'font') {
    const results = await listFonts(query);
    return {
      kind,
      query,
      total: results.length,
      results,
      note: 'Bundled locally with their free licences. Copy the font files into the project before rendering.',
    };
  }
  if (kind === 'text') {
    const results = listTexts(query);
    return {
      kind,
      query,
      total: results.length,
      results,
      note: 'Tested copy patterns. Keep the user’s real wording when they give you any.',
    };
  }
  const limit = Math.max(1, Math.min(20, options.limit ?? 8));
  // Only these licenses are accepted, so a caller cannot smuggle in a filter string.
  const requested = (options.license ?? 'cc0,pdm')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter((value) => ['cc0', 'pdm', 'by', 'by-sa', 'by-nc'].includes(value));
  const license = requested.length ? requested.join(',') : 'cc0,pdm';
  const url = new URL(ENDPOINT[kind]);
  url.searchParams.set('q', query);
  url.searchParams.set('license', license);
  url.searchParams.set('page_size', String(limit));

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'user-agent': 'InspiringAgent/1.0 (local creative library)' },
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
  } catch (error) {
    throw new AppError(
      'INTERNAL',
      502,
      `Could not reach the free asset catalogue. ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
  if (!response.ok) {
    throw new AppError(
      'INTERNAL',
      502,
      `The free asset catalogue returned ${response.status}. Try a different search or check your connection.`,
    );
  }
  const payload = (await response.json().catch(() => null)) as
    | { results?: OpenverseItem[]; result_count?: number }
    | null;
  const results = (payload?.results ?? [])
    .map((item) => mapAsset(kind, item))
    .filter((item) => Boolean(item.url));
  return {
    kind,
    query,
    total: typeof payload?.result_count === 'number' ? payload.result_count : results.length,
    results,
    note:
      kind === 'audio'
        ? 'Prefer cc0/pdm. Credit "by" and "by-sa" sounds, and check share-alike terms before publishing.'
        : 'Prefer cc0/pdm. Credit "by" and "by-sa" images, and never use a trademark as your own mark.',
  };
}
