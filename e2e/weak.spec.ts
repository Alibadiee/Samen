import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test('a connection that is there but gives nothing, as in a train, opens the saved app after a moment', async ({ page }) => {
  let stuck = false;
  // Playwright's own interception sits before the service worker, so the weak connection is a real server.
  const server = createServer((req, res) => {
    if (stuck && (req.url === '/' || req.url === '/audio/manifest.json')) return;
    get(`http://localhost:4179${req.url}`, (from) => (res.writeHead(from.statusCode!, from.headers), from.pipe(res)));
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  const home = `http://localhost:${(server.address() as AddressInfo).port}/`;
  try {
    await page.goto(home);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    stuck = true;
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
