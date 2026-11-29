import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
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
import { PACKAGE_VERSION } from '../config.js';
import { HANDSHAKE_INSTRUCTIONS } from './agent.js';
import { registerPrompts } from './prompts.js';
import { registerResources } from './resources.js';
import { registerTools } from './tools.js';

export const MCP_URL = 'http://127.0.0.1:4747/mcp';

/**
 * Fixed host allowlist for the Streamable HTTP transport. Never derive this
 * from the request's own Host header — that defeats DNS-rebinding protection.
 * Bare loopback entries are for the internal stdio bridge, which connects to
 * the fixed MCP_URL above.
 */
export const MCP_ALLOWED_HOSTS: readonly string[] = [
  '127.0.0.1:4747',
  'localhost:4747',
  '[::1]:4747',
  '127.0.0.1',
  'localhost',
  '[::1]',
];

/**
 * Single source of truth for the /mcp transport options (stateless v1).
 * `extraPort` exists only for the ephemeral-port integration harness; the
 * production allowlist stays fixed at 4747.
 */
export function createMcpHttpTransport(extraPort?: number): StreamableHTTPServerTransport {
  const hosts = new Set<string>(MCP_ALLOWED_HOSTS);
  if (extraPort && extraPort !== 4747) {
    for (const base of ['127.0.0.1', 'localhost', '[::1]']) {
      hosts.add(`${base}:${extraPort}`);
    }
  }
  return new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    allowedHosts: [...hosts],
    allowedOrigins: [],
    enableDnsRebindingProtection: true,
  });
}

export function createMcpServer(ctx: CoreContext, agentName: string): McpServer {
  const server = new McpServer(
    { name: 'inspiring-agent', version: PACKAGE_VERSION },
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
    if (!response.ok) return false;
    // Another process could answer on 4747. Only our own health payload counts.
    const body = (await response.json()) as { ok?: boolean; version?: string };
    return body.ok === true && typeof body.version === 'string';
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
    // No inherited pipes: the child must survive the agent's terminal closing.
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env },
  });
  child.unref();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await isServerRunning()) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(
    'Could not start the Inspiring Agent server on port 4747 within 15 seconds. Is another process using the port?',
  );
}

/** Thin stdio → HTTP proxy. Never opens the DB or imports core logic. */
export async function runStdioBridge(): Promise<void> {
  if (!(await isServerRunning())) await startBackgroundServer();

  const client = new Client({ name: 'inspiring-agent-stdio-bridge', version: PACKAGE_VERSION });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)));

  const server = new Server(
    { name: 'inspiring-agent', version: PACKAGE_VERSION },
    { instructions: HANDSHAKE_INSTRUCTIONS, capabilities: client.getServerCapabilities() ?? {} },
  );
  server.setRequestHandler(PingRequestSchema, async () => ({}));
  server.setRequestHandler(InitializeRequestSchema, async (request) => ({
    protocolVersion: request.params.protocolVersion,
    capabilities: client.getServerCapabilities() ?? {},
    serverInfo: { name: 'inspiring-agent', version: PACKAGE_VERSION },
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
