import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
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
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const PLACEHOLDER = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Inspiring Agent MCP</title>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'">
</head>
<body style="background:#0B0B0C;color:#EDEDED;font-family:monospace;display:grid;place-items:center;height:100vh;margin:0">
  <main>
    <h1>Inspiring Agent MCP</h1>
    <p>Give your AI agent taste.</p>
    <p>The dashboard is not built yet (Session 2). The server and MCP endpoint are ready.</p>
    <p><a href="/api/health" style="color:#E8805F">Check server health</a> · <code>POST /mcp</code></p>
  </main>
</body>
</html>
`;

export function registerStatic(app: FastifyInstance, ctx: CoreContext): void {
  app.get('/', async (_request, reply) => {
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
    );
    reply.type('text/html; charset=utf-8').send(PLACEHOLDER);
  });

  app.get('/files/*', async (request, reply) => {
    const raw = (request.params as { '*'?: string })['*'] ?? '';
    if (raw.split('/').some((segment) => segment.startsWith('.'))) {
      throw new AppError('NOT_FOUND', 404, 'File not found.');
    }
    const file = safeJoin(ctx.config.homeDir, raw);
    const mime = MIME[path.extname(file).toLowerCase()];
    if (!mime) throw new AppError('UNSUPPORTED_MEDIA', 415, 'File type is not served.');
    const stat = await fs.stat(file).catch(() => null);
    if (!stat?.isFile()) throw new AppError('NOT_FOUND', 404, 'File not found.');
    reply.header('Content-Type', mime);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Disposition', 'inline');
    if (file.includes('.analysis'))
      reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(createReadStream(file));
  });
}
