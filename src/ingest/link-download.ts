import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { Quality, Ytdl } from '@distube/ytdl-core';
import ffmpegPath from 'ffmpeg-static';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createItem, writeSidecar } from '../core/items.js';
import { safeJoin, sanitizeFileName, uniqueFilePath } from '../core/paths.js';
import { getFolderById, getItemById, insertJob, updateItemRow } from '../db/repos.js';
import { permanentDeleteItem } from '../core/trash.js';
import { AppError, type CoreContext, type Item } from '../types.js';
import { validateFile } from './validate.js';

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const binaryName = (): string => (process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
const FALLBACK = 'Upload the file instead.';

export interface DownloadDeps {
  enqueue: (item: Item) => Promise<{ jobId: string }>;
}

/** Exact-host map. Substring matching would let `evil-youtube.com` through. */
const HOSTS: Record<string, string[]> = {
  youtube: ['youtube.com', 'youtu.be'],
  x: ['x.com', 'twitter.com'],
  pinterest: ['pinterest.com', 'pin.it'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
  vimeo: ['vimeo.com'],
};

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

function hostMatches(hostname: string, names: string[]): boolean {
  return names.some((name) => hostname === name || hostname.endsWith(`.${name}`));
}

/**
 * Reject every address class that could reach a local/private service.
 * Loopback, RFC1918, link-local, CGMAT and IPv6 unique-local are all blocked.
 */
export function isBlockedAddress(raw: string): boolean {
  const ip = raw.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 127) return true; // unspecified + loopback 127/8
    if (a === 10) return true; // RFC1918 10/8
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918 172.16/12
    if (a === 192 && b === 168) return true; // RFC1918 192.168/16
    if (a === 169 && b === 254) return true; // link-local 169.254/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    if (a === 192 && b === 0) return true; // IETF protocol assignments
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true; // unspecified + loopback
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
    if (mapped?.[1]) return isBlockedAddress(mapped[1]); // IPv4-mapped
    const first = Number.parseInt(ip.split(':')[0] || '0', 16);
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    return false;
  }
  return true; // Unparseable addresses fail closed.
}

/** Cheap synchronous URL checks (scheme, credentials, literal private IPs). */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'That does not look like a valid link.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Only http and https links can be downloaded.');
  }
  if (url.username || url.password) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Links with embedded credentials are not supported. ${FALLBACK}`,
    );
  }
  const host = hostnameOf(url);
  if (host === 'localhost' || host.endsWith('.localhost')) {
    throw new AppError('VALIDATION_ERROR', 400, `Links must point to public websites. ${FALLBACK}`);
  }
  if (net.isIP(host) && isBlockedAddress(host)) {
    throw new AppError('VALIDATION_ERROR', 400, `Links must point to public websites. ${FALLBACK}`);
  }
  return url;
}

/** Resolve DNS and reject if *any* answer points at a private/local network. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const url = assertSafeUrl(raw);
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostnameOf(url), { all: true });
  } catch {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Could not resolve that link. Check the URL or ${FALLBACK.toLowerCase()}`,
    );
  }
  if (addresses.length === 0 || addresses.some((entry) => isBlockedAddress(entry.address))) {
    throw new AppError('VALIDATION_ERROR', 400, `Links must point to public websites. ${FALLBACK}`);
  }
  return url;
}

/**
 * fetch() with manual redirects: every hop is re-validated (URL + DNS + IP)
 * before a connection is made, closing the DNS-rebinding / redirect SSRF gap.
 */
export async function safeFetch(rawUrl: string, init: RequestInit = {}): Promise<Response> {
  let current = rawUrl;
  for (let hop = 0; hop <= 5; hop += 1) {
    await assertPublicUrl(current);
    const response = await fetch(current, {
      ...init,
      redirect: 'manual',
      signal: init.signal ?? AbortSignal.timeout(30_000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) {
        throw new AppError(
          'VALIDATION_ERROR',
          400,
          `The link redirected without a destination. ${FALLBACK}`,
        );
      }
      current = new URL(location, current).toString();
      continue;
    }
    return response;
  }
  throw new AppError(
    'VALIDATION_ERROR',
    400,
    `The link redirected too many times. ${FALLBACK}`,
  );
}

function run(binary: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = (stdout + chunk.toString()).slice(-8000);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-8000);
    });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function version(binary: string): Promise<string> {
  try {
    const result = await run(binary, ['--version']);
    return result.stdout.trim().split('\n')[0]?.trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}

export function binaryPath(ctx: CoreContext): string {
  return safeJoin(ctx.config.toolsDir, binaryName());
}

export async function downloaderStatus(ctx: CoreContext): Promise<{
  installed: boolean;
  version: string | null;
  path: string | null;
}> {
  const file = binaryPath(ctx);
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error('not a file');
    return { installed: true, version: await version(file), path: file };
  } catch {
    return { installed: false, version: null, path: null };
  }
}

export async function ensureDownloader(ctx: CoreContext): Promise<string> {
  const file = binaryPath(ctx);
  try {
    await fs.access(file);
    return file;
  } catch {
    try {
      await updateDownloader(ctx);
      return file;
    } catch {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `The downloader needs updating. Click 'Update downloader' and try again. ${FALLBACK}`,
      );
    }
  }
}

export async function updateDownloader(ctx: CoreContext): Promise<{ version: string }> {
  await fs.mkdir(ctx.config.toolsDir, { recursive: true });
  const response = await safeFetch(`${RELEASE}${binaryName()}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) {
    throw new AppError('INTERNAL', 500, `Could not download the update. ${FALLBACK}`);
  }
  const file = binaryPath(ctx);
  const temp = `${file}.download-${process.pid}`;
  await pipeline(
    Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]),
    await fs.open(temp, 'w').then((handle) => handle.createWriteStream()),
  );
  if (process.platform !== 'win32') await fs.chmod(temp, 0o755);
  await fs.rename(temp, file);
  return { version: await version(file) };
}

/** Platform tag used by the dashboard badge (exact host matching). */
export function platformOf(raw: string): string {
  const host = hostnameOf(assertSafeUrl(raw));
  for (const [platform, names] of Object.entries(HOSTS)) {
    if (hostMatches(host, names)) return platform;
  }
  return 'link';
}

/** Map known failures to the spec's actionable messages, each with a fallback. */
function actionableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/private|login|sign.?in|authentication required/i.test(raw)) {
    return 'This video is private or requires login. Download it manually and upload the file instead.';
  }
  if (/429|rate.?limit|too many requests/i.test(raw)) {
    return 'The site is rate-limiting downloads. Wait a minute and try again, or upload the file instead.';
  }
  if (/removed|unavailable|not available|gone away|404/i.test(raw)) {
    return 'This video was removed or is unavailable. Check the link, or upload the file instead.';
  }
  if (/unsupported url/i.test(raw)) {
    return `Only X/Twitter and YouTube links are supported in v1. ${FALLBACK}`;
  }
  if (/timeout|timed out|network|econnreset|enotfound|socket hang/i.test(raw)) {
    return 'Download timed out. Check your connection and try again, or upload the file instead.';
  }
  if (error instanceof AppError) return `${error.message} ${FALLBACK}`;
  return `${raw.slice(0, 200)} ${FALLBACK}`;
}

/** Last-resort fallback: find a media URL in the page's Open Graph / HTML. */
async function extractMediaUrl(rawUrl: string): Promise<string | null> {
  try {
    const response = await safeFetch(rawUrl, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; InspiringAgent/1.0)' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, 500_000);
    const isX = hostMatches(hostnameOf(new URL(rawUrl)), HOSTS['x'] ?? []);
    const videoPattern = /["'](https?:\\?\/\\?\/[^"']*?(?:video\.twimg\.com|pbs\.twimg\.com)[^"']+?\.mp4(?:\?[^"']*)?)["']/i;
    const patterns = [
      ...(isX ? [videoPattern] : []),
      /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image|og:video|twitter:player)["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|og:video)["']/i,
      /["'](https?:\\?\/\\?\/[^"']+?\.(?:mp4|jpg|jpeg|png|gif|webp))(?:\?[^"']*)?["']/i,
      /<video[^>]+src=["']([^"']+)["']/i,
    ];
    for (const pattern of patterns) {
      const match = pattern.exec(html);
      if (!match?.[1]) continue;
      const candidate = match[1].replace(/\\\//g, '/');
      const resolved = new URL(candidate, rawUrl);
      assertSafeUrl(resolved.toString()); // scheme + literal-IP check
      await assertPublicUrl(resolved.toString()); // DNS re-check on the hop
      return resolved.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/** Find the real MP4 for an X/Twitter video without an external binary. */
async function extractXVideo(rawUrl: string): Promise<string | null> {
  const id = /\/status\/(\d+)/.exec(new URL(rawUrl).pathname)?.[1];
  if (!id) return null;
  const providers = [
    `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en`,
    `https://api.fxtwitter.com/i/status/${id}`,
    `https://api.vxtwitter.com/i/status/${id}`,
  ];
  for (const provider of providers) {
    try {
      const response = await safeFetch(provider, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; InspiringAgent/1.0)' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as Record<string, unknown>;
      const tweet = (json.tweet ?? json) as Record<string, unknown>;
      const variants: Array<{ url?: unknown; bitrate?: unknown }> = [
        ...((tweet.video as { variants?: Array<{ url?: unknown; bitrate?: unknown }> } | undefined)
          ?.variants ?? []),
        ...((tweet.mediaDetails as Array<{ video_info?: { variants?: Array<{ url?: unknown; bitrate?: unknown }> } }> | undefined) ?? [])
          .flatMap((media) => media?.video_info?.variants ?? []),
        ...((tweet.media as { videos?: Array<{ url?: unknown; bitrate?: unknown }> } | undefined)
          ?.videos ?? []),
      ];
      const mp4 = variants
        .filter((variant) => typeof variant.url === 'string' && variant.url.includes('.mp4'))
        .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0))[0];
      if (typeof mp4?.url === 'string') {
        const resolved = new URL(mp4.url.replace(/\\\//g, '/'));
        await assertPublicUrl(resolved.toString());
        return resolved.toString();
      }
    } catch {
      // Try the next provider.
    }
  }
  return null;
}

const DIRECT_MEDIA = /\.(mp4|m4v|webm|mov|jpg|jpeg|png|gif|webp|avif|pdf)$/i;

function mediaType(ext: string): Item['type'] {
  const value = ext.replace('.', '').toLowerCase();
  if (['mp4', 'm4v', 'webm', 'mov'].includes(value)) return 'video';
  if (value === 'gif') return 'gif';
  if (['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(value)) return 'image';
  return 'pdf';
}

interface LinkJobSpec {
  ctx: CoreContext;
  deps: DownloadDeps;
  jobId: string;
  rawUrl: string;
  url: URL;
  /** Pre-created agent item (already in the Inbox), or null for REST links. */
  item: Item | null;
  agentName: string;
  inboxDir: string;
  folderDir: string | null;
  useInbox: boolean;
  folderId: string | null;
  sourceUrl: string;
  base: string;
  title?: string;
  description?: string;
}

/** Persist a successful download on the item and start its analysis. */
async function finalizeItem(
  ctx: CoreContext,
  deps: DownloadDeps,
  item: Item,
  result: { type: Item['type']; filePath: string; sizeBytes: number; originalName?: string },
): Promise<Item> {
  const analysisStatus = ['video', 'image', 'gif'].includes(result.type) ? 'pending' : 'done';
  updateItemRow(ctx.db, item.id, {
    type: result.type,
    filePath: result.filePath,
    sizeBytes: result.sizeBytes,
    analysisStatus,
    analysisError: null,
  });
  const updated = getItemById(ctx.db, item.id) ?? item;
  await writeSidecar(ctx, updated, result.originalName ?? updated.originalName ?? null);
  if (updated.analysisStatus === 'pending') {
    try {
      await deps.enqueue(updated);
    } catch (error) {
      // A failed enqueue must not leave a permanently “analysing” item behind.
      const message = actionableError(error);
      const now = new Date().toISOString();
      insertJob(ctx.db, {
        id: randomUUID(),
        itemId: item.id,
        kind: updated.type,
        status: 'failed',
        attempts: 3,
        lastError: message,
        createdAt: now,
        updatedAt: now,
      });
      updateItemRow(ctx.db, item.id, { analysisStatus: 'failed', analysisError: message });
      await writeSidecar(ctx, getItemById(ctx.db, item.id) ?? updated);
    }
  }
  return updated;
}

/** Plain media URLs download without yt-dlp and land in the Inbox with progress. */
async function downloadDirect(spec: LinkJobSpec, rawUrl: string, url: URL): Promise<void> {
  const { ctx, deps } = spec;
  const ext = (url.pathname.match(DIRECT_MEDIA)?.[0] ?? '.mp4').toLowerCase();
  const name = sanitizeFileName(`${spec.base}${ext}`);
  const dir = spec.inboxDir;
  const finalPath = await uniqueFilePath(safeJoin(dir, name));
  const tempPath = safeJoin(dir, `.${name}.part`);
  const relative = path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/');
  await fs.mkdir(dir, { recursive: true });

  let createdHere = false;
  let item = spec.item;
  if (!item) {
    item = await createItem(ctx, {
      type: mediaType(ext),
      title: spec.title ?? hostnameOf(url).replace(/^www\./, ''),
      description: spec.title ? (spec.description ?? '') : `Downloading from ${hostnameOf(url)}…`,
      filePath: relative,
      status: 'inbox',
      sourceUrl: spec.sourceUrl,
      analysisStatus: 'pending',
      originalName: name,
      createdBy: 'agent',
      agentName: spec.agentName,
      folderId: spec.folderId,
    });
    createdHere = true;
  }
  spec.item = item;
  ctx.events.emit('link.progress', { jobId: spec.jobId, id: item.id, url: rawUrl, percent: 0 });

  try {
    const response = await safeFetch(rawUrl, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; InspiringAgent/1.0)' },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok || !response.body) {
      throw new AppError('UNPROCESSABLE_ENTITY', 422, `The link did not return a file. ${FALLBACK}`);
    }
    const total = Number(response.headers.get('content-length') ?? 0);
    let received = 0;
    let lastPercent = -5;
    const handle = await fs.open(tempPath, 'w');
    for await (const chunk of Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0])) {
      await handle.write(chunk);
      received += (chunk as Buffer).length;
      if (received > ctx.config.uploadLimitBytes) {
        await handle.close();
        throw new AppError('PAYLOAD_TOO_LARGE', 413, `The linked file exceeds the upload limit. ${FALLBACK}`);
      }
      const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : -1;
      if (percent >= lastPercent + 5 || percent === 100) {
        lastPercent = percent;
        ctx.events.emit('link.progress', { jobId: spec.jobId, id: item.id, url: rawUrl, percent });
      }
    }
    await handle.close();
    const probe = await fs.open(tempPath, 'r');
    const head = Buffer.alloc(32);
    await probe.read(head, 0, 32, 0);
    await probe.close();
    const validation = validateFile({
      fileName: name,
      sizeBytes: received,
      uploadLimitBytes: ctx.config.uploadLimitBytes,
      head,
    });
    await fs.rename(tempPath, finalPath);
    const updated = await finalizeItem(ctx, deps, item, {
      type: validation.type,
      filePath: relative,
      sizeBytes: received,
      originalName: name,
    });
    ctx.events.emit('link.completed', { jobId: spec.jobId, id: updated.id, url: rawUrl, percent: 100 });
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    if (createdHere) {
      await fs.unlink(finalPath).catch(() => undefined);
      await fs.unlink(safeJoin(ctx.config.homeDir, `${relative.replace(/\.[^.]+$/, '')}.item.json`)).catch(() => undefined);
      await permanentDeleteItem(ctx, item.id).catch(() => undefined);
    }
    throw error;
  }
}

/** YouTube via a pure-JS extractor — no external binary or GitHub access. */
async function downloadYouTube(spec: LinkJobSpec, rawUrl: string): Promise<void> {
  const { ctx, deps } = spec;
  const name = sanitizeFileName(`${spec.base}.mp4`);
  const finalPath = await uniqueFilePath(safeJoin(spec.inboxDir, name));
  const tempPath = safeJoin(spec.inboxDir, `.${name}.part`);
  const relative = path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/');
  await fs.mkdir(spec.inboxDir, { recursive: true });

  const ytdl = new Ytdl();
  const info = await ytdl.getInfo(rawUrl);
  const title = (info.videoDetails?.title ?? 'YouTube video').slice(0, 120);

  let createdHere = false;
  let item = spec.item;
  if (!item) {
    item = await createItem(ctx, {
      type: 'video',
      title: spec.title ?? title,
      description: spec.description ?? 'Agent saved this from YouTube. Review and approve to keep it.',
      filePath: relative,
      status: 'inbox',
      sourceUrl: spec.sourceUrl,
      analysisStatus: 'pending',
      createdBy: 'agent',
      agentName: spec.agentName,
      folderId: spec.folderId,
      originalName: name,
    });
    createdHere = true;
  }
  spec.item = item;
  ctx.events.emit('link.progress', { jobId: spec.jobId, id: item.id, url: rawUrl, percent: 0 });

  try {
    // YouTube serves video and audio separately for high quality. Download
    // both, then mux them so the saved file actually has sound.
    const videoStream = ytdl.download(rawUrl, {
      quality: Quality.Highest,
      filter: (format) => Boolean(format.hasVideo),
    });
    const audioStream = ytdl.download(rawUrl, {
      quality: Quality.Highest,
      filter: (format) => Boolean(format.hasAudio),
    });
    const videoTemp = `${tempPath}.video`;
    const audioTemp = `${tempPath}.audio`;
    let received = 0;
    let lastPercent = -5;
    const total = info.formats
      .filter((format) => format.hasVideo || format.hasAudio)
      .reduce((sum, format) => sum + Number(format.contentLength ?? 0), 0);

    const save = async (stream: NodeJS.ReadableStream, target: string) => {
      const handle = await fs.open(target, 'w');
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        await handle.write(chunk);
        received += chunk.length;
        if (received > ctx.config.uploadLimitBytes) {
          await handle.close();
          throw new AppError('PAYLOAD_TOO_LARGE', 413, `The linked file exceeds the upload limit. ${FALLBACK}`);
        }
        const percent = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : -1;
        if (percent >= lastPercent + 5) {
          lastPercent = percent;
          ctx.events.emit('link.progress', { jobId: spec.jobId, id: item.id, url: rawUrl, percent });
        }
      }
      await handle.close();
    };
    await Promise.all([save(videoStream, videoTemp), save(audioStream, audioTemp)]);

    const muxed = await run((ffmpegPath as unknown as string) ?? 'ffmpeg', [
      '-y', '-i', videoTemp, '-i', audioTemp,
      '-c:v', 'copy', '-c:a', 'aac', '-shortest', '-f', 'mp4', tempPath,
    ]);
    if (muxed.code !== 0) throw new Error(`Could not combine video and audio. ${muxed.stderr.slice(-160)}`);
    await fs.unlink(videoTemp).catch(() => undefined);
    await fs.unlink(audioTemp).catch(() => undefined);
    const stat = await fs.stat(tempPath);
    const probe = await fs.open(tempPath, 'r');
    const head = Buffer.alloc(32);
    await probe.read(head, 0, 32, 0);
    await probe.close();
    validateFile({ fileName: name, sizeBytes: stat.size, uploadLimitBytes: ctx.config.uploadLimitBytes, head });
    await fs.rename(tempPath, finalPath);
    const updated = await finalizeItem(ctx, deps, item, {
      type: 'video',
      filePath: relative,
      sizeBytes: stat.size,
      originalName: name,
    });
    ctx.events.emit('link.completed', { jobId: spec.jobId, id: updated.id, url: rawUrl, percent: 100 });
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    await fs.unlink(`${tempPath}.video`).catch(() => undefined);
    await fs.unlink(`${tempPath}.audio`).catch(() => undefined);
    if (createdHere) {
      await fs.unlink(finalPath).catch(() => undefined);
      await fs.unlink(safeJoin(ctx.config.homeDir, `${relative.replace(/\.[^.]+$/, '')}.item.json`)).catch(() => undefined);
      await permanentDeleteItem(ctx, item.id).catch(() => undefined);
    }
    throw error;
  }
}

/** yt-dlp fallback for hosts without a metadata API. */
async function downloadWithYtdlp(spec: LinkJobSpec): Promise<void> {
  const { ctx, deps } = spec;
  const binary = await ensureDownloader(ctx);
  const dir = spec.useInbox ? spec.inboxDir : (spec.folderDir ?? spec.inboxDir);
  await fs.mkdir(dir, { recursive: true });
  const template = safeJoin(dir, `${spec.base}.%(ext)s`);
  const result = await run(binary, [
    '--no-playlist',
    ...(platformOf(spec.rawUrl) === 'x'
      ? ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4']
      : ['-f', 'best[ext=mp4]/best']),
    '-o',
    template,
    '--print',
    'after_move:filepath',
    spec.rawUrl,
  ]);
  if (result.code !== 0) {
    throw new AppError('UNPROCESSABLE_ENTITY', 422, actionableError(result.stderr));
  }
  const files = (await fs.readdir(dir))
    .filter((name) => name.startsWith(`${spec.base}.`))
    .sort();
  if (files.length === 0) throw new AppError('INTERNAL', 500, `Download produced no file. ${FALLBACK}`);
  const chosen = files.find((name) => name.endsWith('.mp4')) ?? files[0] ?? '';
  const absolute = safeJoin(dir, chosen);
  const stat = await fs.stat(absolute);
  const handle = await fs.open(absolute, 'r');
  const head = Buffer.alloc(32);
  await handle.read(head, 0, 32, 0);
  await handle.close();
  const validation = validateFile({
    fileName: chosen,
    sizeBytes: stat.size,
    uploadLimitBytes: ctx.config.uploadLimitBytes,
    head,
  });
  const relative = path.relative(ctx.config.homeDir, absolute).split(path.sep).join('/');
  let createdHere = false;
  let item = spec.item;
  if (!item) {
    item = await createItem(ctx, {
      type: validation.type,
      title: spec.title ?? hostnameOf(spec.url).replace(/^www\./, ''),
      description: spec.description ?? `Agent saved this from ${hostnameOf(spec.url)}. Review and approve to keep it.`,
      filePath: relative,
      folderId: spec.folderId,
      status: 'inbox',
      sizeBytes: stat.size,
      sourceUrl: spec.sourceUrl,
      analysisStatus: ['video', 'image', 'gif'].includes(validation.type) ? 'pending' : 'done',
      createdBy: 'agent',
      agentName: spec.agentName,
      originalName: chosen,
    });
    createdHere = true;
  }
  spec.item = item;
  const updated = await finalizeItem(ctx, deps, item, {
    type: validation.type,
    filePath: relative,
    sizeBytes: stat.size,
    originalName: chosen,
  });
  ctx.events.emit('link.completed', { jobId: spec.jobId, id: updated.id, url: spec.rawUrl });
  if (createdHere) spec.item = updated;
}

/** Background worker: every error is caught so no promise rejects unhandled. */
async function runLinkDownload(spec: LinkJobSpec): Promise<void> {
  const { ctx, rawUrl, url } = spec;
  let triedDirect = false;
  try {
    ctx.events.emit('link.progress', { jobId: spec.jobId, url: rawUrl, phase: 'downloading', percent: 0 });
    // Resolve and re-check the IP before the first connection.
    await assertPublicUrl(rawUrl);

    if (DIRECT_MEDIA.test(url.pathname)) {
      triedDirect = true;
      await downloadDirect(spec, rawUrl, url);
      return;
    }
    const platform = platformOf(rawUrl);
    if (platform === 'youtube') {
      triedDirect = true;
      await downloadYouTube(spec, rawUrl);
      return;
    }
    if (platform === 'x') {
      const media = await extractXVideo(rawUrl);
      if (media) {
        triedDirect = true;
        await downloadDirect(spec, media, new URL(media));
        return;
      }
    }
    if (!['vimeo', 'tiktok'].includes(platform)) {
      const media = await extractMediaUrl(rawUrl);
      if (media) {
        triedDirect = true;
        await downloadDirect(spec, media, new URL(media));
        return;
      }
    }
    await downloadWithYtdlp(spec);
  } catch (error) {
    // Sites like Pinterest and X often expose the original image in Open
    // Graph tags. Try that once before reporting failure.
    if (!triedDirect) {
      const media = await extractMediaUrl(rawUrl).catch(() => null);
      if (media) {
        try {
          await downloadDirect(spec, media, new URL(media));
          return;
        } catch {
          // fall through to the actionable failure message
        }
      }
    }
    const message = actionableError(error);
    try {
      // A strategy may have rolled back its own item after failing; only mark
      // an item that still exists so we never resurrect an orphan sidecar.
      if (spec.item && getItemById(ctx.db, spec.item.id)) {
        updateItemRow(ctx.db, spec.item.id, { analysisStatus: 'failed', analysisError: message });
        const failed = getItemById(ctx.db, spec.item.id);
        if (failed) await writeSidecar(ctx, failed);
      }
      ctx.events.emit('link.failed', { jobId: spec.jobId, url: rawUrl, error: message });
      if (ctx.config.logLevel === 'debug') console.error('[link-download]', message);
    } catch {
      // Test harness may have closed the DB already — never reject unhandled.
    }
  }
}

/**
 * Download a linked video with yt-dlp, create an item and enqueue analysis.
 * Work runs in the background; progress/failure arrive over SSE.
 */
export function downloadLink(
  ctx: CoreContext,
  deps: DownloadDeps,
  rawUrl: string,
  folderId: string,
): string {
  const url = assertSafeUrl(rawUrl);
  const folder = getFolderById(ctx.db, folderId);
  if (!folder || folder.trashed) {
    throw new AppError('NOT_FOUND', 404, `Folder '${folderId}' not found.`);
  }
  const jobId = randomUUID();
  const platform = platformOf(rawUrl);
  const base = sanitizeFileName(`${platform}-${Date.now().toString(36)}`);
  void runLinkDownload({
    ctx,
    deps,
    jobId,
    rawUrl,
    url,
    item: null,
    agentName: 'link-download',
    inboxDir: ctx.config.inboxDir,
    folderDir: safeJoin(ctx.config.libraryDir, folder.path),
    useInbox: true,
    folderId,
    sourceUrl: rawUrl,
    base,
  });
  return jobId;
}

/**
 * Agent `save_item({ kind: 'url' })` entry point. The item is created by the
 * caller (core/inbox.ts) with status=inbox, created_by=agent and the real
 * client name; this function only fills it with downloaded media in the
 * background. Returns the SSE job id.
 *
 * When `deps` is omitted (e.g. an MCP caller that does not expose the queue),
 * a failed analysis job row is recorded so the user can run “Retry analysis”
 * from the dashboard — an item is never left with a dangling pending state.
 */
export function ingestAgentLink(
  ctx: CoreContext,
  deps: DownloadDeps | undefined,
  rawUrl: string,
  item: Item,
): string {
  const url = assertSafeUrl(rawUrl);
  const jobId = randomUUID();
  const effectiveDeps: DownloadDeps = deps ?? {
    enqueue: async (target) => {
      const now = new Date().toISOString();
      const id = randomUUID();
      insertJob(ctx.db, {
        id,
        itemId: target.id,
        kind: target.type,
        status: 'failed',
        attempts: 3,
        lastError: 'Analysis could not be queued automatically. Use Retry analysis from the item detail.',
        createdAt: now,
        updatedAt: now,
      });
      return { jobId: id };
    },
  };
  void runLinkDownload({
    ctx,
    deps: effectiveDeps,
    jobId,
    rawUrl,
    url,
    item,
    agentName: item.agentName ?? 'unknown-agent',
    inboxDir: ctx.config.inboxDir,
    folderDir: null,
    useInbox: true,
    folderId: item.folderId,
    sourceUrl: item.sourceUrl ?? rawUrl,
    base: sanitizeFileName(`${platformOf(rawUrl)}-${item.id.slice(0, 8)}`),
  });
  return jobId;
}
