import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { AppError, type CoreContext } from '../types.js';
import { safeJoin } from '../core/paths.js';

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

// Same path from src/server/static.ts (tsx) and dist/server/static.js (built).
const DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));
// Dashboard: same-origin only. No external image/font/API hosts — the app is
// local-first and must work fully offline (SECURITY.md §1).
const CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "script-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
].join('; ');

// Files are subresources: this CSP applies if one is opened as a top-level
// document, not to the dashboard page that embeds it. `sandbox` blocks scripts
// in any served document; media still plays via media-src. Inline SVG is
// additionally forced to `attachment` below because SVG can carry scripts.
const FILE_CSP = [
  "default-src 'none'",
  "img-src 'self' data:",
  "media-src 'self'",
  "style-src 'unsafe-inline'",
  'sandbox',
].join('; ');

async function serveBuilt(filePath: string, reply: import('fastify').FastifyReply): Promise<unknown> {
  const stat = await fs.stat(filePath).catch(() => null);
  if (!stat?.isFile()) throw new AppError('NOT_FOUND', 404, 'File not found.');
  const mime = MIME[path.extname(filePath).toLowerCase()];
  if (mime) reply.type(mime);
  reply.header('X-Content-Type-Options', 'nosniff');
  return reply.send(createReadStream(filePath));
}

export function registerStatic(app: FastifyInstance, ctx: CoreContext): void {
  app.get('/', async (_request, reply) => {
    reply.header('Content-Security-Policy', CSP);
    const index = path.join(DIST, 'index.html');
    const stat = await fs.stat(index).catch(() => null);
    if (!stat?.isFile()) {
      reply.type('text/html; charset=utf-8');
      return reply.send(
        '<!doctype html><html><body style="background:#0B0B0C;color:#EDEDED;font-family:monospace;padding:2rem"><h1>Inspiring Agent MCP</h1><p>Dashboard build missing — run <code>npm run build:web</code>.</p></body></html>',
      );
    }
    reply.type('text/html; charset=utf-8');
    return reply.send(createReadStream(index));
  });

  // Built assets + SPA fallback. API/MCP/files routes are registered separately.
  app.get('/*', async (request, reply) => {
    const raw = (request.params as { '*'?: string })['*'] ?? '';
    if (raw.split('/').some((segment) => segment.startsWith('.'))) {
      throw new AppError('NOT_FOUND', 404, 'File not found.');
    }
    if (/^(api|mcp|files)(\/|$)/.test(raw)) {
      throw new AppError('NOT_FOUND', 404, `No route for ${request.method} ${request.url}.`);
    }
    reply.header('Content-Security-Policy', CSP);
    const candidate = safeJoin(DIST, raw);
    const stat = await fs.stat(candidate).catch(() => null);
    if (stat?.isFile()) return serveBuilt(candidate, reply);
    reply.type('text/html; charset=utf-8');
    return reply.send(createReadStream(path.join(DIST, 'index.html')));
  });

  app.get('/files/*', async (request, reply) => {
    const raw = (request.params as { '*'?: string })['*'] ?? '';
    if (raw.split('/').some((segment) => segment.startsWith('.'))) {
      throw new AppError('NOT_FOUND', 404, 'File not found.');
    }
    const file = safeJoin(ctx.config.homeDir, raw);
    const ext = path.extname(file).toLowerCase();
    const mediaMime = MIME[ext];
    if (!mediaMime) throw new AppError('UNSUPPORTED_MEDIA', 415, 'File type is not served.');
    const stat = await fs.stat(file).catch(() => null);
    if (!stat?.isFile()) throw new AppError('NOT_FOUND', 404, 'File not found.');
    reply.header('Content-Type', mediaMime);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Security-Policy', FILE_CSP);
    // SVG can execute script when rendered inline; never serve it inline.
    reply.header('Content-Disposition', ext === '.svg' ? 'attachment' : 'inline');
    reply.header('Accept-Ranges', 'bytes');
    // Analysis artefacts are regenerated on retry — never cache them forever.
    if (file.includes('.analysis'))
      reply.header('Cache-Control', 'public, max-age=60');
    const range = request.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      const start = match?.[1] ? Number(match[1]) : 0;
      const end = match?.[2] ? Number(match[2]) : stat.size - 1;
      if (!match || !Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
        reply.header('Content-Range', `bytes */${stat.size}`);
        return reply.code(416).send();
      }
      const safeEnd = Math.min(end, stat.size - 1);
      reply.header('Content-Range', `bytes ${start}-${safeEnd}/${stat.size}`);
      reply.header('Content-Length', safeEnd - start + 1);
      return reply.code(206).send(createReadStream(file, { start, end: safeEnd }));
    }
    reply.header('Content-Length', stat.size);
    return reply.send(createReadStream(file));
  });
}
