import { spawn } from 'node:child_process';
import { Quality, Ytdl } from '@distube/ytdl-core';
import ffmpegPath from 'ffmpeg-static';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createItem, sidecarPath } from '../core/items.js';
import { atomicWriteJson, safeJoin, sanitizeFileName } from '../core/paths.js';
import { getFolderById, updateItemRow } from '../db/repos.js';
import { permanentDeleteItem } from '../core/trash.js';
import { AppError, type CoreContext, type Item } from '../types.js';
import { validateFile } from './validate.js';

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const binaryName = (): string => (process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');

interface DownloadDeps {
  enqueue: (item: Item) => Promise<{ jobId: string }>;
}

export function binaryPath(ctx: CoreContext): string {
  return safeJoin(ctx.config.toolsDir, binaryName());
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
      const text = chunk.toString();
      stdout = (stdout + text).slice(-8000);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr = (stderr + text).slice(-8000);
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
    await updateDownloader(ctx);
    return file;
  }
}

export async function updateDownloader(ctx: CoreContext): Promise<{ version: string }> {
  await fs.mkdir(ctx.config.toolsDir, { recursive: true });
  const response = await fetch(`${RELEASE}${binaryName()}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) {
    throw new AppError('INTERNAL', 500, 'Could not download the update. Upload the file instead.');
  }
  const file = binaryPath(ctx);
  const temp = `${file}.download-${process.pid}`;
  await pipeline(Readable.fromWeb(response.body), await fs.open(temp, 'w').then((handle) => handle.createWriteStream()));
  if (process.platform !== 'win32') await fs.chmod(temp, 0o755);
  await fs.rename(temp, file);
  return { version: await version(file) };
}

function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'That does not look like a valid link.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Only http and https links can be downloaded.');
  }
  const hostname = url.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
  ) {
    throw new AppError('VALIDATION_ERROR', 400, 'Links must point to public websites.');
  }
  return url;
}

/** Platform tag used by the dashboard badge. */
export function platformOf(raw: string): string {
  const hostname = assertSafeUrl(raw).hostname.toLowerCase();
  if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'youtube';
  if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'x';
  if (hostname.includes('pinterest')) return 'pinterest';
  if (hostname.includes('instagram')) return 'instagram';
  if (hostname.includes('tiktok')) return 'tiktok';
  if (hostname.includes('vimeo')) return 'vimeo';
  return 'link';
}

/** Last-resort fallback: find a media URL in the page's Open Graph / HTML. */
async function extractMediaUrl(rawUrl: string): Promise<string | null> {
  try {
    const response = await fetch(rawUrl, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; InspiringAgent/1.0)' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, 500_000);
    const isX = /x\.com|twitter\.com/.test(new URL(rawUrl).hostname);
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
      assertSafeUrl(resolved.toString());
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
      const response = await fetch(provider, {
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
        assertSafeUrl(resolved.toString());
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

/** YouTube via a pure-JS extractor — no external binary or GitHub access. */
async function downloadYouTube(
  ctx: CoreContext,
  deps: DownloadDeps,
  jobId: string,
  rawUrl: string,
): Promise<void> {
  const name = sanitizeFileName(`youtube-${Date.now().toString(36)}.mp4`);
  const finalPath = safeJoin(ctx.config.inboxDir, name);
  const tempPath = safeJoin(ctx.config.inboxDir, `.${name}.part`);
  const relative = path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/');
  await fs.mkdir(ctx.config.inboxDir, { recursive: true });

  const ytdl = new Ytdl();
  const info = await ytdl.getInfo(rawUrl);
  const title = (info.videoDetails?.title ?? 'YouTube video').slice(0, 120);
  const item = await createItem(ctx, {
    type: 'video',
    title,
    description: `Agent saved this from YouTube. Review and approve to keep it.`,
    filePath: relative,
    status: 'inbox',
    sourceUrl: rawUrl,
    analysisStatus: 'pending',
    createdBy: 'agent',
    agentName: 'link-download',
    originalName: name,
  });
  await atomicWriteJson(safeJoin(ctx.config.homeDir, sidecarPath(relative)), {
    id: item.id,
    type: 'video',
    title,
    description: item.description,
    whyILike: '',
    tags: [],
    rating: null,
    sourceUrl: rawUrl,
    status: 'inbox',
    createdBy: 'agent',
    agentName: 'link-download',
    agentWritten: false,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
  ctx.events.emit('link.progress', { jobId, id: item.id, url: rawUrl, percent: 0 });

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
        const percent = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : -1;
        if (percent >= lastPercent + 5) {
          lastPercent = percent;
          ctx.events.emit('link.progress', { jobId, id: item.id, url: rawUrl, percent });
        }
      }
      await handle.close();
    };
    await Promise.all([save(videoStream, videoTemp), save(audioStream, audioTemp)]);

    const muxed = await run((ffmpegPath as unknown as string) ?? 'ffmpeg', [
      '-y',
      '-i',
      videoTemp,
      '-i',
      audioTemp,
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-shortest',
      '-f',
      'mp4',
      tempPath,
    ]);
    if (muxed.code !== 0) throw new Error(`Could not combine video and audio. ${muxed.stderr.slice(-160)}`);
    await fs.unlink(videoTemp).catch(() => undefined);
    await fs.unlink(audioTemp).catch(() => undefined);
    const stat = await fs.stat(tempPath);
    received = stat.size;
    await fs.rename(tempPath, finalPath);
    updateItemRow(ctx.db, item.id, { sizeBytes: received });
    await deps.enqueue(item);
    ctx.events.emit('link.completed', { jobId, id: item.id, url: rawUrl, percent: 100 });
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    await permanentDeleteItem(ctx, item.id);
    throw error;
  }
}

/** Plain media URLs download without yt-dlp and land in the Inbox with progress. */
async function downloadDirect(
  ctx: CoreContext,
  deps: DownloadDeps,
  jobId: string,
  rawUrl: string,
  url: URL,
  sourceUrl = rawUrl,
): Promise<void> {
  const ext = (url.pathname.match(DIRECT_MEDIA)?.[0] ?? '.mp4').toLowerCase();
  const name = sanitizeFileName(`${platformOf(rawUrl)}-${Date.now().toString(36)}${ext}`);
  const finalPath = safeJoin(ctx.config.inboxDir, name);
  const tempPath = safeJoin(ctx.config.inboxDir, `.${name}.part`);
  const relative = path.relative(ctx.config.homeDir, finalPath).split(path.sep).join('/');
  await fs.mkdir(ctx.config.inboxDir, { recursive: true });

  // The Inbox item exists from the first byte, so the user can watch it build.
  const item = await createItem(ctx, {
    type: mediaType(ext),
    title: url.hostname.replace(/^www\./, ''),
    description: `Downloading from ${url.hostname}…`,
    filePath: relative,
    status: 'inbox',
    sourceUrl: sourceUrl,
    analysisStatus: 'pending',
    originalName: name,
  });
  await atomicWriteJson(safeJoin(ctx.config.homeDir, sidecarPath(relative)), {
    id: item.id,
    type: item.type,
    title: item.title,
    description: item.description,
    whyILike: '',
    tags: [],
    rating: null,
    sourceUrl: sourceUrl,
    status: 'inbox',
    createdBy: 'agent',
    agentName: 'link-download',
    agentWritten: false,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
  ctx.events.emit('link.progress', { jobId, id: item.id, url: rawUrl, percent: 0 });

  try {
    const response = await fetch(rawUrl);
    if (!response.ok || !response.body) {
      throw new AppError('UNPROCESSABLE_ENTITY', 422, 'The link did not return a file. Upload it instead.');
    }
    const total = Number(response.headers.get('content-length') ?? 0);
    let received = 0;
    let lastPercent = -5;
    const handle = await fs.open(tempPath, 'w');
    for await (const chunk of Readable.fromWeb(response.body)) {
      await handle.write(chunk);
      received += (chunk as Buffer).length;
      if (received > ctx.config.uploadLimitBytes) {
        await handle.close();
        throw new AppError('PAYLOAD_TOO_LARGE', 413, 'The linked file exceeds the upload limit.');
      }
      const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : -1;
      if (percent >= lastPercent + 5 || percent === 100) {
        lastPercent = percent;
        ctx.events.emit('link.progress', { jobId, id: item.id, url: rawUrl, percent });
      }
    }
    await handle.close();
    await fs.rename(tempPath, finalPath);
    updateItemRow(ctx.db, item.id, {
      sizeBytes: received,
      description: `Agent saved this from ${url.hostname}. Review and approve to keep it.`,
    });
    if (item.type !== 'pdf') await deps.enqueue(item);
    ctx.events.emit('link.completed', { jobId, id: item.id, url: rawUrl, percent: 100 });
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    await permanentDeleteItem(ctx, item.id);
    throw error;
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

  let triedDirect = false;
  void (async () => {
    try {
      ctx.events.emit('link.progress', { jobId, url: rawUrl, phase: 'downloading', percent: 0 });
      if (DIRECT_MEDIA.test(url.pathname)) {
        triedDirect = true;
        await downloadDirect(ctx, deps, jobId, rawUrl, url);
        return;
      }
      if (platform === 'youtube') {
        triedDirect = true;
        await downloadYouTube(ctx, deps, jobId, rawUrl);
        return;
      }
      if (platform === 'x') {
        const media = await extractXVideo(rawUrl);
        if (media) {
          triedDirect = true;
          await downloadDirect(ctx, deps, jobId, media, new URL(media), rawUrl);
          return;
        }
      }
      // Pinterest and other sites expose the original image in page metadata;
      // prefer that path so they work even when yt-dlp cannot be fetched.
      if (!['vimeo', 'tiktok'].includes(platform)) {
        const media = await extractMediaUrl(rawUrl);
        if (media) {
          triedDirect = true;
          await downloadDirect(ctx, deps, jobId, media, new URL(media), rawUrl);
          return;
        }
      }
      const binary = await ensureDownloader(ctx);
      const targetDir = safeJoin(ctx.config.libraryDir, folder.path);
      await fs.mkdir(targetDir, { recursive: true });
      const template = safeJoin(targetDir, `${base}.%(ext)s`);
      const result = await run(binary, [
        '--no-playlist',
        ...(platform === 'x'
          ? ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4']
          : ['-f', 'best[ext=mp4]/best']),
        '-o',
        template,
        '--print',
        'after_move:filepath',
        rawUrl,
      ]);
      if (result.code !== 0) {
        throw new AppError(
          'UNPROCESSABLE_ENTITY',
          422,
          `The site could not be downloaded. Upload the file instead. ${result.stderr.slice(-180)}`,
        );
      }
      const files = (await fs.readdir(targetDir))
        .filter((name) => name.startsWith(`${base}.`))
        .sort();
      if (files.length === 0) throw new AppError('INTERNAL', 500, 'Download produced no file.');
      const chosen = files.find((name) => name.endsWith('.mp4')) ?? files[0] ?? '';
      const absolute = safeJoin(targetDir, chosen);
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
      const item = await createItem(ctx, {
        type: validation.type,
        title: url.hostname.replace(/^www\./, ''),
        description: `Agent saved this from ${url.hostname}. Review and approve to keep it.`,
        filePath: path.relative(ctx.config.homeDir, absolute).split(path.sep).join('/'),
        folderId,
        status: 'inbox',
        sizeBytes: stat.size,
        sourceUrl: rawUrl,
        analysisStatus: ['video', 'image', 'gif'].includes(validation.type) ? 'pending' : 'done',
        originalName: chosen,
      });
      await atomicWriteJson(safeJoin(ctx.config.homeDir, sidecarPath(item.filePath as string)), {
        id: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        whyILike: '',
        tags: [],
        rating: null,
        sourceUrl: rawUrl,
        status: 'inbox',
        createdBy: 'agent',
        agentName: 'link-download',
        agentWritten: false,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      });
      if (item.analysisStatus === 'pending') await deps.enqueue(item);
      ctx.events.emit('link.completed', { jobId, id: item.id, url: rawUrl });
    } catch (error) {
      // Sites like Pinterest and X often expose the original image in Open
      // Graph tags. Try that before giving up when yt-dlp is unavailable.
      if (!triedDirect) {
        const media = await extractMediaUrl(rawUrl);
        if (media) {
          try {
            await downloadDirect(ctx, deps, jobId, media, new URL(media), rawUrl);
            return;
          } catch {
            // fall through to the actionable failure message
          }
        }
      }
      const message = error instanceof Error ? error.message : 'Link download failed.';
      ctx.events.emit('link.failed', {
        jobId,
        url: rawUrl,
        error: `${message} No downloadable media was found — upload the file instead.`,
      });
      if (ctx.config.logLevel === 'debug') console.error('[link-download]', message);
    }
  })();

  return jobId;
}
