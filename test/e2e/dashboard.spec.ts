import { expect, test } from '@playwright/test';
import path from 'node:path';
import { createInboxItem } from './helpers.js';

const fixture = path.resolve('test/fixtures/sample.jpg');
const suffix = Date.now().toString(36);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('iam-onboarded', '1'));
});

test('onboarding: creates starter folders and finishes', async ({ page }) => {
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { name: /Choose your storage location/ })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Library storage location' })).toBeVisible();
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByRole('heading', { name: /Name your first categories/ })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: /Motion/ }).click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByRole('heading', { name: /Add your first reference/ })).toBeVisible();
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByRole('heading', { name: 'Connect your agent' })).toBeVisible();
  await page.getByRole('button', { name: /Done/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: /Motion/ })).toBeVisible();
});

test('storage picker opens a folder browser', async ({ page }) => {
  await page.goto('/onboarding');
  await page.getByRole('button', { name: 'Browse for a storage folder' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a storage folder' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Use this folder' })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Folder path' })).toBeVisible();
});

test('create folder from the sidebar', async ({ page }) => {
  const name = `E2E Folder ${suffix}`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create folder' }).click();
  const input = page.getByRole('textbox', { name: 'New folder name' });
  await input.fill(name);
  await input.press('Enter');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible({ timeout: 10_000 });
});

test('upload a file through the dialog', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Upload', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Upload references' })).toBeVisible();
  await page.getByTestId('upload-input').setInputFiles(fixture);
  await page.getByRole('button', { name: /Upload 1 file/ }).click();
  await expect(page.getByText(/reference added/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('edit taste.md with autosave and verify persistence', async ({ page }) => {
  await page.goto('/');
  const folder = page.getByRole('link', { name: /Launch Videos/ }).first();
  if (await folder.count()) await folder.click();
  else {
    await page.getByRole('button', { name: 'Create folder' }).click();
    const input = page.getByRole('textbox', { name: 'New folder name' });
    await input.fill(`Taste ${suffix}`);
    await input.press('Enter');
    await expect(page.getByRole('link', { name: new RegExp(`Taste ${suffix}`) })).toBeVisible();
    await page.getByRole('link', { name: new RegExp(`Taste ${suffix}`) }).click();
  }
  const editor = page.getByTestId('taste-editor');
  await expect(editor).toBeVisible();
  const text = `# E2E Taste ${suffix}\n\n## What I like here\n- Bold type\n`;
  await editor.fill(text);
  await expect(page.getByText(/Last saved/).first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByTestId('taste-editor')).toHaveValue(text);
});

test('approve an inbox item from the queue', async ({ page }) => {
  const title = `E2E Agent Save ${suffix}`;
  await createInboxItem(title);
  await page.goto('/inbox');
  await expect(page.getByText(title)).toBeVisible();
  await page.getByRole('button', { name: /Approve/ }).first().click();
  await expect(page.getByText(title)).toHaveCount(0, { timeout: 10_000 });
});

test('keyboard shortcuts: / focuses search and Ctrl+K opens palette', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Search library' });
  await expect(search).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  // Blur the search field by focusing a harmless element, not by clicking the
  // sidebar at an arbitrary coordinate (which can navigate away).
  await page.getByRole('heading', { level: 1 }).first().click();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toHaveCount(0);
});

test('AI assistant panel opens from the top bar and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  const panel = page.getByRole('dialog', { name: 'AI assistant' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'AI settings', exact: true })).toBeVisible();
  await expect(panel.getByText('not configured').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('AI panel header buttons respond (history, new chat, settings)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  const panel = page.getByRole('dialog', { name: 'AI assistant' });
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Chat history' }).click();
  await expect(panel.getByText('Saved chats', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'New chat', exact: true }).first().click();
  await expect(page.getByText('New chat ready').first()).toBeVisible();
  await panel.getByRole('button', { name: 'AI settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: /Settings & Backup/ })).toBeVisible();
});

test('no console errors across the shell', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} @ ${message.location().url}`);
  });
  for (const route of ['/', '/inbox', '/moodboards', '/activity', '/settings']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
  }
  expect(errors).toEqual([]);
});
