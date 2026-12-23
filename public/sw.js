// Offline shell + last scorecard. Live data is never served stale when online.
const TEAM_LOGOS = ["/teams/india-women.svg","/teams/australia-women.svg","/teams/england-women.svg","/teams/south-africa-women.svg","/teams/pakistan-women.svg","/teams/new-zealand-women.svg","/teams/india.svg","/teams/australia.svg","/teams/mumbai-indians.svg","/teams/chennai-super-kings.svg","/teams/lahore-qalandars.svg","/teams/karachi-kings.svg","/teams/sydney-sixers.svg","/teams/melbourne-stars.svg","/teams/india-u19.svg","/teams/australia-u19.svg","/teams/england.svg","/teams/south-africa.svg","/teams/royal-challengers.svg","/teams/kolkata-knight-riders.svg","/teams/pakistan.svg","/teams/new-zealand.svg","/teams/mumbai.svg","/teams/delhi.svg","/teams/perth-scorchers.svg","/teams/brisbane-heat.svg","/teams/gujarat-titans.svg","/teams/punjab-kings.svg","/teams/rajasthan-royals.svg","/teams/delhi-capitals.svg","/teams/sunrisers-hyderabad.svg","/teams/lucknow-super-giants.svg","/teams/peshawar-zalmi.svg","/teams/islamabad-united.svg","/teams/multan-sultans.svg","/teams/quetta-gladiators.svg","/teams/hyderabad-kingsmen.svg","/teams/rawalpindiz.svg","/teams/adelaide-strikers.svg","/teams/hobart-hurricanes.svg","/teams/melbourne-renegades.svg","/teams/sydney-thunder.svg","/teams/england-u19.svg","/teams/south-africa-u19.svg","/teams/pakistan-u19.svg","/teams/new-zealand-u19.svg","/teams/bangladesh-u19.svg","/teams/sri-lanka-u19.svg","/teams/west-indies-u19.svg","/teams/afghanistan-u19.svg","/teams/ireland-u19.svg","/teams/zimbabwe-u19.svg","/teams/scotland-u19.svg","/teams/usa-u19.svg","/teams/japan-u19.svg","/teams/tanzania-u19.svg","/teams/karnataka.svg","/teams/tamil-nadu.svg","/teams/bengal.svg","/teams/punjab.svg","/teams/baroda.svg","/teams/saurashtra.svg"];
const SHELL = 'kb-shell-v68', DATA = 'kb-data-v1', FILES = ['/', '/style.css', '/home.css', '/theme.css', '/shell.css', '/night.css', '/match.css', '/pages.css', '/stadium.svg', '/welcome.jpg', '/app.js', '/shared/game.js', '/graphs.js', '/pictures.js', '/icon.svg', ...TEAM_LOGOS, '/manifest.webmanifest'];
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
// Alerts while the app is closed. The push carries no data, so ask the server what happened. Silent, and skipped while the app is on screen.
self.addEventListener('push', (e) => e.waitUntil((async () => {
  if ((await self.clients.matchAll({ type: 'window' })).some((w) => w.visibilityState === 'visible')) return;
  const a = (await fetch('/api/push/latest').then((r) => r.json()).catch(() => null))?.alert;
  await self.registration.showNotification(a?.title ?? 'Krikbuzz', { body: a?.body ?? 'Something happened in the match', tag: a?.tag ?? 'kb', icon: '/icon.svg', silent: true });
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([w]) => (w ? w.focus() : self.clients.openWindow('/#/match/summary')))); });
