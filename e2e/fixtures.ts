import type { BrowserContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { loadRelayScript } from '../tests/sync/appsScriptHarness';

export const RELAY_URL = 'https://script.google.com/macros/s/e2e-test/exec';

/** One emulated relay (the real Code.gs in a VM), shared by every "computer" (browser context) that is routed to it. */
export function emulatedRelay() {
  const relay = loadRelayScript();
  const code = relay.g.setup();
  return {
    code,
    relay,
    async attach(ctx: BrowserContext) {
      await ctx.route(`${RELAY_URL}**`, async (route) => {
        const out = relay.g.doPost({ postData: { contents: route.request().postData() ?? '{}' } });
        await route.fulfill({ status: 200, contentType: 'application/json', body: out.text, headers: { 'access-control-allow-origin': '*' } });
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
  await page.getByLabel('Relay address').fill(RELAY_URL);
  await page.getByLabel('Sync code').fill(code);
  await page.getByRole('button', { name: 'Pair this computer' }).click();
}
