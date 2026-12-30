import type { Browser, BrowserContext, Page } from '@playwright/test';
import { PASSWORD, type startProject } from '../tests/account/harness';
import { SUPABASE_URL, watchErrors } from './fixtures';

/** The build with accounts on (playwright.config.ts). Supabase is emulated; the SQL is the real one. */
export const APP = 'http://localhost:4180/';
export type Project = Awaited<ReturnType<typeof startProject>>;

/** A fresh browser on a laptop or phone. */
export async function device(browser: Browser, p: Project, phone = false): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ baseURL: APP, ...(phone && { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) });
  await ctx.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    if (p.state.offline) return route.abort('internetdisconnected');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await p.fetchShim(req.url(), { method: 'POST', headers: await req.allHeaders(), body: req.postData() ?? '{}' });
    await route.fulfill({ status: res.status, ...(res.status !== 204 && { contentType: 'application/json', body: await res.text() }), headers: cors });
  });
  const page = await ctx.newPage();
  return { ctx, page, errors: watchErrors(page) };
}

export const signIn = async (page: Page, username: string, password = PASSWORD) => {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
};
export const makeAccount = async (page: Page, username: string) => {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Make my account' }).click();
};
/** Coming back to the tab sends and fetches; there is no button for it. */
export const syncNow = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
