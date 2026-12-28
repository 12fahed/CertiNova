import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { CACHE } from './setup/env.ts'

const CI = Boolean(process.env['CI'])

export default defineConfig({
  testDir: '.',
  globalSetup: './setup/global-setup.ts',
  outputDir: join(CACHE, 'test-results'),
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : 3,
  reporter: CI
    ? [['list'], ['html', { open: 'never', outputFolder: join(CACHE, 'report') }], ['github']]
    : [['list'], ['html', { open: 'never', outputFolder: join(CACHE, 'report') }]],
  use: {
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    viewport: { width: 1360, height: 900 },
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testMatch: 'specs/**/*.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } },
    },
    {
      name: 'firefox',
      testMatch: 'specs/**/*.spec.ts',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1360, height: 900 } },
    },
    {
      // 2,000 rows: run on demand (`pnpm e2e:perf`) and nightly, not on every pull request.
      name: 'perf',
      testMatch: 'perf/**/*.perf.ts',
      timeout: 30 * 60_000,
      use: {
        ...devices[
          process.env['E2E_PERF_BROWSER'] === 'firefox' ? 'Desktop Firefox' : 'Desktop Chrome'
        ],
        viewport: { width: 1360, height: 900 },
      },
    },
  ],
})
