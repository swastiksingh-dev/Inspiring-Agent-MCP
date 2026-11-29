import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('iam-onboarded', '1'));
});

test('Skill tab shows guides and can save a user skill', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Skill' }).click();
  await expect(page).toHaveURL(/\/skills$/);
  await expect(page.getByRole('heading', { name: 'Skill', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sound Design/i }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit Workflow/i }).first()).toBeVisible();

  const name = `e2e-skill-${Date.now().toString(36)}`;
  await page.getByRole('textbox', { name: 'New skill name' }).fill(name);
  await page.getByRole('button', { name: 'Add a new skill' }).click();
  const editor = page.getByRole('textbox', { name: `Skill ${name}` });
  await expect(editor).toBeVisible();
  await editor.fill('# E2E Skill\n\nKeep the ending quiet.\n');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Skill saved')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /E2E Skill/i }).click();
  await expect(page.getByRole('textbox', { name: `Skill ${name}` })).toHaveValue(/Keep the ending quiet/);
});

test('free asset finder offers audio and image search', async ({ page }) => {
  await page.goto('/skills');
  await expect(page.getByRole('heading', { name: /Free assets for your edit/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'audio', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Search free assets' })).toBeVisible();
});
