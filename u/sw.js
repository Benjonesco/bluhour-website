// Keeps a copy of the unit page (bluhourdmx.com/u/) on the phone. While a phone is on a unit's own Wi-Fi it has
// no internet, and a reload of the page in the middle of setup would otherwise show the browser's error page.
// The network always wins: the copy is used only when the network does not answer.
const CACHE = 'bluhour-unit-1';
const FILES = ['./', '/css/site.css', '/assets/logo.svg', '/assets/icon.svg'];
const mine = (url) => url.origin === self.location.origin && (FILES.includes(url.pathname) || url.pathname === new URL('./', self.location).pathname || url.pathname.endsWith('/u/index.html'));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('bluhour-unit-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !mine(url)) return;
  const key = url.origin + url.pathname;                   // one copy whatever the serial or ?v= number
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      return r;
    }).catch(() => caches.open(CACHE).then((c) => c.match(key)).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || Response.error()))
  );
});
