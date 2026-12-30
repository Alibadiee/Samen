import type { Browser, BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { PASSWORD, startProject } from '../tests/account/harness';
import { doWordCards, pair, SUPABASE_URL, watchErrors } from './fixtures';

/** The build with accounts on (playwright.config.ts). Supabase is emulated; the SQL is the real one. */
const APP = 'http://localhost:4180/';
type Project = Awaited<ReturnType<typeof startProject>>;

/** A fresh browser on a laptop or phone. */
async function device(browser: Browser, p: Project, phone = false): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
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

const signIn = async (page: Page, username: string, password = PASSWORD) => {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
};
const makeAccount = async (page: Page, username: string) => {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Make my account' }).click();
};
/** Coming back to the tab sends and fetches; there is no button for it. */
const syncNow = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

/** Everything the older app keeps in this browser. */
const dump = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('samen');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const all = (store: string) => new Promise<unknown[]>((ok) => ((db.transaction(store).objectStore(store).getAll() as IDBRequest<unknown[]>).onsuccess = (e) => ok((e.target as IDBRequest<unknown[]>).result)));
    return { events: await all('events'), meta: await all('meta') };
  });

/** Put it at the address with accounts, as if the app there had been updated. */
const restore = (page: Page, data: Awaited<ReturnType<typeof dump>>) =>
  page.evaluate(async (d) => {
    await new Promise<void>((ok, no) => {
      const r = indexedDB.open('samen', 10); // Dexie's version 1
      r.onupgradeneeded = () => {
        const events = r.result.createObjectStore('events', { keyPath: 'id' });
        events.createIndex('profileId', 'profileId');
        events.createIndex('hlc', 'hlc');
        events.createIndex('[profileId+deviceId+seq]', ['profileId', 'deviceId', 'seq']);
        r.result.createObjectStore('meta', { keyPath: 'key' });
      };
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction(['events', 'meta'], 'readwrite');
        for (const e of d.events) t.objectStore('events').put(e);
        for (const m of d.meta) t.objectStore('meta').put(m);
        t.oncomplete = () => (r.result.close(), ok());
      };
    });
  }, data);

test('older progress moves to an account, opens on a phone, and the laptop can change hands', async ({ browser }) => {
  const p = await startProject();
  // Before accounts: Ali and Negar on one laptop, connected with the sync code.
  const old = await device(browser, p);
  await old.page.goto('http://localhost:4179/');
  await old.page.getByLabel('New learner').fill('Negar');
  await old.page.getByRole('button', { name: 'Add' }).click();
  await old.page.getByRole('button', { name: 'Switch learner' }).click();
  await old.page.getByLabel('New learner').fill('Ali');
  await old.page.getByRole('button', { name: 'Add' }).click();
  await old.page.getByRole('button', { name: 'Start tonight’s session' }).click();
  await doWordCards(old.page, 3);
  await old.page.getByRole('button', { name: 'Finish early' }).click();
  await expect(old.page.getByText('Practice done!')).toBeVisible();
  await pair(old.page, p.code);
  await expect(old.page.getByText(/^Up to date/).first()).toBeVisible();
  const who = await old.page.locator('.nav .who').textContent();
  expect(who).toMatch(/Ali · [1-9]\d* XP/);
  const data = await dump(old.page);
  await old.ctx.close();

  const laptop = await device(browser, p);
  await laptop.page.goto('/icon-192.png');
  await restore(laptop.page, data);
  await laptop.page.goto('/');
  await expect(laptop.page.getByText(/progress already on this computer comes along/)).toBeVisible();
  await shot(laptop.page, 'sign-in');
  await laptop.page.getByRole('button', { name: 'I am new, make an account' }).click();
  await makeAccount(laptop.page, 'ali');
  await expect(laptop.page.getByRole('heading', { name: 'Which one is you?' })).toBeVisible();
  await shot(laptop.page, 'which-one');
  await laptop.page.getByRole('button', { name: 'Ali', exact: true }).click();
  await laptop.page.getByRole('button', { name: 'Yes, I am Ali' }).click();
  await expect(laptop.page.locator('.nav .who')).toHaveText(who!);

  // The phone needs only the username and password.
  const phone = await device(browser, p, true);
  await phone.page.goto('/');
  await signIn(phone.page, 'ali');
  await expect(phone.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  await expect(phone.page.locator('.nav .who')).toHaveText(who!);
  await shot(phone.page, 'tonight-phone');

  // Every evening after that: no questions, also without a connection.
  p.state.offline = true;
  await laptop.page.reload();
  await expect(laptop.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  p.state.offline = false;

  // Someone not invited gets no further than the door.
  const stranger = await device(browser, p);
  await stranger.page.goto('/');
  await expect(stranger.page.getByRole('button', { name: /make an account/ })).toHaveCount(0);
  await signIn(stranger.page, 'ali', 'not the password');
  await expect(stranger.page.getByRole('alert')).toHaveText('That username or password is not right.');

  // Ali signs out and nothing of Ali's account stays; Negar takes the laptop and only her own learner is offered.
  await laptop.page.getByRole('button', { name: 'Settings' }).click();
  await laptop.page.getByRole('button', { name: 'Switch account or sign out' }).click();
  await expect(laptop.page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect((await laptop.page.evaluate(() => indexedDB.databases())).map((d) => d.name)).toEqual(['samen']);
  await laptop.page.getByRole('button', { name: 'I am new, make an account' }).click();
  await makeAccount(laptop.page, 'negar');
  await expect(laptop.page.getByRole('button', { name: 'Negar', exact: true })).toBeVisible();
  await expect(laptop.page.getByRole('button', { name: 'Ali', exact: true })).toHaveCount(0);
  await laptop.page.getByRole('button', { name: 'Negar', exact: true }).click();
  await laptop.page.getByRole('button', { name: 'Yes, I am Negar' }).click();
  await expect(laptop.page.getByRole('heading', { name: 'Hoi Negar!' })).toBeVisible();
  // They shared everything before, so they still share the street.
  await expect(laptop.page.getByText(/Ali practised today/)).toBeVisible();
  expect([...laptop.errors, ...phone.errors]).toEqual([]);
  for (const d of [laptop, phone, stranger]) await d.ctx.close();
});

test('invite by link, share the street, and play without codes, live and later', async ({ browser }) => {
  const p = await startProject({ older: false });
  const a = await device(browser, p);
  await a.page.goto(`/#join=${p.owner}`);
  await makeAccount(a.page, 'ali');
  await a.page.getByLabel('Your name').fill('Ali');
  await a.page.getByRole('button', { name: 'Start learning' }).click();
  await expect(a.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  expect(a.page.url()).toBe(APP);
  await a.page.getByRole('button', { name: 'Play together' }).click();
  await a.page.getByRole('button', { name: 'Make an invite link' }).click();
  const link = await a.page.getByRole('textbox', { name: 'Invite link' }).inputValue();

  const n = await device(browser, p, true);
  await n.page.goto(link);
  await expect(n.page.getByText(/You are invited/)).toBeVisible();
  expect(n.page.url()).not.toContain('join');
  await shot(n.page, 'sign-in-phone');
  await makeAccount(n.page, 'negar');
  await n.page.getByLabel('Your name').fill('Negar');
  await n.page.getByRole('button', { name: 'Start learning' }).click();
  await expect(n.page.getByRole('heading', { name: 'Hoi Negar!' })).toBeVisible();

  // Partners after both say yes.
  await expect(a.page.getByRole('heading', { name: 'Negar' })).toBeVisible({ timeout: 15_000 });
  await a.page.getByText('More', { exact: true }).click();
  await a.page.getByRole('button', { name: 'Ask to share one street as partners' }).click();
  await n.page.getByRole('button', { name: 'Play together' }).click();
  await n.page.getByRole('button', { name: 'Yes, partners' }).click();
  await expect(n.page.getByText(/Your partner/)).toBeVisible();
  await shot(n.page, 'friends-phone');

  // Ali starts; Negar sees it on her phone's first screen and joins with one tap.
  await expect(a.page.getByText(/Your partner · in Samen now/)).toBeVisible({ timeout: 15_000 });
  await expect(a.page.getByText('In Samen now: you, Negar')).toBeVisible();
  await shot(a.page, 'friends');
  await a.page.getByRole('button', { name: 'Play with Negar now' }).click();
  await expect(a.page.getByText(/sees your game when they open Samen/)).toBeVisible();
  // The invitation also reaches her outside the play screen.
  await n.page.getByRole('button', { name: 'Words' }).click();
  await expect(n.page.getByText('Ali wants to play Word duel')).toBeVisible({ timeout: 20_000 });
  await shot(n.page, 'invite-phone');
  await n.page.getByRole('button', { name: 'Later' }).click();
  await expect(n.page.getByText('Ali wants to play Word duel')).toBeHidden();
  await n.page.getByRole('button', { name: 'Tonight' }).click();
  await n.page.getByRole('button', { name: 'Join Ali' }).click();
  await expect(a.page.getByText(/Negar 0\/10/)).toBeVisible({ timeout: 15_000 });

  const playAll = async (page: Page) => {
    for (let i = 0; i < 10; i++) {
      await page.getByRole('textbox').fill('weet ik niet');
      await page.getByRole('button', { name: /Check/ }).click();
      await page.getByRole('button', { name: /Next|Continue/ }).click();
    }
  };
  // Ali finishes and leaves; Negar finishes later; both have the game.
  await playAll(a.page);
  await expect(a.page.getByRole('heading', { name: 'Your half is done' })).toBeVisible();
  await a.page.getByRole('button', { name: 'Done for now' }).click();
  await expect(a.page.getByText(/waiting for Negar to play/)).toBeVisible();
  await playAll(n.page);
  await expect(n.page.getByText(/Ali: \d+ points|Negar: \d+ points/).first()).toBeVisible({ timeout: 15_000 });
  await expect(a.page.getByRole('heading', { name: 'Last games' })).toBeVisible({ timeout: 15_000 });
  // Alone, the same games work without anyone else.
  await a.page.getByRole('button', { name: 'Play alone' }).click();
  await playAll(a.page);
  await expect(a.page.getByRole('heading', { name: '0 of 10 right' })).toBeVisible();
  await a.page.getByRole('button', { name: 'Done' }).click();
  await expect(a.page.getByRole('heading', { name: 'Play together' })).toBeVisible();
  await a.page.getByRole('button', { name: 'Settings' }).click();
  await syncNow(a.page);
  await expect(a.page.locator('.nav .who')).not.toContainText('· 0 XP');
  await shot(a.page, 'account');
  expect([...a.errors, ...n.errors]).toEqual([]);
  await a.ctx.close();
  await n.ctx.close();
});

test('back, reload and the phone all keep your place, without a code', async ({ browser }) => {
  const p = await startProject({ older: false });
  const a = await device(browser, p);
  await a.page.goto(`/#join=${p.owner}`);
  await makeAccount(a.page, 'ali');
  await a.page.getByLabel('Your name').fill('Ali');
  await a.page.getByRole('button', { name: 'Start learning' }).click();
  await a.page.getByRole('button', { name: 'Words' }).click();
  await a.page.getByRole('button', { name: 'Progress' }).click();
  await a.page.goBack();
  await expect(a.page.getByRole('heading', { name: 'Your words' })).toBeVisible();
  await a.page.reload();
  await expect(a.page.getByRole('heading', { name: 'Your words' })).toBeVisible();
  await a.page.goBack();
  await expect(a.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();

  // Stop in the middle of the questions about the first conversation.
  await a.page.getByRole('button', { name: 'Our street' }).click();
  await a.page.getByRole('button', { name: /New neighbours/ }).click();
  await a.page.getByRole('button', { name: 'Answer questions' }).click();
  await a.page.getByRole('radio').first().click();
  await a.page.getByRole('button', { name: 'Check' }).click();
  await a.page.getByRole('button', { name: 'Continue' }).click();
  await expect(a.page.getByText('Question 2 of 4')).toBeVisible();
  await a.page.reload();
  await expect(a.page.getByText('Question 2 of 4')).toBeVisible();
  await syncNow(a.page);
  await expect.poll(() => p.db.query('select 1 from samen_account_files where path like $1', ['%places%']).then((r) => r.rows.length)).toBe(1);

  const phone = await device(browser, p, true);
  await phone.page.goto('/');
  await signIn(phone.page, 'ali');
  await phone.page.getByRole('button', { name: /^Carry on/ }).click();
  await expect(phone.page.getByText('Question 2 of 4')).toBeVisible();
  // Leaving a lesson does not leave it in the way of Back.
  await phone.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(phone.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  await phone.page.getByRole('button', { name: 'Settings' }).click();
  await expect(phone.page.getByText(/sync|code\b/i)).toHaveCount(0);
  expect([...a.errors, ...phone.errors]).toEqual([]);
  await a.ctx.close();
  await phone.ctx.close();
});

test('the person who manages Samen adds, changes and deletes accounts', async ({ browser }) => {
  const p = await startProject({ older: false });
  const a = await device(browser, p);
  await a.page.goto(`/#join=${p.owner}`);
  await makeAccount(a.page, 'ali');
  await a.page.getByRole('button', { name: 'Start learning' }).click();
  await a.page.getByRole('button', { name: 'Settings' }).click();
  await a.page.getByRole('button', { name: 'Add an account' }).click();
  const form = a.page.getByRole('form', { name: 'New account' });
  await form.getByLabel('Name', { exact: true }).fill('Negar');
  await form.getByLabel('Username').fill('negar');
  await form.getByLabel('First password').fill(PASSWORD);
  await form.getByRole('button', { name: 'Add account' }).click();
  const row = a.page.getByRole('listitem', { name: 'Negar' });
  await expect(row).toContainText('has not started yet');

  const n = await device(browser, p, true);
  await n.page.goto('/');
  await shot(n.page, 'sign-in-phone-plain');
  await signIn(n.page, 'negar');
  await expect(n.page.getByLabel('Your name')).toHaveValue('Negar');
  await n.page.getByRole('button', { name: 'Start learning' }).click();
  await expect(n.page.getByRole('heading', { name: 'Hoi Negar!' })).toBeVisible();
  // Closing the browser does not sign out.
  await n.page.reload();
  await expect(n.page.getByRole('heading', { name: 'Hoi Negar!' })).toBeVisible();
  await n.page.getByRole('button', { name: 'Settings' }).click();
  await expect(n.page.getByText(/Signed in as/)).toContainText('negar');
  await expect(n.page.getByRole('heading', { name: /Everyone’s accounts/ })).toHaveCount(0);

  // Negar chooses her own password; later she forgets it and Ali sets a new one.
  await n.page.getByText('Change username or password').click();
  await n.page.getByLabel('Current password').fill(PASSWORD);
  await n.page.getByLabel(/New password/).fill('mijn-eigen-woord');
  await n.page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(n.page.getByText(/^Saved/)).toBeVisible();
  if (process.env.SHOTS) await a.page.getByRole('region', { name: 'Everyone’s accounts' }).screenshot({ path: `${process.env.SHOTS}/accounts-list.png` });
  await row.getByRole('button', { name: 'Change' }).click();
  await row.getByLabel(/New password/).fill('nieuw-van-ali');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByRole('button', { name: 'Change' })).toBeVisible();
  for (const t of p.access.values()) t.until = 0;
  await syncNow(n.page);
  await n.page.getByLabel('Password', { exact: true }).fill('nieuw-van-ali');
  await n.page.getByRole('button', { name: 'Sign in again' }).click();
  await expect(n.page.getByText(/^Saved/).first()).toBeVisible();

  await row.getByRole('button', { name: 'Delete' }).click();
  await row.getByRole('button', { name: 'Delete Negar’s account' }).click();
  await expect(row).toHaveCount(0);
  const again = await device(browser, p);
  await again.page.goto('/');
  await signIn(again.page, 'negar', 'nieuw-van-ali');
  await expect(again.page.getByRole('alert')).toHaveText('That username or password is not right.');
  expect(a.errors).toEqual([]);
  for (const d of [a, n, again]) await d.ctx.close();
});
