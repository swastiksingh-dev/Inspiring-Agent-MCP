import { promises as fsp } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runChat, testConnection } from '../../src/ai/client.js';
import { applyProposal, revertProposal } from '../../src/ai/apply.js';
import { listModels } from '../../src/ai/models.js';
import { executeTool } from '../../src/ai/tools.js';
import { assertEndpoint, getAiSettings, putAiSettings } from '../../src/ai/settings.js';
import { maskSecret, readSecret, saveSecret } from '../../src/ai/secrets.js';
import { createFolder, readFolderTaste } from '../../src/core/folders.js';
import { addComment, createItem } from '../../src/core/items.js';
import { getItemById } from '../../src/db/repos.js';
import { tempCtx } from './support.js';

let harness: Awaited<ReturnType<typeof tempCtx>>;
let mock: Server;
let baseUrl: string;
let protocol: 'openai' | 'anthropic' = 'openai';

function sse(res: import('node:http').ServerResponse, frames: string[]): void {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const frame of frames) res.write(`${frame}\n\n`);
  res.end();
}

function startMock(): Promise<void> {
  mock = createServer((req, res) => {
    if (req.method === 'GET' && req.url?.endsWith('/models')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'mock-model', display_name: 'Mock Model' }] }));
      return;
    }
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      const toolCall = JSON.stringify({
        question: 'What do you like most?',
        options: ['Fast cuts', 'Big type', 'Colour'],
      });
      res.setHeader('x-body-bytes', String(body.length));
      if (protocol === 'openai') {
        sse(res, [
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'I looked at your library. ' } }] })}`,
          `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'ask_question', arguments: toolCall } }] } }] })}`,
          'data: [DONE]',
        ]);
      } else {
        sse(res, [
          `data: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'I looked at your library. ' } })}`,
          `data: ${JSON.stringify({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'call_1', name: 'ask_question' } })}`,
          `data: ${JSON.stringify({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: toolCall } })}`,
          `data: ${JSON.stringify({ type: 'message_stop' })}`,
        ]);
      }
    });
  });
  return new Promise((resolve) => {
    mock.listen(0, '127.0.0.1', () => {
      const address = mock.address();
      baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/v1`;
      resolve();
    });
  });
}

beforeEach(async () => {
  harness = await tempCtx();
  protocol = 'openai';
  await startMock();
});

afterEach(async () => {
  await new Promise<void>((resolve) => mock.close(() => resolve()));
  await harness.cleanup();
});

async function configure(): Promise<void> {
  await putAiSettings(harness.ctx, {
    protocol,
    baseUrl,
    model: 'mock-model',
    apiKey: 'sk-test-key-1234567890',
    supportsImages: false,
  });
}

describe('AI settings and secrets', () => {
  it('validates endpoints and never returns the key', async () => {
    expect(() => assertEndpoint('ftp://example.com', false)).toThrow(/http and https/);
    expect(() => assertEndpoint('http://example.com/v1', false)).toThrow(/Plain http/);
    expect(() => assertEndpoint('https://192.168.1.4/v1', false)).toThrow(/Private network/);
    expect(assertEndpoint('http://127.0.0.1:8080/v1', false)).toBe('http://127.0.0.1:8080/v1');
    await configure();
    const settings = await getAiSettings(harness.ctx);
    expect(settings.configured).toBe(true);
    expect(settings.keyMasked).toBe('sk-…7890');
    expect(JSON.stringify(settings)).not.toContain('sk-test-key-1234567890');
    const models = await listModels(harness.ctx);
    expect(models.models).toContainEqual({ id: 'mock-model', label: 'Mock Model' });
  });

  it('encrypts the key at rest and decrypts it for use', async () => {
    await saveSecret(harness.ctx.config.homeDir, 'super-secret-value');
    const stored = await fsp.readFile(`${harness.ctx.config.homeDir}/ai-key.dat`, 'utf8');
    expect(stored).not.toContain('super-secret-value');
    expect(await readSecret(harness.ctx.config.homeDir)).toBe('super-secret-value');
    expect(maskSecret(null)).toBeNull();
  });
});

describe('AI chat with a mock endpoint', () => {
  it('streams tokens and emits a multiple-choice question (OpenAI)', async () => {
    await configure();
    const events: string[] = [];
    await runChat(harness.ctx, { messages: [{ role: 'user', content: 'Help me' }] }, (event) => {
      events.push(event.type);
    });
    expect(events).toContain('token');
    expect(events).toContain('question');
    expect(events).toContain('done');
    const test = await testConnection(harness.ctx);
    expect(test.ok).toBe(true);
    expect(test.model).toBe('mock-model');
  });

  it('works with the Anthropic message format too', async () => {
    protocol = 'anthropic';
    await configure();
    const events: string[] = [];
    await runChat(harness.ctx, { messages: [{ role: 'user', content: 'Help me' }] }, (event) => {
      events.push(event.type);
    });
    expect(events).toContain('token');
    expect(events).toContain('question');
  });

  it('applies only reviewed proposals and marks new notes as Inbox saves', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Launch Videos' });
    const taste = await applyProposal(harness.ctx, {
      kind: 'taste',
      folderId: folder.id,
      content: '# Taste: Launch Videos\n\n## What I like here\n- Fast cuts\n',
    });
    expect(taste.ok).toBe(true);
    expect(taste.undoToken).toBeTruthy();
    await revertProposal(harness.ctx, taste.undoToken);
    const restored = await readFolderTaste(harness.ctx, folder.id);
    expect(restored.content).not.toContain('Fast cuts');
    const note = await applyProposal(harness.ctx, {
      kind: 'note',
      title: 'Idea',
      text: 'A note from the assistant',
      folderPath: 'Launch Videos',
    });
    expect(note.status).toBe('inbox');
    const item = getItemById(harness.ctx.db, note.id ?? '');
    expect(item?.createdBy).toBe('agent');
    expect(item?.agentName).toBe('in-app-ai');
  });
});

describe('reference lookup', () => {
  it('resolves a guessed title/slug to the real item instead of failing', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Launch Videos' });
    const item = await createItem(harness.ctx, {
      type: 'video',
      title: 'Anthropic IPO Launch',
      filePath: `library/${folder.path}/clip.mp4`,
      analysisStatus: 'done',
    });
    const result = await executeTool(
      harness.ctx,
      { id: 'c1', name: 'get_item', input: { itemId: 'anthropic-ipo-launch' } },
      false,
    );
    expect(result.content).toContain(item.id);
    expect(result.content).toContain('Anthropic IPO Launch');
  });
});

describe('item comments', () => {
  it('persists a timestamped AI comment through the core layer', async () => {
    const folder = await createFolder(harness.ctx, { name: 'Videos' });
    const item = await createItem(harness.ctx, {
      type: 'video',
      title: 'Clip',
      filePath: `library/${folder.path}/clip.mp4`,
      analysisStatus: 'done',
    });
    const comment = await addComment(harness.ctx, item.id, 'The cut at 00:12 is great', 'ai', 12);
    expect(comment.authorType).toBe('ai');
    expect(comment.timestampSec).toBe(12);
    expect(getItemById(harness.ctx.db, item.id)?.comments).toHaveLength(1);
  });
});

