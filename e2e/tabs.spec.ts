import { expect, test } from '@playwright/test';
import { addLearner, watchErrors } from './fixtures';

test('two tabs on one computer: the second waits, can take over, and the first steps aside', async ({ context }) => {
  const first = await context.newPage();
  const errors = watchErrors(first);
  await addLearner(first, 'Ali');
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByRole('heading', { name: 'Samen is open in another tab' })).toBeVisible();
  await second.getByRole('button', { name: 'Use Samen here instead' }).click();
  await expect(first.getByRole('heading', { name: 'Samen moved to another tab' })).toBeVisible();
  // The data carries over; a newly opened tab asks who is there.
  await second.getByRole('button', { name: 'Ali', exact: true }).click();
  await expect(second.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  // Closing the second tab lets the first take it back after a reload.
  await second.close();
  await first.getByRole('button', { name: 'Reload here' }).click();
  await expect(first.getByRole('heading', { name: 'Hoi Ali!' })).toBeVisible();
  expect(errors).toEqual([]);
});
