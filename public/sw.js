// Lightweight offline-first Service Worker for Busu (relative-path safe for GitHub Pages /Busu/)
const CACHE_NAME = 'busu-shell-v5';
const TRANSIT_CACHE_NAME = 'busu-transit-v3';
const PRECACHE_URLS = ['./', './index.html'];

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
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== TRANSIT_CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never cache live GPS requests or external geocoding/tile APIs
  if (url.origin !== self.location.origin || url.pathname.includes('/api/semob')) {
    return;
  }

  // Network-first for HTML navigations so deployments never serve stale hashed JS/CSS pointers
  const isHtmlNav =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtmlNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.match(req).then((c) => c || cache.match('./index.html'))),
        ),
    );
    return;
  }

  // Network-first for transit JSON bundles so daily SEMOB-DF updates appear immediately
  const isTransitData = url.pathname.includes('/data/') && url.pathname.endsWith('.json');
  if (isTransitData) {
    const canonicalUrl = `${url.origin}${url.pathname}`;
    event.respondWith(
      fetch(req.url, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches
              .open(TRANSIT_CACHE_NAME)
              .then((cache) => cache.put(canonicalUrl, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches
            .open(TRANSIT_CACHE_NAME)
            .then((cache) => cache.match(canonicalUrl, { ignoreSearch: true })),
        ),
    );
    return;
  }

  // Stale-while-revalidate strictly inside CACHE_NAME for immutable hashed assets
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              cache.put(req, copy).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);

        return cached || networkFetch;
      }),
    ),
  );
});
