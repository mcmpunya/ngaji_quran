/* Jom Ngaji Quran service worker — offline-first caching */
const CACHE = 'jomngaji-v6';
const CORE = [
  '/', '/manifest.json',
  '/data/quran.json', '/data/surah.json', '/data/taf.json',
  '/fonts/amiri-quran.woff2',
  '/icons/logo.svg', '/icons/favicon.ico',
  '/icons/icon-192.png', '/icons/icon-512.png',
  '/icons/icon-maskable-192.png', '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // never cache cross-origin audio etc.
  // NEVER cache API traffic (auth session, bookmarks, prefs) — must always hit
  // the network, else stale lists freeze sync and a cached guest session can
  // pin the app signed-out. Pass through untouched.
  if (url.pathname.startsWith('/api/')) return;

  // network-first for navigable pages so updates arrive, cache fallback offline
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // cache-first for static assets (data, font, icons, built JS chunks)
  e.respondWith(
    caches.match(e.request).then((hit) =>
      hit || fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
    )
  );
});
