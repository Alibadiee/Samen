import { expect, test } from '@playwright/test';
import { addLearner, learnFiveWords, watchErrors } from './fixtures';
import { doNext } from './player';

test('first run: add a learner, visit every section, and come back after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Ali');
  await expect(page.getByText('Find my house')).toBeVisible();
  const sections: [string, RegExp][] = [
    ['Lessons', /Meeting people/],
    ['Words', /words in the houses/],
    ['Play together', /One laptop/],
    ['Progress', /B1/],
    ['Settings', /Learner: Ali/],
    ['Tonight', /Hoi Ali!/],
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

test('tonight’s evening: new words are learned, XP is earned, and it carries on after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Negar');
  await page.getByRole('button', { name: '60 min' }).click();
  await page.getByRole('button', { name: 'Start tonight’s hour' }).click();
  await learnFiveWords(page);
  const evening = page.getByRole('progressbar', { name: 'Your evening' });
  await expect(evening).toHaveAttribute('aria-valuemax', '60');
  // The five are put with their meanings. Wrong pairs are tried until one fits.
  const board = page.getByRole('heading', { name: 'Put them together' });
  await expect(board).toBeVisible();
  for (let i = 0; i < 300 && (await board.isVisible()); i++) {
    await doNext(page, true, 'Put them together');
    await page.waitForTimeout(60);
  }
  // A reload carries on with the next words.
  await expect(page.getByRole('button', { name: 'Turn over' })).toBeVisible();
  const word = await page.locator('.headword').textContent();
  await page.reload();
  await expect(page.locator('.headword')).toHaveText(word!);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.nav .who')).toContainText('5 XP');
  await expect(page.getByRole('button', { name: 'Carry on with tonight' })).toBeVisible();
  // The length is remembered, and the streak started today.
  await page.reload();
  await expect(page.getByRole('button', { name: '60 min' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('main')).toContainText('You: 1 day in a row');
  expect(errors).toEqual([]);
});

test('quick check: twelve items without feedback, then a saved starting point', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Ali');
  await page.getByRole('button', { name: /Find my house/ }).click();
  await page.getByRole('button', { name: /^Quick check/ }).click();
  for (let i = 0; i < 15; i++) {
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
  await expect(page.getByText('House 1: Meeting people')).toBeVisible();
  await page.getByRole('button', { name: 'A house harder' }).click();
  await expect(page.getByText('House 2: Supermarket and market')).toBeVisible();
  await page.getByRole('button', { name: 'Save and start' }).click();
  await expect(page.getByText('Find your starting point')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('backup: download on one computer, restore on a fresh one', async ({ page, browser }) => {
  await addLearner(page, 'Ali');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByText(/^Advanced/).click();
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
  await page.getByRole('button', { name: /^Start tonight/ }).click();
  await expect(page.getByRole('button', { name: 'Turn over' })).toBeVisible();
  await context.setOffline(false);
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  expect(manifest.short_name).toBe('Samen');
});

test('listening along: one press, then it goes on by itself', async ({ page }) => {
  const errors = watchErrors(page);
  // Every line takes a tenth of a second, in the browser's voice and in the recordings.
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      this.dispatchEvent(new Event('playing'));
      setTimeout(() => this.dispatchEvent(new Event('ended')), 100);
      return Promise.resolve();
    };
    const voices = ['nl-NL', 'en-GB'].map((lang) => ({ lang, name: lang, voiceURI: lang, localService: true, default: false }));
    window.SpeechSynthesisUtterance = class { text: string; constructor(t: string) { this.text = t; } } as unknown as typeof SpeechSynthesisUtterance;
    const speak = (u: SpeechSynthesisUtterance) => setTimeout(() => (u.onstart?.({} as SpeechSynthesisEvent), u.onend?.({} as SpeechSynthesisEvent)), 100);
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, speak, cancel: () => {}, addEventListener: () => {}, removeEventListener: () => {} } });
  });
  await addLearner(page, 'Ali');
  await expect(page.locator('.two-ways > .card')).toHaveCount(6);
  // In the gym: one press, one word, and a way to stop.
  await page.getByRole('button', { name: 'Gym', exact: true }).click();
  await expect(page.locator('.drill-face strong')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: '5 min' }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  const word = (await page.locator('.hear .headword').textContent())!;
  await expect(page.locator('.hear-cue')).toHaveText('What does it mean?');
  await expect(page.locator('.hear-cue')).toHaveText('Say it after me', { timeout: 8000 });
  await expect(page.locator('.hear .headword')).not.toHaveText(word, { timeout: 15_000 });
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.hear .stage')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('heading', { name: 'Hoi Ali!' }).or(page.getByText('Goed geluisterd!'))).toBeVisible();
  expect(errors).toEqual([]);
});

test('a little story: the characters act it out line by line, then questions and XP', async ({ page }) => {
  const errors = watchErrors(page);
  await addLearner(page, 'Ali');
  await page.getByRole('button', { name: 'Watch the story' }).click();
  await page.getByRole('button', { name: 'Play the story' }).click();
  await expect(page.locator('.says')).toContainText('Hoi Marieke! Wat doe jij hier?');
  // The word that is said is marked, and the speaker talks.
  await expect(page.locator('.says .sounds')).toBeVisible();
  await expect(page.locator('.person.talking')).toHaveCount(1);
  for (let i = 1; i < 11; i++) await page.getByRole('button', { name: 'Next line' }).click();
  await expect(page.locator('.says')).toContainText('En hij zegt niet eens dank je wel!');
  await page.getByRole('button', { name: 'Answer questions' }).click();
  for (const a of ['Syrup waffles', 'You take it', 'The gull']) {
    await page.getByRole('radio', { name: a }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await page.getByRole('button', { name: 'All stories' }).click();
  await expect(page.getByText('Watched')).toHaveCount(1);
  await expect(page.getByText('Ali · 5 XP')).toBeVisible();
  expect(errors).toEqual([]);
});
