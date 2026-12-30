/* Fuel Tracker service worker: keeps the app shell available offline.
   Calls to Google (script.google.com) always go straight to the network. */
const CACHE = 'fuel-tracker-v1.0.0';
const SHELL = ['./', 'index.html', 'styles.css', 'logic.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
// Look only in this app's own cache (your other apps share the same web address).
const hit = (r, o) => caches.open(CACHE).then((c) => c.match(r, o));
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fuel-tracker-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Drop the address query first, so a shared SMS never leaves the phone.
    e.respondWith(fetch(url.origin + url.pathname, { cache: 'no-cache' }).then((res) => { const c = res.clone(); caches.open(CACHE).then((x) => x.put('index.html', c)); return res; })
      .catch(() => hit('index.html')));
    return;
  }
  e.respondWith(hit(req, { ignoreSearch: true }).then((cached) => {
    const net = fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return res; }).catch(() => cached);
    return cached || net;
  }));
});
