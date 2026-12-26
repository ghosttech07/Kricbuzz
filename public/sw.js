// Offline shell + last scorecard. Live data is never served stale when online.
const TEAM_LOGOS = ["/teams/india-women.svg","/teams/australia-women.svg","/teams/england-women.svg","/teams/south-africa-women.svg","/teams/pakistan-women.svg","/teams/new-zealand-women.svg","/teams/india.svg","/teams/australia.svg","/teams/mumbai-indians.svg","/teams/chennai-super-kings.svg","/teams/lahore-qalandars.svg","/teams/karachi-kings.svg","/teams/sydney-sixers.svg","/teams/melbourne-stars.svg","/teams/india-u19.svg","/teams/australia-u19.svg","/teams/england.svg","/teams/south-africa.svg","/teams/royal-challengers.svg","/teams/kolkata-knight-riders.svg","/teams/pakistan.svg","/teams/new-zealand.svg","/teams/mumbai.svg","/teams/delhi.svg","/teams/perth-scorchers.svg","/teams/brisbane-heat.svg","/teams/gujarat-titans.svg","/teams/punjab-kings.svg","/teams/rajasthan-royals.svg","/teams/delhi-capitals.svg","/teams/sunrisers-hyderabad.svg","/teams/lucknow-super-giants.svg","/teams/peshawar-zalmi.svg","/teams/islamabad-united.svg","/teams/multan-sultans.svg","/teams/quetta-gladiators.svg","/teams/hyderabad-kingsmen.svg","/teams/rawalpindiz.svg","/teams/adelaide-strikers.svg","/teams/hobart-hurricanes.svg","/teams/melbourne-renegades.svg","/teams/sydney-thunder.svg","/teams/england-u19.svg","/teams/south-africa-u19.svg","/teams/pakistan-u19.svg","/teams/new-zealand-u19.svg","/teams/bangladesh-u19.svg","/teams/sri-lanka-u19.svg","/teams/west-indies-u19.svg","/teams/afghanistan-u19.svg","/teams/ireland-u19.svg","/teams/zimbabwe-u19.svg","/teams/scotland-u19.svg","/teams/usa-u19.svg","/teams/japan-u19.svg","/teams/tanzania-u19.svg","/teams/karnataka.svg","/teams/tamil-nadu.svg","/teams/bengal.svg","/teams/punjab.svg","/teams/baroda.svg","/teams/saurashtra.svg"];
const SHELL = 'kb-shell-v88', DATA = 'kb-data-v2', FILES = ['/', '/fonts.css', '/fonts/jakarta-latin.woff2', '/style.css', '/home.css', '/theme.css', '/shell.css', '/match.css', '/pages.css', '/night.css', '/look.css', '/stadium.svg', '/welcome.jpg', '/app.js', '/pages/account.js', '/pages/cricket.js', '/pages/match.js', '/pages/shared.js', '/shared/game.js', '/graphs.js', '/real.js', '/pictures.js', '/flags.js', '/lang.js', '/favicon.png', '/icon-192.png', '/logo.webp', '/logo-word.webp', ...TEAM_LOGOS, '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
/* The network first. The saved copy steps in when there is no connection, the server is broken, or nothing comes for 4 seconds. Error pages are never saved. */
let slowUntil = 0;
async function answer(e, where) {
  const saved = await caches.match(e.request);
  const net = fetch(e.request).then((r) => { slowUntil = 0; if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(where).then((d) => d.put(e.request, c)).catch(() => {})); } return r; });
  if (!saved) return net;
  const late = new Promise((done) => { setTimeout(() => { done(null); }, Date.now() < slowUntil ? 300 : 4000); }), r = await Promise.race([net.catch(() => null), late]);
  if (r && r.status < 500) return r;
  if (!r) slowUntil = Date.now() + 20000;
  return saved;
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), p = u.pathname;
  /* Pictures and fonts named at the CDN: the copy saved here, then the CDN, then our own server. */
  const far = u.origin === 'https://cdn.jsdelivr.net' && e.request.method === 'GET' && /^\/gh\/[^/]+\/[^/]+\/public(\/.+)$/.exec(p)?.[1];
  if (far) { e.respondWith(caches.match(far).then((saved) => saved ?? fetch(e.request.url, { mode: 'cors', credentials: 'omit' }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r; }).catch(() => fetch(far)))); return; }
  if (e.request.method !== 'GET' || u.origin !== location.origin || p.endsWith('.mp4')) return; // films come in pieces, which cannot be kept
  if (/^\/api\/matches\/[^/]+(\/balls)?$/.test(p)) { e.respondWith(fetch(e.request).catch(async (x) => { const saved = await caches.match(e.request); if (saved) return saved; throw x; })); return; } // the page saves the score itself, ball by ball
  if (/^\/api\/(real-match|matches(\/[^/]+\/(leaderboard|results))?)$/.test(p)) { e.respondWith(answer(e, DATA)); return; }
  if (p.startsWith('/api') || /^\/admin/.test(p)) return; // private pages and the admin page are never kept on the device
  e.respondWith(answer(e, SHELL).catch(async (x) => { const home = e.request.mode === 'navigate' && await caches.match('/'); if (home) return home; throw x; }));
});
// Every push shows an alert: an iPhone ends the subscription of an app that stays silent about one. With the app on screen it makes no sound.
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let a = null; try { a = e.data?.json(); } catch { /* an empty push from an older subscription */ }
  a ??= (await fetch('/api/push/latest').then((r) => r.json()).catch(() => null))?.alert;
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), quiet = !a?.test && (!!a?.quiet || pages.some((w) => w.visibilityState === 'visible'));
  await self.registration.showNotification(a?.title ?? 'Krikbuzz', { body: a?.body ?? 'Something happened in the match', tag: a?.tag ?? 'kb', icon: '/icon-192.png', silent: quiet, ...(quiet ? {} : { vibrate: [120, 60, 120] }), ...(a?.test ? { renotify: true } : {}) });
  if (a?.test) for (const w of pages) w.postMessage({ type: 'test-alert' });
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([w]) => (w ? w.focus() : self.clients.openWindow('/#/match/summary')))); });
