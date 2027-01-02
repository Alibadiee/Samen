import { expect, test } from '@playwright/test';
import { addLearner, watchErrors } from './fixtures';

test('listening with the screen off is one long recording that plays, pauses and skips', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const Real = window.Audio;
    window.Audio = function (src?: string) {
      return ((window as unknown as { pocket: HTMLAudioElement }).pocket = new Real(src));
    } as unknown as typeof Audio;
  });
  const now = () => page.evaluate(() => { const { currentTime, duration, paused } = (window as unknown as { pocket: HTMLAudioElement }).pocket; return { currentTime, duration, paused }; });
  await addLearner(page, 'Negar');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: '5 min', exact: true }).click();
  await page.getByRole('button', { name: 'Screen off' }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.getByText('You can lock your phone now.')).toBeVisible();
  await expect.poll(async () => (await now()).currentTime).toBeGreaterThan(0.5);
  expect((await now()).duration).toBeGreaterThan(280);
  const first = await page.locator('.headword').textContent();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.headword')).not.toHaveText(first!);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  expect((await now()).paused).toBe(true);
  // A short listen does not count, and goes back home.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('heading', { name: 'Hoi Negar!' })).toBeVisible();
  expect(errors).toEqual([]);
});
