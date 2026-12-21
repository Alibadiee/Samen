import { defineConfig } from '@playwright/test';

/**
 * Browser end-to-end tests against the production build.
 * The Apps Script relay is emulated by running relay/Code.gs in Node (see e2e/fixtures.ts),
 * so no Google account or network is needed.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4179',
    trace: 'retain-on-failure',
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4179 --strictPort',
    url: 'http://localhost:4179',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
