import { expect, test } from '@playwright/test';
import { createServer, type Server } from 'node:http';

let mock: Server;
let baseUrl: string;

test.beforeAll(async () => {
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
      res.setHeader('x-body-bytes', String(body.length));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Mock answer' } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  await new Promise<void>((resolve) => {
    mock.listen(0, '127.0.0.1', () => {
      const address = mock.address();
      baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/v1`;
      resolve();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => mock.close(() => resolve()));
});

test.afterEach(async ({ page }) => {
  await page.request.delete('/api/ai/settings');
});

test('AI chat works end to end against an OpenAI-compatible endpoint', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('textbox', { name: 'AI endpoint' }).fill(baseUrl);
  await page.getByLabel('AI model').fill('mock-model');
  await page.getByRole('textbox', { name: 'AI API key' }).fill('sk-e2e-key');
  await page.getByRole('button', { name: 'Save connection' }).click();
  await expect(page.getByText('AI connection saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeEnabled({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Fetch available models' }).click();
  await expect(page.getByLabel('AI model')).toHaveValue('mock-model');

  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  const panel = page.getByRole('dialog', { name: 'AI assistant' });
  await expect(panel).toBeVisible();
  await panel.getByRole('textbox', { name: 'Message your AI assistant' }).fill('Hello agent');
  await panel.getByRole('button', { name: 'Send message' }).click();
  await expect(panel.getByText('Mock answer').first()).toBeVisible({ timeout: 15_000 });

  // @mention picker appears while typing.
  await panel.getByRole('textbox', { name: 'Message your AI assistant' }).fill('Look at @');
  await expect(panel.getByText('Reference a video · @mention').first()).toBeVisible();

  // Full-screen toggle uses the whole viewport.
  const normal = await panel.boundingBox();
  await panel.getByRole('button', { name: 'Enter full screen' }).click();
  await page.waitForTimeout(350);
  const full = await panel.boundingBox();
  expect(full?.width).toBeGreaterThan(normal?.width ?? 0);
  await expect(panel.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
});
