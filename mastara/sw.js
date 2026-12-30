const CACHE_VERSION = 'mastara-warsha-v7';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './sop-schema.js',
  './mahmoud-vault.js',
  './niche-classifier.js',
  './export.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/icon-maskable.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Navigation requests (including Share Target query params like ./?shared_url=...)
  // Always resolve cleanly to cached ./index.html so offline launch and Share Target never break.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const clone = networkRes.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', clone));
          }
          return networkRes;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Auto-Radar live feed JSON: Network-First so fresh GitHub Actions harvests always
  // arrive immediately on Mahmoud's phone, with automatic cache fallback when offline.
  if (
    url.origin === self.location.origin &&
    url.pathname.endsWith('/data/auto_feed.json')
  ) {
    event.respondWith(
      fetch(request.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const clone = networkRes.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put('./data/auto_feed.json', clone));
          }
          return networkRes;
        })
        .catch(() =>
          caches
            .match('./data/auto_feed.json')
            .then((cached) => cached || caches.match(request, { ignoreSearch: true }))
            .then(
              (cached) =>
                cached ||
                new Response(
                  JSON.stringify({ schemaVersion: 1, totalItems: 0, items: [] }),
                  {
                    status: 503,
                    headers: { 'Content-Type': 'application/json; charset=utf-8' }
                  }
                )
            )
        )
    );
    return;
  }

  // Same-origin static assets: Cache-first with network fallback & dynamic cache fill
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const clone = networkRes.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          }
          return networkRes;
        });
      })
    );
    return;
  }

  // Google Fonts: Cache-first with silent offline fallback
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((networkRes) => {
            if (networkRes && networkRes.ok) {
              const clone = networkRes.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
            }
            return networkRes;
          })
          .catch(() => new Response('', { status: 204 }));
      })
    );
    return;
  }

  // All other external origins (Live RSS APIs, custom Cloudflare Workers):
  // Pass directly through to the network without Service Worker interception.
});
