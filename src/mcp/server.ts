import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  InitializeRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  PingRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { CoreContext } from '../types.js';
import { HANDSHAKE_INSTRUCTIONS } from './agent.js';
import { registerPrompts } from './prompts.js';
import { registerResources } from './resources.js';
import { registerTools } from './tools.js';

export const MCP_URL = 'http://127.0.0.1:4747/mcp';

export function createMcpServer(ctx: CoreContext, agentName: string): McpServer {
  const server = new McpServer(
    { name: 'inspiring-agent', version: '1.0.0' },
    { instructions: HANDSHAKE_INSTRUCTIONS },
  );
  registerTools(server, { ctx, agentName });
  registerResources(server, ctx);
  registerPrompts(server);
  return server;
}

/* v8 ignore start -- stdio bridge needs a spawned process + real stdio; covered by manual smoke only. */
async function isServerRunning(): Promise<boolean> {
  try {
    const response = await fetch('http://127.0.0.1:4747/api/health', {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function startBackgroundServer(): Promise<void> {
  const here = fileURLToPath(import.meta.url);
  const isDist =
    path.basename(path.dirname(here)) === 'mcp' && here.includes(`${path.sep}dist${path.sep}`);
  const cliEntry = isDist
    ? path.resolve(path.dirname(here), '..', 'cli.js')
    : path.resolve(path.dirname(here), '..', 'cli.ts');
  const args = isDist
    ? [cliEntry]
    : [
        path.resolve(path.dirname(here), '..', '..', 'node_modules', 'tsx', 'dist', 'cli.mjs'),
        cliEntry,
      ];
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  child.unref();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await isServerRunning()) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const detail = stderr.trim().slice(0, 500);
  throw new Error(
    `Could not start the Inspiring Agent server on port 4747 within 15 seconds.${detail ? ` ${detail}` : ''}`,
  );
}

/** Thin stdio → HTTP proxy. Never opens the DB or imports core logic. */
export async function runStdioBridge(): Promise<void> {
  if (!(await isServerRunning())) await startBackgroundServer();

  const client = new Client({ name: 'inspiring-agent-stdio-bridge', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)));

  const server = new Server(
    { name: 'inspiring-agent', version: '1.0.0' },
    { instructions: HANDSHAKE_INSTRUCTIONS, capabilities: client.getServerCapabilities() ?? {} },
  );
  server.setRequestHandler(PingRequestSchema, async () => ({}));
  server.setRequestHandler(InitializeRequestSchema, async (request) => ({
    protocolVersion: request.params.protocolVersion,
    capabilities: client.getServerCapabilities() ?? {},
    serverInfo: { name: 'inspiring-agent', version: '1.0.0' },
    instructions: HANDSHAKE_INSTRUCTIONS,
  }));
  server.setRequestHandler(ListToolsRequestSchema, async () => client.listTools());
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    client.callTool(request.params),
  );
  server.setRequestHandler(ListResourcesRequestSchema, async () => client.listResources());
  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () =>
    client.listResourceTemplates(),
  );
  server.setRequestHandler(ReadResourceRequestSchema, async (request) =>
    client.readResource(request.params),
  );
  server.setRequestHandler(ListPromptsRequestSchema, async () => client.listPrompts());
  server.setRequestHandler(GetPromptRequestSchema, async (request) =>
    client.getPrompt(request.params),
  );

  await server.connect(new StdioServerTransport());
}
/* v8 ignore stop */
