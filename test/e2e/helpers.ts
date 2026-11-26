import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

/** Create an agent save through the real MCP endpoint — lands in the Inbox. */
export async function createInboxItem(title: string): Promise<string> {
  const client = new Client({ name: 'playwright-e2e', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://127.0.0.1:4747/mcp')),
  );
  try {
    const result = await client.callTool({
      name: 'save_item',
      arguments: { kind: 'textNote', title, text: 'Saved by the e2e agent.' },
    });
    const text = (result.content as Array<{ text?: string }>)[0]?.text ?? '{}';
    const parsed = JSON.parse(text) as { id: string };
    return parsed.id;
  } finally {
    await client.close();
  }
}
