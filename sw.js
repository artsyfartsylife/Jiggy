// Jiggy service worker. Bump VERSION on every deploy.
const VERSION = 'jiggy-v19';
const IMG_CACHE = 'jiggy-img-1';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/geometry.js', 'js/progress.js', 'js/photos.js', 'js/quotes.js', 'js/praise.js', 'js/sound.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  ...[39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78].map((m) => `sounds/p${m}.mp3`),
];

// Fill the offline copy in the background. Nothing waits on it, so a slow or
// failed download can never hold back an update.
async function precache() {
  const c = await caches.open(VERSION);
  await Promise.allSettled(SHELL.map(async (u) => {
    const res = await fetch(u, { cache: 'no-cache' });
    if (res.ok) await c.put(u, res);
  }));
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // Give the offline copy a few seconds to fill, but never let it hold things up.
      .then(() => Promise.race([precache(), new Promise((r) => setTimeout(r, 8000))]))
      .catch(() => {}),
  );
});

// Keep the photo cache from growing without end.
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let k = 0; k < keys.length - max; k++) await cache.delete(keys[k]);
}

// The app's own files: always the newest copy when online, the saved copy when not.
async function fresh(req, key) {
  const c = await caches.open(VERSION);
  try {
    const res = await fetch(req.url, { cache: 'no-cache' });
    if (res.ok) c.put(key, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('picsum.photos')) {
    e.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') {
        cache.put(req, res.clone()).then(() => trim(cache, 400)).catch(() => {});
      }
      return res;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fresh(req, 'index.html'));
    return;
  }
  e.respondWith(fresh(req, url.pathname.slice(new URL(self.registration.scope).pathname.length) || './'));
});
