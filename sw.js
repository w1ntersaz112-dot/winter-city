/* Офлайн-кэш «Зимнего города». Файлы отдаются из сети, кэш — запасной. */
const PREFIX = 'winter-city-' + self.registration.scope + '-';
const CACHE = PREFIX + 'v6';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/main.js',
  './src/snow.js',
  './src/ice.js',
  './src/walker.js',
  './src/tailoring.js',
  './assets/models/citizen.glb',
  './vendor/three/examples/jsm/loaders/GLTFLoader.js',
  './src/world.js',
  './src/audio.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './vendor/three/build/three.module.js',
  './assets/icons/icon-180.png',
  './assets/icons/icon-maskable-512.png',
  './vendor/three/examples/jsm/utils/BufferGeometryUtils.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const page = await caches.match('./index.html');
          if (page) return page;
        }
        return new Response('Офлайн', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      })
  );
});
