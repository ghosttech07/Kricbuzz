// Offline shell + last scorecard. Live data is never served stale when online.
const TEAM_LOGOS = ["/teams/india.svg","/teams/australia.svg","/teams/mumbai-indians.svg","/teams/chennai-super-kings.svg","/teams/lahore-qalandars.svg","/teams/karachi-kings.svg","/teams/sydney-sixers.svg","/teams/melbourne-stars.svg","/teams/india-u19.svg","/teams/australia-u19.svg","/teams/england.svg","/teams/south-africa.svg","/teams/royal-challengers.svg","/teams/kolkata-knight-riders.svg","/teams/pakistan.svg","/teams/new-zealand.svg","/teams/mumbai.svg","/teams/delhi.svg","/teams/perth-scorchers.svg","/teams/brisbane-heat.svg"];
const SHELL = 'kb-shell-v33', DATA = 'kb-data-v1', FILES = ['/', '/style.css', '/home.css', '/theme.css', '/shell.css', '/night.css', '/stadium.svg', '/app.js', '/shared/game.js', '/icon.svg', ...TEAM_LOGOS, '/manifest.webmanifest'];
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
