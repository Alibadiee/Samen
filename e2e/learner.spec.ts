import { expect, test } from '@playwright/test';
import { addLearner, doWordCards, watchErrors } from './fixtures';

test('first run: add a learner, visit every section, and come back after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Ali');
  await expect(page.getByText('Find your starting point')).toBeVisible();
  const sections: [string, RegExp][] = [
    ['Course map', /Meeting people/],
    ['Trouble spots', /Trouble spots|nothing to fix|No trouble/i],
    ['Play together', /Co-op games/],
    ['Where am I?', /B1/],
    ['Settings', /Learner: Ali/],
    ['Today', /Hoi Ali!/],
  ];
  for (const [nav, expected] of sections) {
    await page.getByRole('navigation').getByRole('button', { name: nav }).click();
    await expect(page.getByRole('main')).toContainText(expected);
    await expect(page.getByRole('navigation').getByRole('button', { name: nav })).toHaveAttribute('aria-current', 'page');
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('tonight’s session: new words are learned, XP is earned and kept after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Negar');
  await page.getByRole('button', { name: 'Start tonight’s session' }).click();
  const n = await doWordCards(page);
  expect(n).toBeGreaterThan(5);
  await expect(page.getByText('Practice done!')).toBeVisible();
  await expect(page.getByText('Start the lesson')).toBeVisible();
  const xpOf = async () => Number(/(\d+) XP/.exec((await page.locator('.nav .who').textContent()) ?? '')?.[1]);
  await expect.poll(xpOf).toBeGreaterThan(0);
  const xp = await xpOf();
  await page.reload();
  await expect(page.locator('.nav .who')).toContainText(`${xp} XP`);
  // The streak started today.
  await expect(page.getByRole('main')).toContainText('🔥 1');
  expect(errors).toEqual([]);
});

test('placement test: thirty items without feedback, then a saved starting point', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Ali');
  await page.getByRole('button', { name: 'Take the test' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 40; i++) {
    if (await page.getByRole('heading', { name: 'Your starting point' }).isVisible()) break;
    const counter = await page.getByText(/^\d+ \/ \d+$/).textContent();
    await expect(page.getByText('Not quite.')).toHaveCount(0);
    const skip = page.getByRole('button', { name: 'Can’t play audio here: skip' });
    const dontKnow = page.getByRole('button', { name: 'I don’t know' });
    if (await skip.isVisible()) await skip.click();
    else if (await dontKnow.isVisible()) await dontKnow.click();
    else await page.getByRole('button', { name: 'Hard' }).click();
    await expect(page.getByText(/^\d+ \/ \d+$/).or(page.getByRole('heading', { name: 'Your starting point' }))).not.toHaveText(counter ?? '');
  }
  await expect(page.getByRole('heading', { name: 'Your starting point' })).toBeVisible();
  await expect(page.getByText(/Suggested start: unit 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Save and start' }).click();
  await expect(page.getByText('Find your starting point')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('backup: download on one computer, restore on a fresh one', async ({ page, browser }) => {
  await addLearner(page, 'Ali');
  await page.getByRole('button', { name: 'Settings' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const file = await download.path();
  const fresh = await browser.newContext();
  const p2 = await fresh.newPage();
  await p2.goto('/');
  await p2.getByText('Already learning on another computer, or restoring?').click();
  await p2.getByLabel('Restore from a backup file').setInputFiles(file);
  await p2.getByRole('button', { name: 'Merge into this computer' }).click();
  await expect(p2.getByRole('button', { name: 'Ali', exact: true })).toBeVisible();
  await fresh.close();
});

test('works offline after the first visit (installable app with an offline cache)', async ({ page, context }) => {
  await addLearner(page, 'Ali');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  await page.getByRole('button', { name: 'Start tonight’s session' }).click();
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();
  await context.setOffline(false);
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  expect(manifest.short_name).toBe('Samen');
});
