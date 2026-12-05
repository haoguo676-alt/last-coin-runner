// Offline + fast reopen.
// - Files under /assets/ have a content hash in their name, so they never change: serve them from the
//   phone's cache straight away (no network wait on a slow connection).
// - The page itself: try the network for up to 2.5 s (to pick up updates), otherwise use the cached copy.
const CACHE = 'zhouyou-runner-v4';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (req, res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.includes('/assets/')) {
    // cache first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => put(req, r))));
    return;
  }
  // network first with a timeout, then cache. If the cached copy had to be used (slow network) and the network
  // answer arrives later with a newer page, tell the open game so it reloads itself at the next safe moment.
  e.respondWith(new Promise(resolve => {
    let done = false, usedCache = false;
    const fallback = () => caches.match(req).then(hit => { if (!done && hit) { done = true; usedCache = true; resolve(hit); } });
    const timer = setTimeout(fallback, 2500);
    fetch(req).then(async r => {
      clearTimeout(timer);
      if (!done) { done = true; put(req, r); resolve(r); return; }
      if (!usedCache || !r.ok) return;
      const old = await caches.match(req);
      const [a, b] = await Promise.all([old ? old.clone().text() : '', r.clone().text()]);
      put(req, r);
      if (a !== b) (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ type: 'updated' }));
    }).catch(() => { clearTimeout(timer); caches.match(req).then(hit => { if (!done) { done = true; resolve(hit || Response.error()); } }); });
  }));
});
