import { defineConfig } from '@playwright/test';

/**
 * Browser end-to-end tests against the production build.
 * Supabase is emulated by running supabase/setup.sql in PGlite (see e2e/fixtures.ts),
 * so no Supabase account or network is needed.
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
  webServer: [
    {
      command: 'npx vite build && npx vite preview --port 4179 --strictPort',
      url: 'http://localhost:4179',
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_KEY: '', VITE_GOOGLE_CLIENT_ID: '' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The same app with accounts switched on (e2e/accounts.spec.ts).
      command: 'npx vite build --outDir dist-accounts && npx vite preview --outDir dist-accounts --port 4180 --strictPort --bypass-lock',
      url: 'http://localhost:4180',
      env: { VITE_SUPABASE_URL: 'https://e2etest.supabase.co', VITE_SUPABASE_KEY: 'sb_publishable_test', VITE_GOOGLE_CLIENT_ID: 'e2e.apps.googleusercontent.com' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
