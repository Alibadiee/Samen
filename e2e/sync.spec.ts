import { expect, test } from '@playwright/test';
import { addLearner, doWordCards, emulatedSupabase, pair, watchErrors } from './fixtures';

test('two computers: Negar learns on hers, her progress reaches Ali’s computer through Supabase', async ({ browser }) => {
  const relay = await emulatedSupabase();
  const aliPc = await browser.newContext();
  const negarPc = await browser.newContext();
  await relay.attach(aliPc);
  await relay.attach(negarPc);
  const ali = await aliPc.newPage();
  const negar = await negarPc.newPage();
  const errors = [...watchErrors(ali), ...watchErrors(negar)];

  await addLearner(ali, 'Ali');
  await pair(ali, relay.code);
  await expect(ali.getByText(/^Up to date/).first()).toBeVisible();

  await addLearner(negar, 'Negar');
  await pair(negar, relay.code);
  await expect(negar.getByText(/^Up to date/).first()).toBeVisible();
  await negar.getByRole('button', { name: 'Tonight' }).click();
  await negar.getByRole('button', { name: 'Start tonight’s session' }).click();
  await doWordCards(negar, 4);
  await negar.getByRole('button', { name: 'Finish early' }).click();
  await expect(negar.getByText('Practice done!')).toBeVisible();
  const xpOf = async () => Number(/(\d+) XP/.exec((await negar.locator('.nav .who').textContent()) ?? '')?.[1]);
  await expect.poll(xpOf).toBeGreaterThan(0);
  const negarXp = await xpOf();
  // Coming back to the tab syncs.
  await negar.getByRole('button', { name: 'Settings' }).click();
  await negar.getByRole('button', { name: /Sync now/ }).click();
  await expect(negar.getByText(/^Up to date/).first()).toBeVisible();

  // Ali's computer pulls the changes: Negar is now a learner there too, with her XP, and the files are in the relay folder.
  await ali.getByRole('button', { name: /Sync now/ }).click();
  await ali.getByRole('button', { name: 'Switch learner' }).click();
  await ali.getByRole('button', { name: 'Negar', exact: true }).click();
  await expect(ali.locator('.nav .who')).toContainText(`Negar · ${negarXp} XP`);
  const listed = (await relay.sb.rpc('samen_list', { p_code: relay.code, p_prefix: 'profiles' })).body as { path: string }[];
  expect(listed.length).toBeGreaterThanOrEqual(2);

  // Both learners are now available for one-laptop co-op on Ali's computer.
  await ali.getByRole('button', { name: 'Play together' }).click();
  await expect(ali.getByRole('button', { name: 'Play with Ali' })).toBeVisible();
  expect(errors).toEqual([]);
  await aliPc.close();
  await negarPc.close();
});

test('one link connects the second computer, once, and it can be disconnected again', async ({ browser }) => {
  const relay = await emulatedSupabase();
  const aliPc = await browser.newContext();
  const otherPc = await browser.newContext();
  const thirdPc = await browser.newContext();
  for (const c of [aliPc, otherPc, thirdPc]) await relay.attach(c);
  const ali = await aliPc.newPage();
  const errors = watchErrors(ali);
  await addLearner(ali, 'Ali');
  await pair(ali, relay.code);
  await expect(ali.getByText(/^Up to date/)).toBeVisible();
  await ali.getByRole('button', { name: 'Make a connect link' }).click();
  const link = await ali.getByRole('textbox', { name: 'Connect link' }).inputValue();

  const other = await otherPc.newPage();
  errors.push(...watchErrors(other));
  await other.goto(link);
  await expect(other.getByRole('heading', { name: 'Connect this computer' })).toBeVisible();
  expect(other.url()).not.toContain('connect=');
  await other.getByRole('button', { name: 'Connect', exact: true }).click();
  // Ali's profile arrived with the connection.
  await expect(other.getByRole('button', { name: 'Ali', exact: true })).toBeVisible();
  await other.getByLabel('New learner').fill('Noor');
  await other.getByRole('button', { name: 'Add' }).click();
  await other.getByRole('button', { name: 'Settings' }).click();
  await other.getByRole('button', { name: 'Sync now' }).click();
  await expect(other.getByText(/^Up to date/)).toBeVisible();

  const third = await thirdPc.newPage();
  await third.goto(link);
  await third.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(third.getByText(/expired or was already used/)).toBeVisible();

  // A game started on one computer is offered on the other.
  await ali.getByRole('button', { name: 'Play together' }).click();
  await ali.getByRole('button', { name: 'Start a game on two laptops' }).click();
  await expect(ali.getByText(/can press/)).toBeVisible();
  await other.getByRole('button', { name: 'Tonight' }).click();
  await other.getByRole('button', { name: 'Join Ali' }).click();
  await expect(ali.getByText(/Noor 0\//)).toBeVisible({ timeout: 15_000 });

  await ali.getByRole('button', { name: 'Stop the game' }).click();
  await ali.getByRole('button', { name: 'Settings' }).click();
  await ali.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await ali.getByRole('button', { name: 'Yes, disconnect it' }).click();
  await expect(ali.getByRole('button', { name: 'Disconnect', exact: true })).toHaveCount(0);
  await other.getByRole('button', { name: 'Stop the game' }).click();
  await other.getByRole('button', { name: 'Settings' }).click();
  await other.getByRole('button', { name: 'Sync now' }).click();
  await expect(other.getByText(/this computer was disconnected/)).toBeVisible();
  expect(errors).toEqual([]);
  for (const c of [aliPc, otherPc, thirdPc]) await c.close();
});

test('the private address opens Samen connected on any laptop and asks who you are', async ({ browser }) => {
  const relay = await emulatedSupabase();
  const aliPc = await browser.newContext();
  const negarPc = await browser.newContext();
  for (const c of [aliPc, negarPc]) await relay.attach(c);
  const ali = await aliPc.newPage();
  await addLearner(ali, 'Ali');
  await pair(ali, relay.code);
  await expect(ali.getByText(/^Up to date/)).toBeVisible();
  // Still offered after this computer moved to its own access.
  await ali.getByRole('button', { name: 'Sync now' }).click();
  const address = await ali.getByRole('textbox', { name: 'Private address' }).inputValue();

  const negar = await negarPc.newPage();
  const errors = watchErrors(negar);
  await negar.goto(address);
  await expect(negar.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  await expect(negar.getByRole('button', { name: 'Ali', exact: true })).toBeVisible();
  expect(negar.url()).not.toContain('#');
  await negar.getByLabel('New learner').fill('Negar');
  await negar.getByRole('button', { name: 'Add' }).click();
  await expect(negar.locator('.nav .who')).toContainText('Negar');
  await negar.getByRole('button', { name: 'Settings' }).click();
  await negar.getByRole('button', { name: 'Sync now' }).click();
  await expect(negar.getByText(/^Up to date/)).toBeVisible();

  // A reload keeps the learner; opening the address again later asks, with both names ready.
  await negar.reload();
  await expect(negar.locator('.nav .who')).toContainText('Negar');
  await negar.close();
  const later = await negarPc.newPage();
  await later.goto(address);
  await expect(later.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  await expect(later.getByRole('button', { name: 'Ali', exact: true })).toBeVisible();
  await later.getByRole('button', { name: 'Negar', exact: true }).click();
  await expect(later.locator('.nav .who')).toContainText('Negar');
  if (process.env.SHOT) await ali.screenshot({ path: process.env.SHOT, fullPage: true });
  expect(errors).toEqual([]);
  for (const c of [aliPc, negarPc]) await c.close();
});

test('a wrong sync code is explained, not silently ignored', async ({ browser }) => {
  const relay = await emulatedSupabase();
  const ctx = await browser.newContext();
  await relay.attach(ctx);
  const page = await ctx.newPage();
  await addLearner(page, 'Ali');
  await pair(page, 'WRONG-CODE');
  await expect(page.getByText(/sync code was rejected/)).toBeVisible();
  await ctx.close();
});
