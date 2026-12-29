// Lightweight offline-first Service Worker for Busu (relative-path safe for GitHub Pages /Busu/)
const CACHE_NAME = 'busu-shell-v1';
const PRECACHE_URLS = ['./', './index.html', './data/plano-piloto.json', './data/plano-piloto-meta.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== 'busu-transit-v1').map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never cache live GPS requests or external geocoding APIs
  if (url.origin !== self.location.origin || url.pathname.includes('/api/semob')) {
    return;
  }

  // Stale-while-revalidate for same-origin app shell & Plano Piloto bundle
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
