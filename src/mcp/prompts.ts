import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/** Exact prompt text from MCP_SPECIFICATION.md §6. */
export const USE_MY_TASTE_PROMPT = `Before creating anything visual, read my taste profile (get_taste_profile) and the
relevant folder (get_folder), then explain which references you will use and why.`;

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'use_my_taste',
    {
      description:
        'Use this before creating anything visual: read the user taste profile and the relevant folder first.',
      argsSchema: {},
    },
    async () => ({
      messages: [
        { role: 'user' as const, content: { type: 'text' as const, text: USE_MY_TASTE_PROMPT } },
      ],
    }),
  );
}
