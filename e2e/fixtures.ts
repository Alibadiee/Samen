import type { BrowserContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { startSupabase, TEST_KEY } from '../tests/sync/supabaseHarness';

export const SUPABASE_URL = 'https://e2etest.supabase.co';

/** One emulated Supabase project (the real setup.sql in Postgres), shared by every "computer" (browser context) routed to it. */
export async function emulatedSupabase() {
  const sb = await startSupabase();
  return {
    code: sb.code,
    sb,
    async attach(ctx: BrowserContext) {
      await ctx.route(`${SUPABASE_URL}/**`, async (route) => {
        const req = route.request();
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const res = await sb.fetchShim(req.url(), { method: 'POST', headers: await req.allHeaders(), body: req.postData() ?? '{}' });
        await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text(), headers: cors });
      });
    },
  };
}

/** Fail the test on any uncaught page error. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function addLearner(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('New learner').fill(name);
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('heading', { name: `Hoi ${name}!` })).toBeVisible();
}

/** Work through new-word cards, answering "Knew it", for up to `max` cards or until the session ends. */
export async function doWordCards(page: Page, max = 100) {
  for (let i = 0; i < max; i++) {
    const done = page.getByText(/Practice done!|Nothing due right now/);
    const gotIt = page.getByRole('button', { name: 'Got it' });
    const show = page.getByRole('button', { name: 'Show meaning' });
    // The plan loads asynchronously: wait until a card (or the end screen) is on screen before deciding.
    await expect(done.or(gotIt).or(show)).toBeVisible();
    if (await done.isVisible()) return i;
    if (await gotIt.isVisible()) await gotIt.click();
    await show.click();
    await page.getByRole('button', { name: 'Knew it' }).click();
    await page.waitForFunction((n) => !document.body.textContent?.includes(`${n} / `) || document.body.textContent.includes('Practice done!'), i + 1);
  }
  return max;
}

export async function pair(page: Page, code: string) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Supabase project URL').fill(SUPABASE_URL);
  await page.getByLabel('Publishable key').fill(TEST_KEY);
  await page.getByLabel('Sync code').fill(code);
  await page.getByRole('button', { name: 'Pair this computer' }).click();
}
