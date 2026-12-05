// Jiggy service worker. Bump VERSION on every deploy.
const VERSION = 'jiggy-v5';
const IMG_CACHE = 'jiggy-img-1';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/geometry.js', 'js/progress.js', 'js/photos.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      // Fetch each file with the version in the query so a stale copy on the CDN
      // can't sneak into the new cache, then store it under its plain address.
      .then((c) => Promise.all(SHELL.map(async (u) => {
        const res = await fetch(u + (u.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' });
        if (!res.ok) throw new Error('precache ' + u + ' ' + res.status);
        await c.put(u, res);
      })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Keep the photo cache from growing without end.
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let k = 0; k < keys.length - max; k++) await cache.delete(keys[k]);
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
    // Fresh page when online, cached page when offline.
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
