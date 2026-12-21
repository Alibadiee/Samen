import { expect, test } from '@playwright/test';
import { addLearner, doWordCards, emulatedSupabase, pair, watchErrors } from './fixtures';

test('two computers: Sara learns on hers, her progress reaches Ali’s computer through Supabase', async ({ browser }) => {
  const relay = await emulatedSupabase();
  const aliPc = await browser.newContext();
  const saraPc = await browser.newContext();
  await relay.attach(aliPc);
  await relay.attach(saraPc);
  const ali = await aliPc.newPage();
  const sara = await saraPc.newPage();
  const errors = [...watchErrors(ali), ...watchErrors(sara)];

  await addLearner(ali, 'Ali');
  await pair(ali, relay.code);
  await expect(ali.getByText(/Paired|Synced|in step/i).first()).toBeVisible();

  await addLearner(sara, 'Sara');
  await pair(sara, relay.code);
  await expect(sara.getByText(/Paired|Synced|in step/i).first()).toBeVisible();
  await sara.getByRole('button', { name: 'Today' }).click();
  await sara.getByRole('button', { name: 'Start tonight’s session' }).click();
  await doWordCards(sara, 4);
  await sara.getByRole('button', { name: 'Finish early' }).click();
  await expect(sara.getByText('Practice done!')).toBeVisible();
  const xpOf = async () => Number(/(\d+) XP/.exec((await sara.locator('.nav .who').textContent()) ?? '')?.[1]);
  await expect.poll(xpOf).toBeGreaterThan(0);
  const saraXp = await xpOf();
  // Coming back to the tab syncs.
  await sara.getByRole('button', { name: 'Settings' }).click();
  await sara.getByRole('button', { name: /Sync now/ }).click();
  await expect(sara.getByText(/Synced|in step/i).first()).toBeVisible();

  // Ali's computer pulls the changes: Sara is now a learner there too, with her XP, and the files are in the relay folder.
  await ali.getByRole('button', { name: /Sync now/ }).click();
  await ali.getByRole('button', { name: 'Switch learner' }).click();
  await ali.getByRole('button', { name: 'Sara', exact: true }).click();
  await expect(ali.locator('.nav .who')).toContainText(`Sara · ${saraXp} XP`);
  const listed = (await relay.sb.rpc('samen_list', { p_code: relay.code, p_prefix: 'profiles' })).body as { path: string }[];
  expect(listed.length).toBeGreaterThanOrEqual(2);

  // Both learners are now available for one-laptop co-op on Ali's computer.
  await ali.getByRole('button', { name: 'Play together' }).click();
  await expect(ali.getByRole('button', { name: 'Play with Ali' })).toBeVisible();
  expect(errors).toEqual([]);
  await aliPc.close();
  await saraPc.close();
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
