import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { startProject } from '../tests/account/harness';
import { doNext } from './player';
import { device, makeAccount, signIn, syncNow } from './project';

/** How many evenings in a row. The full check before a release is NIGHTS=14. */
const NIGHTS = Number(process.env.NIGHTS ?? 2);
const DAY = 86_400_000;

/** One evening from the first screen to the last, at the speed of a learner on the clock of the page. */
async function evening(page: Page) {
  const kinds: Record<string, number> = {};
  await page.getByRole('button', { name: /^Start tonight/ }).click();
  let same = 0;
  for (let n = 0; n < 1500; n++) {
    const kind = await doNext(page, n % 7 !== 0);
    if (kind) {
      same = 0;
      const block = kind.split(':')[0]!;
      kinds[block] = (kinds[block] ?? 0) + 1;
      // Putting a word in its place takes a moment, an answer takes a while.
      await page.clock.runFor(kind.endsWith(': order') ? 3_000 : 11_000);
    } else {
      if (await page.getByRole('heading', { name: 'That was your evening' }).isVisible()) return { minutes: Number(await page.locator('.finish-facts strong').first().textContent()), kinds, actions: n };
      // A line being spoken, or something being saved.
      if (++same > 200) throw new Error(`Stuck at: ${await page.getByRole('main').innerText()}`);
      await page.clock.runFor(500);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  throw new Error('The evening did not end.');
}

test(`${NIGHTS} evenings in a row, laptop and phone in turn, with one account`, async ({ browser }) => {
  test.setTimeout(60_000 + NIGHTS * 45_000);
  const p = await startProject({ older: false });
  const laptop = await device(browser, p);
  const phone = await device(browser, p, true);
  const first = new Date().setHours(19, 0, 0, 0);
  for (const d of [laptop, phone]) {
    await d.page.clock.install({ time: first });
    // Sound plays in real time, whatever the clock of the page says: here a recording takes three seconds on that clock.
    await d.page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        this.dispatchEvent(new Event('playing'));
        setTimeout(() => this.dispatchEvent(new Event('ended')), 3000);
        return Promise.resolve();
      };
    });
  }
  await laptop.page.goto(`/#join=${p.owner}`);
  await makeAccount(laptop.page, 'ali');
  await laptop.page.getByLabel('Your name').fill('Ali');
  await laptop.page.getByRole('button', { name: 'Start learning' }).click();
  await laptop.page.getByRole('button', { name: '60 min' }).click();
  await syncNow(laptop.page);
  await phone.page.goto('/');
  await signIn(phone.page, 'ali');
  await expect(phone.page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();

  for (let night = 0; night < NIGHTS; night++) {
    const { page } = night % 2 ? phone : laptop;
    // The other device was used last night: opening this one is enough to have everything.
    await page.clock.fastForward(first + 600_000 + night * DAY - (await page.evaluate(() => Date.now())));
    await page.reload();
    if (night) await expect(page.getByRole('main')).toContainText(`You: ${night} ${night === 1 ? 'day' : 'days'} in a row`);
    const r = await evening(page);
    console.log(`night ${night + 1}: ${r.minutes} min, ${r.actions} actions, ${JSON.stringify(r.kinds)}`);
    expect(r.minutes).toBeGreaterThanOrEqual(55);
    expect(r.minutes).toBeLessThanOrEqual(66);
    await page.getByRole('button', { name: 'Done for tonight' }).click();
    await expect(page.getByRole('button', { name: 'Ten more minutes' })).toBeVisible();
    await syncNow(page);
  }
  expect([...laptop.errors, ...phone.errors]).toEqual([]);
  await laptop.ctx.close();
  await phone.ctx.close();
});

/** Put the clock of a running evening near its end. */
async function nearTheEnd(page: Page) {
  await page.getByRole('button', { name: /^Start tonight/ }).click();
  await expect(page.getByRole('button', { name: 'Turn over' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('.evening'))!;
    const e = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...e, ms: (e.minutes - 0.5) * 60_000 }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Carry on with tonight' }).click();
  await expect(page.getByRole('heading', { name: 'That was your evening' })).toBeVisible();
}

// Only the headings of the game's last screens: exercises can hold words like "wonen" too.
const RESULT = /wins!$|^A draw!$|^Together: \d+ points/;
const OVER = new RegExp(`${RESULT.source}|^Your half is done$`);

test('two devices finish an evening together with ten minutes for two', async ({ browser }) => {
  const p = await startProject({ older: false });
  const a = await device(browser, p);
  await a.page.goto(`/#join=${p.owner}`);
  await makeAccount(a.page, 'ali');
  await a.page.getByLabel('Your name').fill('Ali');
  await a.page.getByRole('button', { name: 'Start learning' }).click();
  await a.page.getByRole('button', { name: 'Play together' }).click();
  await a.page.getByRole('button', { name: 'Make an invite link' }).click();
  const link = await a.page.getByRole('textbox', { name: 'Invite link' }).inputValue();
  const n = await device(browser, p, true);
  await n.page.goto(link);
  await makeAccount(n.page, 'negar');
  await n.page.getByLabel('Your name').fill('Negar');
  await n.page.getByRole('button', { name: 'Start learning' }).click();
  await a.page.getByRole('button', { name: 'Tonight' }).click();
  await Promise.all([nearTheEnd(a.page), nearTheEnd(n.page)]);

  await a.page.getByRole('button', { name: 'Play with Negar' }).click();
  // Negar's last screen offers the game that is already there instead of a second one.
  await n.page.getByRole('button', { name: 'Join Ali' }).click({ timeout: 20_000 });
  const play = async (page: Page, done: () => Promise<boolean>) => {
    for (let i = 0; i < 200 && !(await done()); i++) if (!(await doNext(page, i % 3 > 0))) await page.waitForTimeout(100);
  };
  const over = (page: Page) => () => page.getByRole('heading', { name: OVER }).isVisible();
  await Promise.all([play(a.page, over(a.page)), play(n.page, over(n.page))]);
  for (const { page } of [a, n]) {
    await expect(page.getByRole('heading', { name: RESULT })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'That was your evening' })).toBeVisible();
  }
  expect((await p.db.query('select 1 from samen_games')).rows).toHaveLength(1);
  expect([...a.errors, ...n.errors]).toEqual([]);
  await a.ctx.close();
  await n.ctx.close();
});
