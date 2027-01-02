// Samen offline cache. Same-origin GETs only; the relay and AI/speech APIs always go to the network.
const CACHE = 'samen-v3';
// Recordings are named after their text and voice, so they never change and survive app updates.
const AUDIO = 'samen-audio-v1';

/** How long a page or the list of recordings may take on a weak connection before the saved copy is used. */
const PATIENCE = 3000;

/** The saved copy when the network fails or dawdles; `keep` still stores a late answer. */
async function freshOrSaved(e, key, keep) {
  const net = fetch(e.request).then((res) => {
    if (res.ok) e.waitUntil(keep(res.clone()).catch(() => {}));
    return res;
  });
  const saved = await caches.match(key, { ignoreVary: true });
  if (!saved) return net;
  const late = new Promise((done) => setTimeout(() => done(saved), PATIENCE));
  e.waitUntil(net.then(() => {}, () => {}));
  return Promise.race([net.then((res) => (res.status >= 500 ? saved : res), () => saved), late]);
}

/** Save a version of the app only once all its files are here, so the saved copy always opens; then drop the files of older ones. */
async function keepApp(res) {
  const html = await res.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // Something else answered, such as the sign-in page of a train's wifi.
  if (!files.length) return;
  const c = await caches.open(CACHE);
  await Promise.all(files.map(async (f) => (await c.match(f)) || c.add(f)));
  await c.put('/', res);
  for (const old of await c.keys()) {
    const { pathname } = new URL(old.url);
    if (/^\/assets\/.+\.(js|css)$/.test(pathname) && !files.includes(pathname)) await c.delete(old);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(['/manifest.webmanifest', '/icon-192.png']))
      .then(() => fetch('/', { cache: 'no-cache' }))
      .then(keepApp)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Other pages, such as the privacy page, must not replace the saved copy of the app.
    if (url.pathname !== '/') return;
    // Pages: network first so updates arrive, the saved copy when offline or too slow.
    e.respondWith(freshOrSaved(e, '/', keepApp));
    return;
  }
  if (url.pathname === '/audio/manifest.json') {
    e.respondWith(freshOrSaved(e, req, (res) => caches.open(CACHE).then((c) => c.put(req, res))));
    return;
  }
  const isAudio = url.pathname.startsWith('/audio/');
  // Hashed build files and recordings never change: cache first. A server may say that answers vary by
  // origin; the files saved ahead were asked for without one, and are the same.
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          // A missing recording can come back as the app's own page; never keep that.
          if (res.ok && (!isAudio || (res.headers.get('content-type') || '').startsWith('audio/'))) {
            const copy = res.clone();
            void caches.open(isAudio ? AUDIO : CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
