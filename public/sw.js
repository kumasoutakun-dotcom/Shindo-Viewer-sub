const CACHE_NAME = 'shindo-viewer-static-v1';
const APP_SCOPE = new URL('./', self.registration.scope);
const APP_ROOT = APP_SCOPE.href;
const STATIC_RESOURCES = [
  new URL('manifest.webmanifest', APP_SCOPE).href,
  new URL('icon-192.png', APP_SCOPE).href,
  new URL('icon-512.png', APP_SCOPE).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const response = await fetch(APP_ROOT, { cache: 'reload' });
    if (!response.ok) throw new Error('App shell could not be fetched.');

    await cache.put(APP_ROOT, response.clone());
    const html = await response.text();
    const assets = new Set(STATIC_RESOURCES);

    for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
      try {
        const asset = new URL(match[1], APP_SCOPE);
        if (
          asset.origin === self.location.origin &&
          asset.pathname.startsWith(APP_SCOPE.pathname) &&
          /\.(?:js|css|png|svg|webmanifest)$/i.test(asset.pathname)
        ) {
          assets.add(asset.href);
        }
      } catch {
        // Ignore malformed or unsupported references in the app shell.
      }
    }

    await Promise.all([...assets].map(async (assetUrl) => {
      try {
        const assetResponse = await fetch(assetUrl, { cache: 'reload' });
        if (assetResponse.ok) {
          await cache.put(assetUrl, assetResponse);
        }
      } catch {
        // The app shell remains usable even if an optional asset is unavailable.
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('shindo-viewer-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(APP_SCOPE.pathname)
  ) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(APP_ROOT, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(APP_ROOT)) ?? Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const network = fetch(request)
      .then(async (response) => {
        if (response.ok) await cache.put(request, response.clone());
        return response;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(network.then(() => undefined));
      return cached;
    }

    return (await network) ?? Response.error();
  })());
});
