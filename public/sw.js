// Offline shell + last scorecard. Live data is never served stale when online.
const SHELL = 'kb-shell-v5', DATA = 'kb-data-v1', FILES = ['/', '/style.css', '/home.css', '/app.js', '/shared/game.js', '/icon.svg', '/teams/coastal-kings.svg', '/teams/hill-strikers.svg', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isApi = /^\/api\/matches(\/[^/]+)?(\/(balls|leaderboard))?$/.test(u.pathname);
  if (isApi) { e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(DATA).then((d) => d.put(e.request, c)); return r; }).catch(() => caches.match(e.request))); return; }
  if (u.pathname.startsWith('/api')) return;
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(SHELL).then((d) => d.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('/'))));
});
