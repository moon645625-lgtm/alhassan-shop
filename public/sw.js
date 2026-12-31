const CACHE_NAME = 'alhassan-pwa-v3';
const APP_SHELL_URL = '/';

// Install the new worker immediately. The app asks before refreshing an
// already-open screen, so unsaved form entries are not silently discarded.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(APP_SHELL_URL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('alhassan-pwa-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Never cache Supabase, authenticated requests, or non-navigation data.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode !== 'navigate') return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-store' });
      if (response && response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(APP_SHELL_URL, response.clone());
      }
      return response;
    } catch (error) {
      return (await caches.match(request)) || (await caches.match(APP_SHELL_URL));
    }
  })());
});
