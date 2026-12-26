// Samen offline cache. Same-origin GETs only; the relay and AI/speech APIs always go to the network.
const CACHE = 'samen-v3';
// Recordings are named after their text and voice, so they never change and survive app updates.
const AUDIO = 'samen-audio-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])).then(() => self.skipWaiting()));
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
    // Pages: network first so updates arrive, cached copy when offline.
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }
  if (url.pathname === '/audio/manifest.json') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) void caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error())),
    );
    return;
  }
  const isAudio = url.pathname.startsWith('/audio/');
  // Hashed build files and recordings never change: cache first.
  e.respondWith(
    caches.match(req).then(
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
