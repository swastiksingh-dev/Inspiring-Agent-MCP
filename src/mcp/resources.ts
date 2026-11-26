import path from 'node:path';
import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getBoard } from '../db/repos.js';
import { getInheritedTasteByPath, readTasteFile } from '../core/taste.js';
import { getBoardDetail } from '../core/moodboards.js';
import type { CoreContext } from '../types.js';

function labelled(levels: Array<{ level: string; path: string; content: string }>): string {
  return levels
    .map(
      (entry) => `--- ${entry.level}${entry.path ? `: ${entry.path}` : ''} ---\n${entry.content}`,
    )
    .join('\n\n');
}

export function registerResources(server: McpServer, ctx: CoreContext): void {
  server.registerResource(
    'root-taste',
    'inspiring://taste',
    { title: 'Global taste profile', mimeType: 'text/markdown' },
    async () => {
      const text = await readTasteFile(path.join(ctx.config.libraryDir, 'taste.md'));
      return { contents: [{ uri: 'inspiring://taste', mimeType: 'text/markdown', text }] };
    },
  );

  server.registerResource(
    'folder-taste',
    new ResourceTemplate('inspiring://folder/{path}/taste', { list: undefined }),
    { title: 'Inherited taste for a folder', mimeType: 'text/markdown' },
    async (uri, variables) => {
      const raw = variables.path;
      const folderPath = Array.isArray(raw) ? raw.join('/') : String(raw ?? '');
      const decoded = decodeURIComponent(folderPath).replace(/^\/+|\/+$/g, '');
      const levels = await getInheritedTasteByPath(ctx, decoded);
      return {
        contents: [{ uri: uri.href, mimeType: 'text/markdown', text: labelled(levels) }],
      };
    },
  );

  server.registerResource(
    'moodboard',
    new ResourceTemplate('inspiring://moodboard/{id}', { list: undefined }),
    { title: 'Moodboard', mimeType: 'application/json' },
    async (uri, variables) => {
      const raw = variables.id;
      const id = Array.isArray(raw) ? raw[0] : raw;
      if (!getBoard(ctx.db, String(id ?? ''))) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'text/plain',
              text: `Moodboard '${String(id ?? '')}' not found. Use list_moodboards to find it.`,
            },
          ],
        };
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(getBoardDetail(ctx, String(id)), null, 2),
          },
        ],
      };
    },
  );
}
