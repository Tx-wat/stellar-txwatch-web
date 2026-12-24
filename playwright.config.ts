import { defineConfig, devices } from '@playwright/test'

const isCI = !!process.env.CI

/**
 * WebKit is optional: it needs extra system libraries that not every runner or
 * dev machine has. Opt in with `PLAYWRIGHT_WEBKIT=1` (and
 * `npx playwright install webkit`).
 */
const includeWebkit = process.env.PLAYWRIGHT_WEBKIT === '1'

export default defineConfig({
  testDir: './e2e',
  // Everything a failed run leaves behind (traces, videos, screenshots) goes
  // here; CI uploads this folder as an artifact. Gitignored.
  outputDir: 'test-results',

  // Retry only in CI, where timing flakes are most likely; locally a failure
  // should be reported straight away.
  retries: isCI ? 2 : 0,
  forbidOnly: isCI,
  fullyParallel: true,

  reporter: isCI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'on-failure' }]],

  use: {
    baseURL: 'http://localhost:3000',
    // Failure artifacts: kept only for tests that fail, discarded otherwise.
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    ...(includeWebkit ? [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }] : []),
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !isCI,
  },
})
