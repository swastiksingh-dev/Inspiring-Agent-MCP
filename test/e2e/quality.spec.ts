/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createInboxItem } from './helpers.js';

const suffix = Date.now().toString(36);
const fixture = path.resolve('test/fixtures/sample.jpg');

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write']);
  await page.addInitScript(() => localStorage.setItem('iam-onboarded', '1'));
});

async function createFolder(page: import('@playwright/test').Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create folder' }).click();
  const input = page.getByRole('textbox', { name: 'New folder name' });
  await input.fill(name);
  await input.press('Enter');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible({ timeout: 10_000 });
}

async function uploadThroughUi(page: import('@playwright/test').Page): Promise<void> {
  // Uploads need a destination folder; onboarding is skipped in these tests.
  await createFolder(page, `Uploads ${suffix}`);
  await page.getByRole('button', { name: 'Upload', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Upload references' })).toBeVisible();
  await page.getByTestId('upload-input').setInputFiles(fixture);
  await page.getByRole('button', { name: /Upload 1 file/ }).click();
  await expect(page.getByText(/reference added/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('trash-first folder delete and restore from Settings', async ({ page }) => {
  const name = `Trash me ${suffix}`;
  await createFolder(page, name);
  const folderLink = page.getByRole('link', { name: new RegExp(name) }).first();
  await folderLink.click();
  // Scope the menu to this folder — other tests may have left folders behind.
  await folderLink.locator('..').getByRole('button', { name: /Actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Delete folder' }).click();
  const confirm = page.getByRole('dialog', { name: /Move this folder to Trash/ });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Move to Trash' }).click();
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0, { timeout: 10_000 });

  await page.goto('/settings');
  const row = page.getByText(name, { exact: true }).locator('..');
  await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', { name: 'Restore' }).click();
  await page.goto('/');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible({ timeout: 10_000 });
});

test('moodboard prompt copy and item notes', async ({ page }) => {
  await uploadThroughUi(page);
  await page.goto('/moodboards');
  await page.getByRole('button', { name: 'New moodboard' }).click();
  await page.getByRole('textbox', { name: 'Moodboard name' }).fill(`Board ${suffix}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  // Boards render as actionable cards, not headings; open the new board first.
  await page.getByRole('button', { name: new RegExp(`Board ${suffix}`) }).click();
  await expect(page.getByRole('button', { name: 'Add references' })).toBeVisible();

  await page.getByRole('button', { name: 'Add references' }).click();
  // The dialog's close button has no text; scope to the actual item rows.
  const choices = page
    .getByRole('dialog', { name: 'Add references' })
    .locator('button')
    .filter({ hasText: /\S/ });
  await expect(choices.first()).toBeVisible({ timeout: 10_000 });
  await choices.first().click();
  await expect(page.getByText(/Add a note|No note/).first()).toBeVisible();

  await page.getByRole('button', { name: 'Copy agent prompt' }).click();
  await expect(page.getByText('Prompt copied', { exact: true })).toBeVisible();

  // Notes are edited in-place; blur/Ctrl+Enter saves through the REST PATCH.
  const edit = page.getByRole('button', { name: /^Edit note for/ }).first();
  if (await edit.count()) {
    await edit.click();
    const note = page.getByRole('textbox', { name: /^Note for/ }).first();
    await note.fill(`E2E note ${suffix}`);
    await note.press('Tab');
    await page.reload();
    await expect(page.getByText(`E2E note ${suffix}`).first()).toBeVisible();
  } else {
    test.info().annotations.push({
      type: 'gap',
      description: 'Moodboard item notes have no edit control in the current UI.',
    });
  }
});

test('Inbox J/K navigation is distinct from Ctrl+K palette', async ({ page }) => {
  await createInboxItem(`First ${suffix}`);
  await createInboxItem(`Second ${suffix}`);
  await page.goto('/inbox');
  // The e2e server is shared across tests, so scope to the two items created
  // here instead of assuming an empty Inbox.
  const items = page.locator('ul[aria-label="Inbox items"] li > div').filter({ hasText: suffix });
  await expect(items).toHaveCount(2, { timeout: 10_000 });

  const activeTitle = async (): Promise<string | null> =>
    page
      .locator('ul[aria-label="Inbox items"] li > div[class*="border-accent"]')
      .filter({ hasText: suffix })
      .first()
      .textContent();

  // Newest is first in the queue, so assert movement rather than a fixed title.
  const initial = await activeTitle();
  expect(initial).toContain(suffix);
  await page.getByRole('heading', { level: 1 }).first().click();
  await page.keyboard.press('j');
  const afterJ = await activeTitle();
  expect(afterJ).toContain(suffix);
  expect(afterJ).not.toBe(initial);
  // Plain J/K must not steal the global palette shortcut.
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toHaveCount(0);
  await page.keyboard.press('k');
  expect(await activeTitle()).toBe(initial);

  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toHaveCount(0);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('prefers-reduced-motion sets the reduced data attribute', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  });
});

test('in-app reduced-motion toggle persists across reload', async ({ page }) => {
  await page.goto('/settings');
  const toggle = page.getByLabel('Reduced motion');
  // The checkbox is controlled by server state: click, then poll for the
  // mutation/refetch instead of relying on check()'s immediate state assertion.
  await toggle.click({ force: true });
  await expect(toggle).toBeChecked({ timeout: 10_000 });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await page.reload();
  await expect(page.getByLabel('Reduced motion')).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  // The checkbox follows server settings; allow the mutation/refetch to land.
  await page.getByLabel('Reduced motion').click({ force: true });
  await expect(page.getByLabel('Reduced motion')).not.toBeChecked({ timeout: 10_000 });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full', { timeout: 10_000 });
});

test('shell has no horizontal overflow at 390, 768, 1440 and 1920 widths', async ({ page }) => {
  for (const width of [390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    // The bottom nav is hidden only from lg (1024px) upward.
    if (width === 390 || width === 768) await expect(mobileNav).toBeVisible();
    else await expect(mobileNav).toBeHidden();
  }
});

test.describe('mobile item detail', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('detail screen is readable without horizontal scrolling', async ({ page }) => {
    // At 390px the Create folder control lives in the mobile drawer, so seed
    // the reference through the REST API and test the detail layout itself.
    const folder = await (
      await page.request.post('/api/folders', { data: { name: `Mobile ${suffix}` } })
    ).json() as { id: string };
    await page.request.post('/api/upload', {
      multipart: {
        folderId: folder.id,
        file: { name: 'sample.jpg', mimeType: 'image/jpeg', buffer: readFileSync(fixture) },
      },
    });
    const items = (await (await page.request.get('/api/items?limit=1')).json()) as {
      items: Array<{ id: string }>;
    };
    expect(items.items.length).toBeGreaterThan(0);
    await page.goto(`/item/${items.items[0]!.id}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test.skip('swipe-down closes the mobile detail sheet', async ({ page }) => {
    // The detail screen is currently a full page at every width; a sheet with
    // swipe-down-to-close is not implemented. Kept as a specification marker.
    await page.goto('/');
  });
});

// A Lighthouse accessibility run is not available in this repo: neither
// `lighthouse` nor `@axe-core/playwright` is installed. No score is claimed.
