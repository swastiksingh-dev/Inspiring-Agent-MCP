import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const home = path.join(os.tmpdir(), 'inspiring-agent-e2e-home');

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4747',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx tsx src/cli.ts --home "${home}"`,
    url: 'http://127.0.0.1:4747/api/health',
    // Never let the browser suite write into the user's real library through an
    // already-running server. Stop the live app before running Playwright.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
