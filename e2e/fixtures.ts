import { readFileSync } from 'node:fs';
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

const lexicon = JSON.parse(readFileSync(new URL('../content/units/u01.json', import.meta.url), 'utf8')).lexicon as { lemma: string; article?: string; en: string }[];

/** Learn the first group of five new words of a new learner: meet them, choose the meaning, type them. */
export async function learnFiveWords(page: Page) {
  const word = page.locator('.headword');
  for (let i = 0; i < 5; i++) {
    await expect(word).toContainText(lexicon[i]!.lemma);
    await page.getByRole('button', { name: 'Got it' }).click();
  }
  for (let i = 0; i < 5; i++) {
    await expect(word).toContainText(lexicon[i]!.lemma);
    await page.locator('.options').getByText(lexicon[i]!.en, { exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  for (let i = 0; i < 5; i++) {
    await expect(word).toHaveText(lexicon[i]!.en);
    const l = lexicon[i]!;
    await page.getByLabel('Dutch word').fill(l.article ? `${l.article} ${l.lemma}` : l.lemma);
    await page.getByRole('button', { name: 'Check' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
}

export async function pair(page: Page, code: string) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Supabase project URL').fill(SUPABASE_URL);
  await page.getByLabel('Publishable key').fill(TEST_KEY);
  await page.getByLabel('Sync code').fill(code);
  await page.getByRole('button', { name: 'Pair this computer' }).click();
}
