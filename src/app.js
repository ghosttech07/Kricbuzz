import http from 'node:http';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { Store, USERNAME } from './store.js';
import { createPool } from './pool.js';
import { createCache, cacheRedis } from './cache.js';
import { createErrors } from './errors.js';
import { newKey, base32, checkCode, spareCodes, uriOf, qrPath } from './totp.js';
import { Hub } from './hub.js';
import { Simulator } from './simulator.js';
import { createAi } from './ai.js';
import { createLines } from './lines.js';
import { makeLlm, dailyShares } from './llm.js';
import { createCommentator } from './commentator.js';
import { createRecaps, recapFacts, LANGS } from './recap.js';
import { makeVoice, makeWriter } from './voice.js';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { makePrivacy } from './privacy.js';
import { sendersFromEnv, googleVerifier } from './senders.js';
import { hashPassword, verifyPassword, isWeak, signToken, verifyToken, authMiddleware } from './auth.js';
import { venueRecords } from './venue.js';
import { createPush, allowedEndpoint, goodKeys, goodList } from './push.js';
import { buildNews } from './news.js';
import { allRankings, withOwn, topOf, rankKey, FORMATS } from './ranks.js';
import { trending, tourScore, seriesAround, standings, leaders, playerProfile, teamProfile, records } from './stats.js';
import { addMatch, cutMatch, swapMatch, refreshSeasons, syncSeasons } from './seasons.js';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createContent, SECTIONS, SPEEDS } from './content.js';
import { buildStory, createStories } from './story.js';
import { seasonsOf } from './pasttables.js';
import { realMatch } from './realmatch.js';
import { testAt, testEdition, testsNow } from './testcricket.js';
import { LOOK, shades, onContent, squadOf, BUCKETS, mulberry32, nextOver, scoreboard, statsOf, battingTeam, bowlingTeam, fixtureOf, seriesBySlug, seriesFor, VENUES, battingFirst, setTossLoader, tossText, SERIES, seriesOf, STANDS, standSeats, TEAMS, COUNTRIES, bucketOf, seasonFixtures, seriesOn } from './game.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

/** What a request sends is used as text only when it is text: anything else counts as empty. */
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
/** One home or phone line gets a whole block of IPv6 addresses, so the limits count the block, not each address in it. */
const addressKey = (ip) => {
  const a = String(ip ?? '').replace(/^::ffff:(?=\d+\.)/i, ''); if (!a.includes(':')) return a;
  const [l, r] = a.split('::'), head = l ? l.split(':') : [], tail = r ? r.split(':') : [];
  return `${[...head, ...(r === undefined ? [] : Array(Math.max(0, 8 - head.length - tail.length)).fill('0')), ...tail].slice(0, 4).map((x) => x.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
};
/** Express 4 does not notice when a waiting handler fails. This passes the failure on, so one request fails and not the server. */
const later = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export async function createApp(o = {}) {
  const twoFactorOpen = o.twoFactor ?? process.env.TWO_FACTOR === 'on'; // on hold: shown as "Coming soon", and nobody can set it up until TWO_FACTOR=on
  const oversLimit = o.oversPerInnings ?? Number(process.env.OVERS_PER_INNINGS || 5);
  const store = new Store(o.dbPath ?? ':memory:', { oversLimit });
  store.ensureMatch('demo', 'Krikbuzz Live demo match');
  const pool = o.dbPath && o.dbPath !== ':memory:' ? createPool(o.dbPath) : null;
  const production = o.production ?? process.env.NODE_ENV === 'production';
  if (production && !o.secret && !process.env.TOKEN_SECRET) throw new Error('Set TOKEN_SECRET (a long random string) before running in production');
  const secret = o.secret ?? process.env.TOKEN_SECRET ?? (store.getMeta('secret') ?? (store.setMeta('secret', randomBytes(32).toString('hex')), store.getMeta('secret')));
  const adminPass = o.adminPassword ?? process.env.ADMIN_PASSWORD;
  // A public deploy must not accept the published default: anyone could read it in the README and sign in as admin.
  if (production && (!adminPass || adminPass.length < 12 || adminPass === 'Admin@12345')) throw new Error('Set ADMIN_PASSWORD to a unique value of at least 12 characters before running in production');
  if (production && !o.dataKey && !process.env.DATA_KEY) throw new Error('Set DATA_KEY (a long random string) before running in production: it protects customers\' email and phone numbers');
  const privacy = makePrivacy(o.dataKey ?? process.env.DATA_KEY ?? secret);
  store.usePrivacy(privacy);
  const errors = createErrors({ store }), cache = createCache({ redis: o.cacheRedis ?? await cacheRedis(process.env.REDIS_URL || process.env.BACKUP_REDIS_URL) });
  const envSenders = sendersFromEnv(), mailer = o.mailer ?? envSenders.email, smsSender = o.sms ?? envSenders.sms;
  const googleClientId = o.googleClientId ?? process.env.GOOGLE_CLIENT_ID ?? null;
  const verifyGoogle = o.googleVerify ?? (googleClientId ? googleVerifier(googleClientId) : null);
  const adminEmail = (o.adminEmail ?? process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live').toLowerCase();
  const admin = store.userByEmail(adminEmail);
  if (!admin) store.createUser({ email: adminEmail, name: 'Admin', passHash: await hashPassword(adminPass ?? 'Admin@12345'), role: 'admin' });
  // a configured password wins over the stored one, so changing it in the environment really changes it. Never touches a fan account
  else if (adminPass && admin.role === 'admin' && !(await verifyPassword(adminPass, admin.pass_hash))) { store.setPassword(admin.id, await hashPassword(adminPass)); store.totpOff(admin.id); } // a new password in the settings is also the way back in when the admin's phone is lost

  const llm = o.llm === undefined ? makeLlm() : o.llm, may = dailyShares({ ask: 150, chat: 300, report: 200, ...o.aiShares }), ai = createAi({ store, llm, may });
  const plainWriter = o.llm === undefined ? makeWriter(process.env, llm) : llm, writer = plainWriter && (async (q) => { if (!may('report')) throw new Error('the reports have used their share for today'); return plainWriter(q); });
  const server = http.createServer();
  server.requestTimeout = server.headersTimeout = 30_000; // a request sent a letter at a time is cut off
  server.keepAliveTimeout = 120_000; // longer than the host's proxy keeps a connection, or it would now and then use one we just closed
  // Only believe X-Forwarded-For when a proxy we control sits in front: one hop on a host like Render, none on a bare server.
  // Trusting it blindly lets a client invent an address per request and walk around every per-address limit.
  const hopsSet = o.trustProxy ?? (process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : production ? 1 : 0), hops = Number.isInteger(hopsSet) && hopsSet > 0 ? hopsSet : 0;
  const addressOf = (req) => { const via = [...(hops ? String(req.headers?.['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean) : []), req.socket?.remoteAddress ?? '']; return addressKey(via[Math.max(0, via.length - 1 - hops)]); };
  const hub = new Hub({ store, addressOf, redisUrl: o.redisUrl ?? process.env.REDIS_URL ?? null });
  hub.attach(server);

  const lines = createLines({ load: () => store.getMeta('ai_lines'), save: (v) => store.setMeta('ai_lines', v) });
  const push = createPush({ store, fetchImpl: o.pushFetch });
  const inMatch = (no) => fixtureOf(no).teams.flatMap((t) => [t.slug, ...t.players]);
  const alert = (a) => push.notify(a).catch((e) => console.error('could not send alerts:', e.message));
  const watching = () => hub.watching('demo'); let retold = 0;
  const afterBall = ({ ball, scored, ended }) => {
    const id = ball.matchId;
    hub.publish(id, ball);
    if (ball.wicket && id === 'demo') alert({ kind: 'wicket', title: `Wicket! ${ball.score.runs}/${ball.score.wickets}`, body: `${ball.dismissed} is out`, tag: `w${ball.seq}`, about: inMatch(Math.ceil(ball.innings / 2)) });
    if (scored) hub.publish(id, { type: 'leaderboard', matchId: id, over: scored, entries: store.leaderboard(id, 10) });
    if (id === 'demo') setImmediate(() => commentator.step().catch((e) => console.error('commentary failed:', e.message))); // after the ball has gone out
    const last = ball.innings - 1, sum = (n, opts) => ai.summarize(id, n, opts).then((s) => hub.publish(id, { type: 'summary', matchId: id, ...s })).catch((e) => console.error('summary failed:', e.message));
    if (ended && ball.innings % 2 === 0 && id === 'demo') setImmediate(() => { try { if (tidy()) forget(); } catch (e) { console.error('could not trim the history:', e.message); } });
    if (ended) sum(ball.innings, { fresh: watching() > 0, ahead: ball.innings % 2 ? sim.ahead() : [] });
    else if (id === 'demo' && watching() && last > 0 && retold !== last && store.getSummary(id, last)?.source === 'template') { retold = last; sum(last); } // the innings that ended before anyone was here
  };
  const content = createContent(store), clock = () => (o.calendar ? o.calendar() : Date.now());
  setTossLoader((n) => store.getToss('demo', n));
  // which series are on comes from the calendar. Checked every minute, on every instance, so a new season reaches them all.
  const tidy = () => store.prune('demo', { max: o.keepBalls ?? 60_000, seriesOf: (no) => seriesOf(no).slug });
  const seasons = () => (o.calendar ? syncSeasons(store, o.calendar()) : null);
  let season = seasons(); const seasonTimer = setInterval(() => { try { content.load(); season = seasons(); } catch (e) { console.error('season check failed:', e.message); } }, 60000); seasonTimer.unref();
  let seenSeasons = null; const refresh = () => { content.load(); const raw = refreshSeasons(store, seenSeasons); if (raw !== seenSeasons) { seenSeasons = raw; season = JSON.parse(raw); } };
  const withText = (t) => (t ? { ...t, text: tossText(t) } : null);
  const pace = () => { const { paused, speed } = content.run(); return { paused, factor: SPEEDS[speed] ?? 1 }; };
  const sim = new Simulator({ pace, beforeBall: refresh, onToss: (n, t) => { hub.publish('demo', { type: 'toss', matchId: 'demo', matchNo: n, ...withText(t) }); alert({ kind: 'start', title: 'A new match is starting', body: tossText(t), tag: `m${n}`, about: inMatch(n) }); }, store, rng: mulberry32(o.seed ?? Date.now()), tickMs: o.tickMs ?? Number(process.env.TICK_MS || 2500), oversLimit, owner: randomUUID(), onBall: afterBall });
  const commentator = createCommentator({ store, sim, lines, write: (balls) => ai.writeLines(balls), watchers: watching, send: (m) => hub.publish('demo', m) });
  tidy();
  sim.ensureToss(Math.ceil(store.getState('demo').innings / 2)); // a match that is about to start has had its toss

  const auth = authMiddleware(store, secret);
  const err = (res, status, code, message) => res.status(status).json({ error: { code, message } });
  const app = express();
  app.set('trust proxy', hops || false); app.disable('x-powered-by'); app.set('query parser', 'simple'); // no nested values from an address
  // Browser protections on every response, including errors and static files.
  const G = 'https://accounts.google.com/gsi/'; // Google's sign-in script, frame and styles: allowed only when a client ID is configured
  /* A free CDN (jsDelivr) serves this very version's pictures and fonts from near the visitor, straight from the public repository. Scripts and styles stay here: code from elsewhere could read what a fan types. */
  const cdn = o.cdn !== undefined ? o.cdn : process.env.RENDER_GIT_COMMIT && process.env.CDN !== 'off' ? `https://cdn.jsdelivr.net/gh/${process.env.RENDER_GIT_REPO_SLUG || 'ghosttech07/Kricbuzz'}@${process.env.RENDER_GIT_COMMIT}/public` : null, from = cdn ? ` ${cdn}/` : '';
  const cspFor = (live) => ["default-src 'self'", `script-src 'self'${googleClientId ? ` ${G}client` : ''}`, `style-src 'self' 'unsafe-inline'${googleClientId ? ` ${G}style` : ''}`, `font-src 'self'${from}`, `img-src 'self' data:${from}`,
    `connect-src 'self'${live}${from}${googleClientId ? ` ${G}` : ''}`, ...(googleClientId ? [`frame-src ${G}`] : []), "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
  app.use((req, res, next) => {
    const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host ?? '') ? req.headers.host : null; // live connections go to this site only. Named in full for browsers whose 'self' leaves them out
    res.set({ 'content-security-policy': cspFor(host ? ` ws://${host} wss://${host}` : ''), 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'geolocation=(), camera=(), payment=(), usb=()', 'cross-origin-opener-policy': 'same-origin' });
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.set('strict-transport-security', 'max-age=15552000; includeSubDomains');
    next();
  });
  server.on('request', app);
  // On a public server one address gets a generous share a minute, and a smaller share for changing things. The host's own check is never refused.
  const limits = { all: o.apiLimit ?? (production ? 6000 : 0), write: o.writeLimit ?? (production ? 600 : 0), page: o.pageLimit ?? (production ? 12_000 : 0) }; let asked = new Map(), askedFrom = Date.now();
  app.use((req, res, next) => {
    const api = /^\/api(\/|$)/i.test(req.path); req.from = addressKey(req.ip); if (/^\/api\/health(\/|$)/i.test(req.path)) return next();
    const now = Date.now(); if (now - askedFrom >= 60000) { asked = new Map(); askedFrom = now; }
    const left = Math.ceil((askedFrom + 60000 - now) / 1000), over = (kind) => { const most = limits[kind]; if (!most) return false; const k = `${kind}|${req.from}`, n = (asked.get(k) ?? 0) + 1; asked.set(k, n); if (api) res.set({ 'ratelimit-limit': String(most), 'ratelimit-remaining': String(Math.max(0, most - n)), 'ratelimit-reset': String(left) }); return n > most; };
    const no = api ? over('all') || (!/^(GET|HEAD|OPTIONS)$/.test(req.method) && over('write')) : over('page');
    return no ? res.set('retry-after', String(left)) && err(res, 429, 'rate_limited', 'Too many requests. Try again in a minute') : next();
  });
  app.use('/api', (req, res, next) => {
    if (!/^\/admin(\/|$)/i.test(req.path)) res.set({ 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' }); // the admin API is for its own page only
    if (/^\/(auth|me|admin)(\/|$)/i.test(req.path)) res.set('cache-control', 'no-store');
    refresh();
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    const shut = content.closed(req.path); return shut ? err(res, 403, 'switched_off', `${shut.name}: switched off right now`) : next();
  });
  /* While a new server takes over, this one stops changing anything, so its last copy is complete. Reading and signing in go on. */
  let held = false, writing = 0;
  app.use('/api', (req, res, next) => {
    if (/^(GET|HEAD)$/.test(req.method) || req.path === '/auth/login') return next();
    if (held) return res.set('retry-after', '20') && err(res, 503, 'updating', 'Krikbuzz is being updated. Try again in half a minute');
    writing++; res.once('close', () => { writing--; }); next();
  });
  const hold = async (on) => {
    held = on; if (!on) { if (o.autosim !== false) sim.start(); return; }
    sim.stop(); for (let i = 0; i < 60 && writing; i++) await new Promise((r) => setTimeout(r, 50)); store.cutMeta('lease:sim:demo'); // the next server may bowl at once
  };
  app.use(express.json({ limit: '10kb' }));
  app.get('/shared/game.js', (_req, res) => res.type('application/javascript').sendFile(fileURLToPath(new URL('./game.js', import.meta.url))));

  const view = (id) => {
    const m = store.match(id), st = store.getState(id);
    let no = nextOver(st, oversLimit);
    if (no !== null && store.overStarted(id, st.innings, no)) no = no + 1 < oversLimit ? no + 1 : null;
    const balls = store.ballsOfInnings(id, st.innings);
    const fx = fixtureOf(Math.ceil(st.innings / 2));
    return { ...m, seasons: season, content: content.open(), title: `${fx.teams[0].name} vs ${fx.teams[1].name}`, competition: fx.competition, teams: fx.teams.map(({ name, short, logo }) => ({ name, short, logo })), matchNo: Math.ceil(st.innings / 2), venue: fixtureOf(Math.ceil(st.innings / 2)).venue, toss: withText(store.getToss(id, Math.ceil(st.innings / 2))), battingFirst: battingFirst(Math.ceil(st.innings / 2)).name, innings: st.innings, battingTeam: battingTeam(st.innings).name, bowlingTeam: bowlingTeam(st.innings).name,
      score: scoreboard(balls), target: st.target, inningsStartSeq: balls[0]?.seq ?? store.lastSeq(id) + 1, nextOver: no, oversLimit, lastSeq: store.lastSeq(id), scorecard: statsOf(balls),
      schedule: { msPerBall: Math.round((o.tickMs ?? Number(process.env.TICK_MS || 2500)) * pace().factor * 1.06), paused: pace().paused, ballsPerMatch: oversLimit * 12, ballsLeft: Math.max(0, oversLimit * 12 - (st.innings % 2 === 0 ? oversLimit * 6 : 0) - st.legal) },
      atCrease: { striker: battingTeam(st.innings).players[st.striker], nonStriker: battingTeam(st.innings).players[st.nonStriker] } };
  };
  const withMatch = (req, res, next) => (store.match(req.params.id) ? next() : err(res, 404, 'not_found', 'Unknown match'));
  const window = (map, key, limit, ms) => { const now = Date.now(), a = (map.get(key) ?? []).filter((t) => now - t < ms); if (a.length >= limit) { map.set(key, a); return Math.ceil((a[0] + ms - now) / 1000); } a.push(now); map.set(key, a); return 0; };
  const HOUR = 3600000, askAiHits = new Map(), photoHits = new Map(), editHits = new Map(), errorHits = new Map(), problemHits = new Map(), guessHits = new Map(), searchHits = new Map(), authHits = new Map(), askHits = new Map(), recapHits = new Map(), voteHits = new Map(), pushHits = new Map(), failHits = new Map(), otpIpHits = new Map(), otpTargetHits = new Map(), otpVerifyHits = new Map(), adminFails = new Map(), bookHits = new Map(), bigReads = new Map();
  const LOCK_N = 8, LOCK_MS = 15 * 60000, homes = new Set(), remember = (key) => { homes.delete(key); homes.add(key); if (homes.size > 20000) homes.delete(homes.values().next().value); }; // where each account has signed in from, kept only in memory
  const recentFails = (email) => { const now = Date.now(), a = (failHits.get(email) ?? []).filter((t) => now - t < LOCK_MS); if (a.length) failHits.set(email, a); else failHits.delete(email); return a; };
  // Rate-limit maps would otherwise keep one entry per key forever: sweep the stale ones.
  const sweep = setInterval(() => { const now = Date.now(); try { store.otpPurge(now); store.hitsPurge(now - HOUR); } catch (e) { console.error('could not clear old codes:', e.message); } for (const m of [askAiHits, photoHits, editHits, errorHits, guessHits, problemHits, searchHits, bookHits, bigReads, authHits, askHits, recapHits, voteHits, pushHits, failHits, otpIpHits, otpTargetHits, otpVerifyHits, adminFails]) for (const [k, a] of m) if (!a.length || now - a[a.length - 1] > HOUR) m.delete(k); }, 5 * 60000); sweep.unref();
  /** Counted as wrong before the check and taken back when right, so many guesses sent at once cannot slip past the count. */
  const guess = async (map, key, fails, check) => { const t = Date.now(); map.set(key, [...fails, t]); const ok = await check(); if (ok) map.delete(key); return ok; };
  const DUMMY_HASH = await hashPassword('placeholder-password'); // verified against when the email is unknown, so timing does not reveal which emails exist

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' })); // what the host asks. It stays this simple: a tired AI must never restart the app
  /* The deeper check: words only, for anyone. The figures are for the admin. */
  const health = { backup: () => null }, delay = monitorEventLoopDelay({ resolution: 20 }); delay.enable();
  const checks = () => {
    const say = (f) => { try { return f(); } catch { return 'down'; } }, t = performance.now(), database = say(() => (store.alive() ? 'ok' : 'down')), databaseMs = Math.round((performance.now() - t) * 100) / 100, models = llm?.status?.(), b = say(() => health.backup());
    const last = say(() => store.ballsSince('demo', store.lastSeq('demo') - 1, 1)[0]?.ts ?? null), still = o.autosim === false || held || say(() => pace().paused) === true, since = typeof last === 'number' ? Math.round((Date.now() - last) / 1000) : null, pub = hub.pub ? (hub.pub.isReady ? 'ok' : 'down') : null;
    return { databaseMs, lastBallSec: since, backupAt: b?.savedAt ?? null, checks: { database, match: still ? 'off' : since === null || since < 60 ? 'ok' : 'down', redis: pub ?? cache.status().redis, ai: !models?.length ? 'off' : models.some((m) => m.ready) ? 'ok' : 'down', backup: b === 'down' ? 'down' : b ? (b.ready && b.up ? 'ok' : 'down') : 'off' } };
  };
  let checkedAt = 0, checked; const look = () => { if (Date.now() - checkedAt > 5000) { checked = checks(); checkedAt = Date.now(); } return checked; };
  const verdict = (c) => (c.database === 'down' || c.match === 'down' ? 'down' : Object.values(c).includes('down') ? 'limited' : 'ok');
  app.get('/api/health/ready', (_req, res) => { const { checks: c } = look(), status = verdict(c); res.status(status === 'down' ? 503 : 200).set('cache-control', 'no-store').json({ status, checks: c }); });

  /* Public answers are worked out once and shared. The name of each says what it depends on, so a new ball, a finished innings or an admin change is seen at once. */
  let verOf, ver; const version = () => { const raw = ['content', 'seasons', 'pruned', 'history'].map((k) => store.getMeta(k) ?? '').join('|'); if (raw !== verOf) { verOf = raw; ver = createHash('sha256').update(raw + (process.env.RENDER_GIT_COMMIT ?? '')).digest('hex').slice(0, 16); } return ver; };
  const cached = (slow, ttl = 60) => (req, res, next) => {
    const q = new URLSearchParams(Object.entries(req.query).map(([k, v]) => [k, String(v)])).toString(), k = `${version()}|${slow ? `i${store.getState('demo').innings}|${Math.floor(clock() / 60_000)}` : `b${store.lastSeq('demo')}`}|${req.path}?${q}`; if (k.length > 300) return next();
    cache.get(k, slow).then((text) => {
      if (text !== null) return res.set('x-cache', 'hit').type('json').send(text);
      const json = res.json.bind(res); res.set('x-cache', 'miss'); res.json = (body) => { if (res.statusCode === 200) cache.put(k, JSON.stringify(body), ttl, slow); return json(body); }; next();
    }).catch(next);
  };

  const credentials = (b) => ({ email: str(b?.email).trim().toLowerCase(), password: str(b?.password), name: str(b?.name).trim() });
  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, username: u.username, usernameChosen: u.usernameChosen, role: u.role, twoFactor: u.twoFactor, phone: u.phone ?? null, createdAt: u.createdAt ?? u.created_at });
  const https = (req) => (req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''), fanCookie = (req, value, age) => `kb_fan=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${https(req)}`;
  /** The app's own page gets its session as a cookie that no script can read, and never sees the token. Everyone else gets the Bearer token of the API. */
  const giveSession = (req, res, user, status = 200, extra = {}) => { const token = signToken({ sub: user.id, v: user.tokenV }, secret), own = req.headers['x-krikbuzz'] === '1'; if (own) res.set('set-cookie', fanCookie(req, token, 7 * 86400)); res.status(status).json({ ...(own ? {} : { token }), user: publicUser(user), ...extra }); };
  /** Someone proved who they are. With two-factor on that is only the first half: they get a ticket for the second, good for five minutes and for nothing else. */
  const letIn = (req, res, user, status) => (user.twoFactor ? res.json({ twoFactor: true, ticket: signToken({ step: '2fa', sub: user.id, v: user.tokenV }, secret, 300) }) : giveSession(req, res, user, status));
  /** Checks a code from the authenticator app, or one of the spare codes. Answers the request itself when it is wrong. */
  const codeOk = (user, raw, res) => {
    const k = `2fa:${user.id}`, fails = recentFails(k), code = str(raw).toLowerCase().replace(/\s/g, ''), t = store.totp(user.id);
    if (fails.length >= 5) { const wait = Math.ceil((fails[0] + LOCK_MS - Date.now()) / 1000); res.set('retry-after', String(wait)); err(res, 429, 'account_locked', `Too many wrong codes. Try again in ${Math.ceil(wait / 60)} min`); return false; }
    const step = t && checkCode(t.key, code, t.last), ok = !!t?.on && (step !== null ? store.totpUsed(user.id, step) : /^[a-z2-9]{5}-?[a-z2-9]{5}$/.test(code) && store.totpSpare(user.id, code.replace(/^(.{5})-?/, '$1-')));
    if (!ok) { failHits.set(k, [...fails, Date.now()]); err(res, 401, 'invalid_code', 'That code is wrong or was already used'); } else failHits.delete(k); return ok;
  };
  const cleanPhone = (v) => { if (v == null || str(v).trim() === '') return { ok: v == null || typeof v === 'string', value: null }; const p = str(v).replace(/[\s\-().]/g, ''); return /^\+?\d{7,15}$/.test(p) ? { ok: true, value: p } : { ok: false }; };
  const badId = (res) => err(res, 400, 'invalid_username', 'A user ID needs 3 to 20 letters, numbers or underscores'), idTaken = (res) => err(res, 409, 'username_taken', 'That user ID is taken. Try another one');
  const userId = (v) => { const t = typeof v === 'string' ? v.trim() : ''; return USERNAME.test(t) ? t : null; };
  app.get('/api/auth/user-id/:id', (req, res) => {
    const wait = window(authHits, `u:${req.from}`, 60, 60000); if (wait) return res.set('retry-after', String(wait)) && err(res, 429, 'rate_limited', 'Too many checks. Try again in a minute');
    const id = userId(req.params.id), message = !id ? 'Use 3 to 20 letters, numbers or underscores' : store.usernameFree(id) ? null : 'That user ID is taken. Try another one'; res.json(message ? { available: false, message } : { available: true });
  });
  app.post('/api/auth/signup', later(async (req, res) => {
    if (window(authHits, `s:${req.from}`, 20, 60000)) return err(res, 429, 'rate_limited', 'Too many attempts');
    const { email, password, name } = credentials(req.body);
    if (!EMAIL.test(email)) return err(res, 400, 'invalid_email', 'Enter a valid email');
    if (password.length < 8 || password.length > 128) return err(res, 400, 'invalid_password', 'Password must be 8–128 characters');
    if (!name || name.length > 50) return err(res, 400, 'invalid_name', 'Name must be 1–50 characters');
    const phone = cleanPhone(req.body?.phone); if (!phone.ok) return err(res, 400, 'invalid_phone', 'Enter a valid phone number');
    const username = req.body.username === undefined ? null : userId(req.body.username); if (req.body.username !== undefined && !username) return badId(res); // left out: a free one is given, and can be replaced once
    if (store.userByEmail(email)) return err(res, 409, 'email_taken', 'Email already registered');
    if (username && !store.usernameFree(username)) return idTaken(res);
    if (phone.value && store.userByPhone(phone.value)) return err(res, 409, 'phone_taken', 'That phone number is already in use');
    const passHash = await hashPassword(password);
    let u; try { u = store.createUser({ email, name, phone: phone.value, passHash, username }); } // role is always "fan"
    catch (e) { if (!/UNIQUE/.test(e.message)) throw e; if (/username/.test(e.message)) return idTaken(res); return err(res, 409, /phone/.test(e.message) ? 'phone_taken' : 'email_taken', /phone/.test(e.message) ? 'That phone number is already in use' : 'Email already registered'); } // someone took it a moment ago
    remember(`${email}|${req.from}`); giveSession(req, res, u, 201);
  }));
  app.post('/api/auth/login', later(async (req, res) => {
    if (window(authHits, `l:${req.from}`, 20, 60000)) return err(res, 429, 'rate_limited', 'Too many attempts');
    const { email, password } = credentials(req.body), u = store.userByEmail(email);
    const key = `${email.slice(0, 254)}|${req.from}`, fails = recentFails(key); // per address too, so a stranger guessing cannot lock the owner out
    const all = `all|${email.slice(0, 254)}`, spread = homes.has(key) ? [] : recentFails(all); // guesses from many addresses: a new address has to wait, one the owner used before does not
    const lock = fails.length >= LOCK_N ? fails : spread.length >= LOCK_N * 3 ? spread : null;
    if (lock) { const wait = Math.ceil((lock[0] + LOCK_MS - Date.now()) / 1000); return res.set('retry-after', String(wait)) && err(res, 429, 'account_locked', `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} min`); }
    failHits.set(all, [...recentFails(all), Date.now()]);
    if (!(await guess(failHits, key, fails, async () => (await verifyPassword(password, u ? u.pass_hash : DUMMY_HASH)) && !!u))) { if (u?.role === 'admin') wrongAdmin(); return err(res, 401, 'bad_credentials', 'Wrong email or password'); }
    failHits.get(all)?.pop(); remember(key); if (!held && isWeak(u.pass_hash)) store.rehash(u.id, await hashPassword(password));
    letIn(req, res, u);
  }));
  app.post('/api/auth/2fa', (req, res) => {
    if (window(authHits, `2:${req.from}`, 30, 60000)) return err(res, 429, 'rate_limited', 'Too many attempts');
    const p = verifyToken(str(req.body?.ticket), secret), u = p?.step === '2fa' ? store.userById(p.sub) : null; if (!u || u.tokenV !== p.v) return err(res, 401, 'expired', 'That took too long. Sign in again');
    if (u.twoFactor && !codeOk(u, req.body?.code, res)) return; giveSession(req, res, u);
  });
  app.post('/api/auth/cookie', auth.required, (req, res) => giveSession(req, res, req.user)); // moves a page that signed in before there was a cookie
  app.post('/api/auth/logout', (req, res) => res.set('set-cookie', fanCookie(req, '', 0)).json({ ok: true }));


  /* ---- sign in with a one-time code (email or phone) or with Google ---- */
  const OTP_TTL = 5 * 60000, OTP_COOLDOWN = 30000, OTP_TRIES = 5;
  const senderFor = (ch) => (ch === 'email' ? mailer : ch === 'phone' ? smsSender : null);
  const otpAvailable = (ch) => !!senderFor(ch) || !production; // outside production a missing sender prints the code to the server console
  const otpTarget = (ch, raw) => {
    if (ch === 'email') { const e = str(raw).trim().toLowerCase(); return e.length <= 254 && EMAIL.test(e) ? e : null; }
    if (ch === 'phone') { const t = str(raw).replace(/[\s\-().]/g, ''); return /^\+[1-9]\d{7,14}$/.test(t) ? t : null; }
    return null;
  };
  const maskOf = (ch, t) => (ch === 'email' ? privacy.maskEmail(t) : privacy.maskPhone(t));
  const otpKey = (ch, t) => privacy.blind(`otp|${ch}|${t}`);
  const codeHash = (key, code) => privacy.blind(`code|${key}|${code}`);
  const newName = (ch, t) => (ch === 'email' ? (t.split('@')[0].replace(/[^\w .-]/g, '').slice(0, 30) || 'Fan') : `Fan ${t.slice(-4)}`);
  const NO_PASSWORD = '!'; // an account made by code or Google has no password, and this value can never verify as one

  const newUser = (ch, u) => store.claim(ch, store.createUser(u));

  app.get('/api/auth/config', (_req, res) => res.json({ google: googleClientId, email: otpAvailable('email'), phone: otpAvailable('phone') }));
  app.post('/api/auth/otp/request', later(async (req, res) => {
    const ch = req.body?.channel, t = otpTarget(ch, req.body?.target);
    if (!t) return err(res, 400, 'invalid_target', ch === 'phone' ? 'Enter your number with the country code, like +91 98765 43210' : 'Enter a valid email address');
    if (!otpAvailable(ch)) return err(res, 503, 'otp_unavailable', 'This sign-in option is not available yet');
    const key = otpKey(ch, t), now = Date.now(), prev = store.otpGet(key);
    if (prev && now - prev.sent_at < OTP_COOLDOWN) { const w = Math.ceil((prev.sent_at + OTP_COOLDOWN - now) / 1000); return res.set('retry-after', String(w)) && err(res, 429, 'rate_limited', `Wait ${w}s before asking for another code`); }
    const wait = window(otpIpHits, `i:${req.from}`, 20, 600000) || window(otpTargetHits, key, 3, 600000);
    if (wait) return res.set('retry-after', String(wait)) && err(res, 429, 'rate_limited', 'Too many codes requested. Try again later');
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    store.otpSave(key, codeHash(key, code), now + OTP_TTL, now);
    try {
      const send = senderFor(ch);
      if (send) await send({ to: t, code }); else console.log(`[dev only] ${ch} code for ${maskOf(ch, t)}: ${code}`);
    } catch (e) { store.otpDelete(key); console.error('could not send a sign-in code:', e.message); return err(res, 502, 'send_failed', 'Could not send the code. Try again in a moment'); }
    res.status(202).json({ sent: true, to: maskOf(ch, t), expiresIn: OTP_TTL / 1000, resendIn: OTP_COOLDOWN / 1000 }); // the same answer whether or not the address has an account
  }));
  app.post('/api/auth/otp/verify', (req, res) => {
    const ch = req.body?.channel, t = otpTarget(ch, req.body?.target), code = str(req.body?.code).trim();
    if (!t || !/^\d{6}$/.test(code)) return err(res, 400, 'invalid_code', 'Enter the 6-digit code');
    if (window(otpVerifyHits, `v:${req.from}`, 40, 600000)) return err(res, 429, 'rate_limited', 'Too many attempts. Try again later');
    const key = otpKey(ch, t), row = store.otpGet(key), wrong = () => err(res, 401, 'invalid_code', 'That code is wrong or has expired');
    if (!row) return wrong();
    if (row.expires < Date.now()) { store.otpDelete(key); return wrong(); }
    const want = Buffer.from(row.code_hash), got = Buffer.from(codeHash(key, code));
    if (want.length !== got.length || !timingSafeEqual(want, got)) { if (store.otpBump(key) >= OTP_TRIES) store.otpDelete(key); return wrong(); }
    store.otpDelete(key); // a code works once
    const found = ch === 'email' ? store.userByEmail(t) : store.userByPhone(t); if (found?.role === 'admin') return wrong(); // the admin signs in with the password only
    const user = (found && store.claim(ch, found)) ?? newUser(ch, { email: ch === 'email' ? t : null, phone: ch === 'phone' ? t : null, name: newName(ch, t), passHash: NO_PASSWORD });
    letIn(req, res, user);
  });
  app.post('/api/auth/google', later(async (req, res) => {
    if (!verifyGoogle) return err(res, 503, 'google_unavailable', 'Google sign-in is not available yet');
    const cred = str(req.body?.credential); if (!cred || cred.length > 4096) return err(res, 400, 'invalid_credential', 'Missing Google credential');
    if (window(authHits, `g:${req.from}`, 20, 60000)) return err(res, 429, 'rate_limited', 'Too many attempts');
    let info; try { info = await verifyGoogle(cred); } catch { return err(res, 401, 'google_rejected', 'Google sign-in could not be verified'); }
    const email = String(info?.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email) || !info.emailVerified) return err(res, 401, 'google_rejected', 'Google sign-in could not be verified');
    const name = String(info.name ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 50) || newName('email', email);
    const found = store.userByEmail(email); if (found?.role === 'admin') return err(res, 401, 'google_rejected', 'Google sign-in could not be verified'); // the admin signs in with the password only
    letIn(req, res, (found && store.claim('email', found)) ?? newUser('email', { email, name, passHash: NO_PASSWORD }));
  }));

  /** Code and Google accounts have no password; an admin password set in the environment would be put back on the next start. */
  const canChange = (u) => !(u.role === 'admin' && adminPass) && store.passHash(u.id) !== NO_PASSWORD;
  app.get('/api/me', auth.required, (req, res) => res.json({ user: publicUser(req.user), stats: store.userStats(req.user.id), hasPassword: canChange(req.user), early: content.isEarly(req.user.id), twoFactorOpen }));
  app.patch('/api/me', auth.required, (req, res) => {
    if (window(editHits, req.user.id, 60, HOUR)) return err(res, 429, 'rate_limited', 'Too many changes. Try again later');
    const name = req.body?.name === undefined ? req.user.name : str(req.body.name).trim();
    if (!name || name.length > 50) return err(res, 400, 'invalid_name', 'Name must be 1–50 characters');
    const phone = req.body?.phone === undefined ? { ok: true, value: req.user.phone } : cleanPhone(req.body.phone);
    if (!phone.ok) return err(res, 400, 'invalid_phone', 'Enter a valid phone number');
    const owner = phone.value && store.userByPhone(phone.value); if (owner && owner.id !== req.user.id) return err(res, 409, 'phone_taken', 'That phone number is already in use');
    if (req.body?.username !== undefined && req.body.username !== req.user.username) {
      const id = userId(req.body.username); if (!id) return badId(res); if (req.user.usernameChosen) return err(res, 409, 'username_fixed', 'You have already chosen your user ID'); if (!store.chooseUsername(req.user.id, id)) return idTaken(res);
    }
    res.json({ user: publicUser(store.updateUser(req.user.id, { name, phone: phone.value })), stats: store.userStats(req.user.id), hasPassword: canChange(req.user) });
  });
  /** The app shrinks a picture before sending it (people can pick files up to 20 MB), so what arrives here is small. The first bytes decide the type, not the header. */
  const imageType = (b) => (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null);
  app.get('/api/me/photo', auth.required, (req, res) => { const p = store.photo(req.user.id); return p ? res.type(p.type).send(p.bytes) : res.sendStatus(204); });
  app.put('/api/me/photo', auth.required, (req, res, next) => { const wait = window(photoHits, req.user.id, 20, 3600000); return wait ? res.set('retry-after', String(wait)) && err(res, 429, 'rate_limited', 'Too many photo changes. Try again later') : next(); },
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '1mb' }), (req, res) => {
      const type = Buffer.isBuffer(req.body) ? imageType(req.body) : null; if (!type) return err(res, 415, 'invalid_photo', 'Choose a JPG, PNG or WebP picture');
      store.setPhoto(req.user.id, type, req.body); res.json({ ok: true });
    });
  app.delete('/api/me/photo', auth.required, (req, res) => { store.deletePhoto(req.user.id); res.sendStatus(204); });
  /** Asks for the password again. Wrong tries are counted together for everything that asks. Answers the request itself when the password is wrong. */
  const isOwner = async (u, password, res) => {
    const key = `pw:${u.id}`, fails = recentFails(key);
    if (fails.length >= LOCK_N) { const wait = Math.ceil((fails[0] + LOCK_MS - Date.now()) / 1000); res.set('retry-after', String(wait)); err(res, 429, 'account_locked', `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} min`); return false; }
    const ok = await guess(failHits, key, fails, async () => password.length <= 128 && verifyPassword(password, store.passHash(u.id))); if (!ok) err(res, 403, 'wrong_password', 'That is not your current password');
    return ok;
  };
  /** Removes a fan and everything they left, here and on every open page. */
  const forgetFan = (id) => {
    const chat = store.deleteUser(id); if (!chat) return false; if (content.isMuted(id)) content.mute(id, false); if (content.isEarly(id)) content.early(id, false);
    for (const c of chat) hub.publish('demo', { type: 'chat_removed', matchId: 'demo', id: c });
    hub.publish('demo', { type: 'leaderboard', matchId: 'demo', entries: store.leaderboard('demo', 10) }); return true;
  };
  app.delete('/api/me', auth.required, later(async (req, res) => {
    const u = req.user; if (u.role === 'admin') return err(res, 409, 'admin', 'The admin account cannot be deleted');
    if (store.passHash(u.id) === NO_PASSWORD) { if (req.body?.confirm !== 'DELETE') return err(res, 400, 'confirm', 'Type DELETE to confirm'); }
    else if (!(await isOwner(u, str(req.body?.password), res))) return;
    forgetFan(u.id); if (req.headers['x-krikbuzz'] === '1') res.set('set-cookie', fanCookie(req, '', 0)); res.json({ deleted: true });
  }));
  app.post('/api/me/signout-others', auth.required, (req, res) => giveSession(req, res, store.endSessions(req.user.id)));
  /* Two-factor sign-in, for whoever wants it. The same three steps serve a fan and the admin. */
  const twoFactor = (base, done) => {
    app.use([`${base}/2fa/start`, `${base}/2fa/enable`], (_req, res, next) => (twoFactorOpen ? next() : err(res, 403, 'coming_soon', 'Two-factor sign-in is coming soon')));
    app.post(`${base}/2fa/start`, later(async (req, res) => {
      const u = req.user; if (u.twoFactor) return err(res, 409, 'already_on', 'Two-factor sign-in is already on'); if (store.passHash(u.id) !== NO_PASSWORD && !(await isOwner(u, str(req.body?.password), res))) return;
      const key = newKey(), uri = uriOf(key, u.username); store.totpStart(u.id, key); const { size, path } = qrPath(uri); res.json({ secret: base32(key), uri, qr: path, size });
    }));
    app.post(`${base}/2fa/enable`, (req, res) => {
      const u = req.user, t = store.totp(u.id); if (!t || t.on) return err(res, 409, t ? 'already_on' : 'not_started', t ? 'Two-factor sign-in is already on' : 'Start again'); if (window(guessHits, u.id, 20, HOUR)) return err(res, 429, 'rate_limited', 'Too many attempts. Try again later');
      const step = checkCode(t.key, str(req.body?.code).replace(/\s/g, ''), 0); if (step === null) return err(res, 401, 'invalid_code', 'That code is not right. Type the one the app shows now');
      const codes = spareCodes(); store.totpOn(u.id, step, codes); done(req, res, u, codes);
    });
    app.post(`${base}/2fa/disable`, later(async (req, res) => {
      const u = req.user; if (!u.twoFactor) return err(res, 409, 'already_off', 'Two-factor sign-in is not on'); if (store.passHash(u.id) !== NO_PASSWORD && !(await isOwner(u, str(req.body?.password), res))) return;
      if (!codeOk(u, req.body?.code, res)) return; store.totpOff(u.id); if (base === '/api/admin') noted('Turned two-factor sign-in off'); res.json({ ok: true });
    }));
  };
  app.use('/api/me/2fa', auth.required); twoFactor('/api/me', (req, res, u, codes) => giveSession(req, res, store.endSessions(u.id), 200, { codes })); // sessions from before end
  app.post('/api/me/password', auth.required, later(async (req, res) => {
    const u = req.user, current = str(req.body?.current), next = str(req.body?.next);
    if (!canChange(u)) return err(res, 409, 'no_password', u.role === 'admin' ? 'The admin password is set in the server settings' : 'You sign in with a code or Google, so there is no password to change');
    if (!(await isOwner(u, current, res))) return;
    if (next.length < 8 || next.length > 128) return err(res, 400, 'invalid_password', 'Password must be 8–128 characters');
    if (next === current) return err(res, 400, 'same_password', 'Choose a password you are not using now');
    giveSession(req, res, store.setPassword(u.id, await hashPassword(next))); // a fresh token for this device; every older one stops working
  }));

  app.get('/api/matches', (_req, res) => res.json({ matches: store.matches().map((m) => view(m.id)).map(({ scorecard, ...m }) => m) }));
  /* A finished innings never changes, so its figures are worked out once and kept. Only the innings being played is read again. */
  const kept = new Map(), unkeep = () => kept.clear(); onContent.push(unkeep);
  const figures = (id) => {
    const cur = store.getState(id).innings; let f = kept.get(id);
    const cuts = store.getMeta('pruned'); if (!f) kept.set(id, (f = { upto: 0, totals: new Map(), bat: [], bowl: [], cuts }));
    if (f.cuts !== cuts) { const have = store.inningsStored(id), still = (x) => have.has(x.innings); for (const i of [...f.totals.keys()]) if (!have.has(i)) f.totals.delete(i); f.bat = f.bat.filter(still); f.bowl = f.bowl.filter(still); f.cuts = cuts; } // old matches went
    if (cur - 1 > f.upto) {
      const span = [id, f.upto + 1, cur - 1]; for (const t of store.inningsTotals(...span)) f.totals.set(t.innings, t);
      f.bat = f.bat.concat(store.battingRows(...span)); f.bowl = f.bowl.concat(store.bowlingRows(...span)); f.upto = cur - 1;
    }
    return { cur, by: f.totals, bat: () => f.bat.concat(store.battingRows(id, cur, cur)), bowl: () => f.bowl.concat(store.bowlingRows(id, cur, cur)) };
  };
  const resultsOf = (id, limit = 20, only = null) => {
    const { cur, by } = figures(id);
    const line = (t) => ({ name: t.team, runs: t.runs, wickets: t.wickets, overs: `${Math.floor(t.legalBalls / 6)}.${t.legalBalls % 6}` });
    const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    const results = [];
    for (let no = only === null ? Math.floor((cur - 1) / 2) : Math.min(only, Math.floor((cur - 1) / 2) + 1); no >= (only ?? 1) && results.length < limit; no--) {
      const a = by.get(no * 2 - 1), b = by.get(no * 2); if (!a || !b) continue;
      const result = b.runs > a.runs ? `${b.team} won by ${n(10 - b.wickets, 'wicket')}` : a.runs > b.runs ? `${a.team} won by ${n(a.runs - b.runs, 'run')}` : 'Match tied';
      results.push({ matchNo: no, competition: fixtureOf(no).competition, venue: fixtureOf(no).venue, toss: withText(store.getToss(id, no)), teams: [line(a), line(b)], result, range: [a.firstSeq, b.lastSeq] });
    }
    return results;
  };
  app.get('/api/matches/:id/results', withMatch, (req, res) => res.json({ results: resultsOf(req.params.id), seasons: season, content: content.open() }));
  /* overview and demo tickets for any match: live, upcoming or finished. No payment is taken; a ticket is a booking reference. */
  const curNo = (id) => Math.ceil(store.getState(id).innings / 2);
  const event = (id, no) => {
    const cur = curNo(id), f = fixtureOf(no);
    return { matchNo: no, competition: f.competition, status: no < cur ? 'completed' : no === cur ? 'live' : 'upcoming', venue: f.venue,
      teams: f.teams.map((t) => ({ name: t.name, short: t.short, logo: t.logo })), toss: withText(store.getToss(id, no)), currency: '$',
      stands: STANDS.map((s) => ({ id: s.id, name: s.name, price: s.price, available: Math.max(0, standSeats(f.venue, s) - store.seatsSold(id, no, s.id)) })) };
  };
  const withEvent = (req, res, next) => {
    const no = Number(req.params.no);
    if (!Number.isInteger(no) || no < 1 || no > curNo(req.params.id) + 20) return res.status(404).json({ error: 'not_found' });
    req.matchNo = no; next();
  };
  app.get('/api/matches/:id/events/:no', withMatch, withEvent, (req, res) => res.json(event(req.params.id, req.matchNo)));
  app.get('/api/matches/:id/events/:no/venue', withMatch, withEvent, (req, res) => { const f = fixtureOf(req.matchNo); res.json(venueRecords(f.venue, f.teams, oversLimit)); });
  /* AI match summary of a finished match: the script, and a voice clip of it */
  const resultNo = (id, no) => resultsOf(id, 1, no)[0];
  const recaps = createRecaps({ store, own: content.report, llm: writer, voice: o.voice === undefined ? makeVoice() : o.voice, factsFor: (id, no) => recapFacts(resultNo(id, no), store.ballsOfInnings(id, no * 2 - 1), store.ballsOfInnings(id, no * 2)) });
  const stories = createStories({ store, llm: writer, build: (id, no) => buildStory(resultNo(id, no), store.ballsOfInnings(id, no * 2 - 1), store.ballsOfInnings(id, no * 2), oversLimit) });
  const withRecap = (req, res, next) => {
    req.lang = str(req.query.lang ?? req.body?.lang ?? 'en');
    if (!Object.hasOwn(LANGS, req.lang)) return err(res, 400, 'invalid_language', `Choose one of: ${Object.keys(LANGS).join(', ')}`);
    if (req.matchNo >= curNo(req.params.id) || !resultNo(req.params.id, req.matchNo)) return err(res, 404, 'not_finished', 'The summary is ready when the match ends');
    next();
  };
  const recapLimit = (req, res, next) => (window(recapHits, req.from, 60, 10 * 60000) ? err(res, 429, 'rate_limited', 'Too many summaries. Try again in a few minutes') : next());
  app.get('/api/matches/:id/events/:no/recap', withMatch, withEvent, withRecap, recapLimit, later(async (req, res) => { const s = await stories(req.params.id, req.matchNo), mine = content.report(req.matchNo, 'recap'); res.json(mine ? { ...s, text: mine, source: 'admin' } : s); }));
  app.get('/api/matches/:id/events/:no/summary', withMatch, withEvent, withRecap, recapLimit, later(async (req, res) => {
    const r = await recaps.text(req.params.id, req.matchNo, req.lang);
    res.json({ lang: req.lang, code: LANGS[req.lang].code, ...r, voice: recaps.hasVoice });
  }));
  app.get('/api/matches/:id/events/:no/summary/audio', withMatch, withEvent, withRecap, recapLimit, later(async (req, res) => {
    let clip;
    try { clip = await recaps.audio(req.params.id, req.matchNo, req.lang); }
    catch (e) { console.warn(`[voice] ${e.message}`); return err(res, 503, 'no_voice', 'The voice is not available right now'); }
    res.set({ 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=600' });
    const ranges = req.range(clip.length); // iPhones only play audio that can be asked for in parts
    if (ranges === -1) return res.status(416).set('content-range', `bytes */${clip.length}`).end();
    if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) { const { start, end } = ranges[0]; return res.status(206).set('content-range', `bytes ${start}-${end}/${clip.length}`).end(clip.subarray(start, end + 1)); }
    res.end(clip);
  }));
  app.post('/api/matches/:id/events/:no/summary/vote', withMatch, withEvent, withRecap, (req, res) => {
    if (typeof req.body?.up !== 'boolean') return err(res, 400, 'invalid_vote', 'Send up as true or false');
    if (window(voteHits, req.from, 20, 60 * 60000)) return err(res, 429, 'rate_limited', 'Too many votes');
    const key = `recapvote:${req.lang}:${req.body.up ? 'up' : 'down'}`; store.setMeta(key, Number(store.getMeta(key) ?? 0) + 1); store.touch(); // totals only, never who voted
    res.sendStatus(204);
  });
  const memos = [], forget = () => { cache.clear(); memos.forEach((f) => f()); }; // after an admin change nothing worked out earlier is served
  const memo = (ms, fn) => { let at = 0, v; memos.push(() => { at = 0; }); return () => { if (Date.now() - at > ms) { v = fn(); at = Date.now(); } return v; }; };
  const allResults = memo(2000, () => resultsOf('demo', 100000));
  const rows = memo(2000, () => { const f = figures('demo'); return { bat: f.bat(), bowl: f.bowl() }; });
  const side = (t) => ({ name: t.name, short: t.short, slug: t.slug, logo: t.logo });
  const seriesResults = (s) => allResults().filter((m) => seriesOf(m.matchNo).slug === s.slug);
  const fullTable = (s, results) => { // every side is listed, including those yet to play
    const rows = standings(results, oversLimit)[0]?.rows ?? [], seen = new Set(rows.map((r) => r.team));
    return [...rows, ...s.teams.filter((t) => !seen.has(t.name)).map((t) => ({ team: t.name, short: t.short, slug: t.slug, logo: t.logo, played: 0, won: 0, lost: 0, tied: 0, points: 0, nrr: 0, form: [] }))];
  };
  app.get('/api/series', cached(false), (_req, res) => res.json({ series: SERIES.map((s) => ({ slug: s.slug, name: s.name, hasTable: s.hasTable, teams: s.teams.map(side), played: seriesResults(s).length })) }));
  app.get('/api/series/:slug', cached(false), (req, res) => {
    const s = seriesBySlug(req.params.slug); if (!s) return err(res, 404, 'not_found', 'Unknown series');
    const results = seriesResults(s), r = rows(), here = (x) => seriesOf(Math.ceil(x.innings / 2)).slug === s.slug;
    const no = Number(req.query.match), cur = curNo('demo'); let around = null; // ?match= asks for the series that match belongs to
    if (!s.hasTable && Number.isInteger(no) && no >= 1 && no <= cur + 200 && seriesOf(no).slug === s.slug) {
      let waiting = 0; for (let n = cur; n < no; n++) if (seriesOf(n).slug === s.slug && results[0]?.matchNo !== n) waiting++;
      around = seriesAround(no, results, s.length, waiting);
    }
    const wins = (name) => results.filter((m) => { const i = m.teams.findIndex((t) => t.name === name); return i >= 0 && m.teams[i].runs > m.teams[1 - i].runs; }).length;
    res.json({ slug: s.slug, name: s.name, hasTable: s.hasTable, teams: s.teams.map(side), results: results.slice(0, 20), played: results.length,
      table: s.hasTable ? fullTable(s, results) : null,
      tour: s.hasTable ? null : tourScore(s.teams, around ?? results, s.length), ...(around ? { around } : {}),
      score: s.hasTable ? null : s.teams.map((t) => ({ ...side(t), won: wins(t.name) })), tied: results.filter((m) => m.teams[0].runs === m.teams[1].runs).length,
      stats: records(r.bat.filter(here), r.bowl.filter(here), results), boundaries: r.bat.filter(here).reduce((n, x) => ({ fours: n.fours + x.fours, sixes: n.sixes + x.sixes }), { fours: 0, sixes: 0 }), simulated: true });
  });
  /* this season's table and the ones before it. Only a league or a tournament has them, never a tour between two countries */
  app.get('/api/series/:slug/table', cached(false), (req, res) => {
    const s = SERIES.find((x) => x.slug === req.params.slug); if (!s?.hasTable) return err(res, 404, 'not_found', 'This series has no points table');
    res.json({ slug: s.slug, name: s.name, table: fullTable(s, seriesResults(s)), ...seasonsOf(s.slug, clock(), oversLimit), simulated: true });
  });
  app.get('/api/real-match', (_req, res) => res.set('cache-control', 'no-cache').json(realMatch()));
  app.get('/api/tests', cached(true), (_req, res) => res.json({ series: testsNow(clock()) }));
  app.get('/api/tests/:id', cached(true), (req, res) => { const m = testAt(req.params.id, clock()); return m ? res.json({ ...m, simulated: true }) : err(res, 404, 'not_found', 'Unknown Test'); });
  app.get('/api/tests/:slug/:year', cached(true), (req, res) => { const e = /^\d{4}$/.test(req.params.year) && testEdition(req.params.slug, Number(req.params.year), clock()); return e ? res.json(e) : err(res, 404, 'not_found', 'Unknown Test series'); });
  const best = memo(10000, () => { const r = rows(); return leaders(r.bat, r.bowl); });
  app.get('/api/stats/leaders', cached(false), (_req, res) => res.json(best()));
  app.get('/api/stats/table', cached(false), (_req, res) => res.json({ tables: standings(allResults(), oversLimit), simulated: true }));
  app.get('/api/teams/:slug', cached(false), (req, res) => { const p = teamProfile(req.params.slug, allResults()); return p ? res.json(p) : err(res, 404, 'not_found', 'Unknown team'); });
  const ranks = memo(5000, () => { const r = rows(); return withOwn(allRankings(r.bat, r.bowl, allResults(), clock()), content.load().ranks); });
  const ranksOf = (name) => { const of = (k) => ['men', 'women'].map((g) => ranks()[g].t20i[k].find((x) => x.name === name)?.rank).find(Boolean) ?? null; return { batting: of('batting'), bowling: of('bowling'), allRounder: of('allRounders') }; };
  /* most searched and trending. A visitor counts once an hour per name, so nobody can push a name up by tapping it */
  const seenSearch = new Map(), hot = memo(5000, () => { const r = rows(); return trending(r.bat, r.bowl, allResults()); });
  const known = { player: (id) => TEAMS.some((t) => squadOf(t).some((p) => p.name === id)), team: (id) => TEAMS.some((t) => t.slug === id) };
  app.get('/api/popular', (_req, res) => res.json({ players: { trending: hot().players, searched: store.topSearches('player') }, teams: { trending: hot().teams, searched: store.topSearches('team') } }));
  app.post('/api/popular', (req, res) => {
    const { kind, id } = req.body ?? {}; if (typeof kind !== 'string' || !Object.hasOwn(known, kind) || typeof id !== 'string' || !known[kind](id)) return err(res, 400, 'unknown', 'Unknown player or team');
    if (window(searchHits, req.from, 60, 60000)) return err(res, 429, 'rate_limited', 'Too many searches. Try again soon');
    const now = Date.now(), key = `${req.from}|${kind}|${id}`;
    if (seenSearch.size > 5000) for (const [k, t] of seenSearch) if (now - t > 3600000) seenSearch.delete(k);
    if (now - (seenSearch.get(key) ?? 0) > 3600000 && seenSearch.size < 50000) { seenSearch.set(key, now); store.addSearch(kind, id); }
    res.sendStatus(204);
  });
  app.get('/api/rankings', cached(true), (_req, res) => res.json({ ...topOf(ranks()), edited: Object.keys(content.load().ranks).length > 0, simulated: true }));
  app.get('/api/players', (req, res) => {
    const names = [...new Set(str(req.query.names).split(',').filter(Boolean))], n = str(req.query.names).split(',').length;
    if (n > 50) return err(res, 400, 'too_many', 'Ask for up to 50 players at a time');
    const r = rows(); res.json({ players: names.map((x) => playerProfile(x, r.bat, r.bowl)).filter(Boolean).map((p) => ({ ...p, ranks: ranksOf(p.name) })) });
  });
  app.get('/api/players/:name', cached(false), (req, res) => { const r = rows(), p = playerProfile(req.params.name, r.bat, r.bowl); return p ? res.json({ ...p, ranks: ranksOf(p.name) }) : err(res, 404, 'not_found', 'Unknown player'); });
  const autoNews = () => {
    const id = 'demo', cur = curNo(id), st = store.getState(id), balls = store.ballsOfInnings(id, st.innings), sb = scoreboard(balls);
    const results = resultsOf(id, 8).map((r) => {
      const inn = store.ballsSince(id, r.range[0] - 1, r.range[1] - r.range[0] + 1), all = statsOf(inn), top = all.batters[0], bw = all.bowlers[0];
      return { ...r, top: { bat: top ? { name: top.name, runs: top.runs, balls: top.balls, fours: top.fours, sixes: top.sixes } : null, bowl: bw ? { name: bw.name, wickets: bw.wickets, runs: bw.runs } : null } };
    });
    const f = fixtureOf(cur), mk = (no) => { const x = fixtureOf(no); return { matchNo: no, competition: x.competition, venue: x.venue, overs: oversLimit, rawTeams: x.teams, teams: x.teams.map(({ name, short, logo }) => ({ name, short, logo })) }; };
    const live = { matchNo: cur, competition: f.competition, venue: f.venue, teams: f.teams.map(({ name }) => ({ name })), status: `${battingTeam(st.innings).name} ${sb.runs}/${sb.wickets} (${sb.overs})` };
    return buildNews({ live, results, upcoming: [1, 2, 3].map((k) => mk(cur + k)) });
  };
  app.get('/api/news', cached(false), (_req, res) => { const { news, hiddenNews } = content.load(); res.json({ simulated: true, articles: [...news.map((p) => ({ ...p, kind: 'post', tag: 'News', teams: [], competition: '' })), ...autoNews().filter((a) => !hiddenNews.includes(a.id))] }); });
  app.post('/api/matches/:id/events/:no/tickets', withMatch, withEvent, auth.required, (req, res) => {
    const { stand, qty } = req.body ?? {}, st = STANDS.find((s) => s.id === stand);
    if (!st) return res.status(400).json({ error: 'invalid_stand' });
    if (!Number.isInteger(qty) || qty < 1 || qty > 6) return res.status(400).json({ error: 'invalid_quantity', message: 'Choose 1 to 6 tickets' });
    const ev = event(req.params.id, req.matchNo);
    if (ev.status === 'completed') return res.status(409).json({ error: 'match_finished', message: 'This match has finished' });
    if (window(bookHits, req.user.id, 30, 3600000)) return res.status(429).json({ error: 'rate_limited', message: 'Too many bookings. Try again in an hour' });
    const ref = 'KB-' + [...randomBytes(8)].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
    const t = store.bookTickets({ userId: req.user.id, id: req.params.id, matchNo: req.matchNo, stand: st.id, qty, price: st.price, seats: standSeats(ev.venue, st), ref });
    if (!t) return res.status(409).json({ error: 'not_enough_seats', message: 'Not enough seats left in that stand' });
    res.status(201).json({ ticket: { ...t, standName: st.name, venue: ev.venue, teams: ev.teams.map((x) => x.name), competition: ev.competition } });
  });
  app.post('/api/problems', auth.optional, (req, res) => {
    const text = str(req.body?.text).trim(), page = str(req.body?.page); if (text.length < 5 || text.length > 600) return err(res, 400, 'invalid_text', 'Write 5 to 600 characters');
    if (window(problemHits, req.from, 5, 3600000)) return err(res, 429, 'rate_limited', 'You have sent several reports. Try again in an hour');
    store.addProblem({ id: randomUUID(), by: req.user?.id ?? null, text, page: /^#\/[\w/%.-]{0,80}$/.test(page) ? page : null }); res.status(201).json({ sent: true });
  });
  app.post('/api/errors', (req, res) => { // a fault on somebody's phone. Nothing says whose
    if (window(errorHits, req.from, 30, 60000)) return err(res, 429, 'rate_limited', 'Too many reports'); const b = req.body ?? {}, message = str(b.message).trim(); if (!message) return err(res, 400, 'invalid', 'Say what went wrong');
    errors.add({ where: 'app', message, stack: str(b.stack), page: /^#\/[\w/%.-]{0,80}$/.test(b.page) ? b.page : null }); res.sendStatus(204);
  });
  app.get('/api/me/tickets', auth.required, (req, res) => res.json({ tickets: store.myTickets(req.user.id).map((t) => { const f = fixtureOf(t.matchNo); return { ...t, standName: STANDS.find((s) => s.id === t.stand)?.name ?? t.stand, venue: f.venue, teams: f.teams.map((x) => x.name), competition: f.competition }; }) }));
  app.get('/api/matches/:id', withMatch, (req, res) => res.json(view(req.params.id)));
  app.get('/api/matches/:id/balls', withMatch, later(async (req, res) => {
    if (req.query.match !== undefined) {
      const no = Number(req.query.match); if (!Number.isInteger(no) || no < 1 || no > curNo(req.params.id)) return err(res, 400, 'invalid_match', 'match must be the number of a match that has started');
      return res.json({ balls: [no * 2 - 1, no * 2].flatMap((i) => store.ballsOfInnings(req.params.id, i)), lastSeq: store.lastSeq(req.params.id) });
    }
    const since = Number(req.query.since ?? 0);
    if (!Number.isSafeInteger(since) || since < 0) return err(res, 400, 'invalid_since', 'since must be a non-negative integer');
    const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 100000, 1), 100000);
    // The whole history is many megabytes. Anyone may read it, but not again and again.
    const wait = Math.min(limit, store.lastSeq(req.params.id) - since) > 5000 ? window(bigReads, req.from, 10, 60000) : 0;
    if (wait) return res.set('retry-after', String(wait)) && err(res, 429, 'rate_limited', `Too many full downloads. Try again in ${wait}s, or ask for fewer balls`);
    if (pool && Math.min(limit, store.lastSeq(req.params.id) - since) > 500) { // read on another thread, so the live ball never waits for it
      const body = await pool.balls(req.params.id, since, limit).catch((e) => { console.error('the pool could not read:', e.message); }); if (body) return res.type('json').end(body);
    }
    res.json({ balls: store.ballsSince(req.params.id, since, limit), lastSeq: store.lastSeq(req.params.id) });
  }));

  app.post('/api/matches/:id/predictions', withMatch, auth.required, (req, res) => {
    const { innings, over, bucket } = req.body ?? {}; if (window(guessHits, `p:${req.user.id}`, 60, 60000)) return err(res, 429, 'rate_limited', 'Too many predictions. Try again in a minute');
    if (!Number.isInteger(innings) || innings < 1 || !Number.isInteger(over) || over < 0 || !BUCKETS.includes(bucket)) return err(res, 400, 'invalid_prediction', `innings and over must be integers; bucket one of ${BUCKETS.join(', ')}`);
    const r = store.createPrediction(req.params.id, req.user.id, innings, over, bucket);
    if (r.error === 'locked') return err(res, 409, 'locked', 'That over has already started');
    if (r.error === 'duplicate') return err(res, 409, 'duplicate', 'You already predicted this over');
    if (r.error === 'not_open') return err(res, 400, 'not_open', 'Predictions are not open for that over yet');
    res.status(201).json({ prediction: r.ok });
  });
  app.get('/api/matches/:id/predictions/me', withMatch, auth.required, (req, res) => res.json({ predictions: store.myPredictions(req.params.id, req.user.id) }));
  app.get('/api/matches/:id/leaderboard', withMatch, (req, res) => { const leaderboard = store.leaderboard(req.params.id); res.json({ leaderboard, entries: leaderboard }); });

  app.get('/api/matches/:id/chat', withMatch, (req, res) => res.json({ messages: store.recentChat(req.params.id) }));
  app.post('/api/matches/:id/chat', withMatch, auth.required, later(async (req, res) => {
    const text = str(req.body?.text).trim();
    if (!text || text.length > 280) return err(res, 400, 'invalid_text', 'Message must be 1–280 characters');
    const wait = store.hit(`chat:${req.user.id}`, 5, 10000);
    if (wait) return res.set('retry-after', String(wait)) && err(res, 429, 'rate_limited', `Slow down — try again in ${wait}s`);
    if (content.isMuted(req.user.id)) return err(res, 403, 'muted', 'You cannot send messages in the chat');
    const verdict = await ai.moderate(text);
    if (verdict.blocked) return err(res, 422, 'blocked', 'Message blocked by moderation');
    if (!store.userById(req.user.id)) return err(res, 401, 'unauthorized', 'Sign in required'); // removed while the message was being checked
    const message = store.addChat(req.params.id, req.user, text);
    hub.publish(req.params.id, message);
    res.status(201).json({ message });
  }));

  app.post('/api/matches/:id/ask', withMatch, auth.optional, later(async (req, res) => {
    const question = str(req.body?.question).trim();
    if (!question || question.length > 300) return err(res, 400, 'invalid_question', 'Ask a question of 1–300 characters');
    if (window(askHits, req.user?.id ?? req.from, 20, 60000)) return err(res, 429, 'rate_limited', 'Too many questions');
    const r = await ai.ask(req.params.id, question, () => !window(askAiHits, req.user?.id ?? req.from, 20, HOUR)); // most answers need no AI
    res.json({ answer: r.answer, grounded: r.grounded, source: r.source });
  }));

  app.get('/api/matches/:id/summary', withMatch, (req, res) => {
    const innings = Number(req.query.innings ?? store.getState(req.params.id).innings - 1);
    const s = store.getSummary(req.params.id, innings);
    return s ? res.json(s) : err(res, 404, 'no_summary', 'No summary for that innings yet');
  });

  app.post('/api/matches/:id/simulate', withMatch, auth.admin, (req, res) => {
    const n = Math.min(Math.max(Number.parseInt(req.body?.balls ?? 1, 10) || 1, 1), 60);
    res.json({ balls: Array.from({ length: n }, () => sim.bowl().ball) });
  });

  /* ---- the admin panel at /admin. It has its own sign-in; see auth.panel ---- */
  const ADMIN_TRIES = 5, ADMIN_ALL = 30, ADMIN_HOURS = 4;
  const today = () => new Date().toISOString().slice(0, 10), wrongToday = () => { const [d, n] = (store.getMeta('admin_wrong') ?? '').split(':'); return d === today() ? Number(n) : 0; }, wrongAdmin = () => store.setMeta('admin_wrong', `${today()}:${wrongToday() + 1}`);
  const adminHomes = () => JSON.parse(store.getMeta('admin_homes') ?? '[]'); // where the admin has signed in from, scrambled, so a restart remembers it
  const adminCookie = (req, value, age) => `kb_admin=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  app.post('/api/admin/login', later(async (req, res) => {
    // counted per address, not per email, so a stranger guessing cannot lock the real admin out
    const now = Date.now(), fails = (adminFails.get(req.from) ?? []).filter((t) => now - t < LOCK_MS);
    if (fails.length >= ADMIN_TRIES) { const wait = Math.ceil((fails[0] + LOCK_MS - now) / 1000); return res.set('retry-after', String(wait)) && err(res, 429, 'locked', `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} min`); }
    // guesses spread over many addresses: a new address has to wait, one the admin used before does not
    const home = privacy.blind(`admin-home|${req.from}`), all = (adminFails.get('all') ?? []).filter((t) => now - t < LOCK_MS);
    if (all.length >= ADMIN_ALL && !adminHomes().includes(home)) { const wait = Math.ceil((all[0] + LOCK_MS - now) / 1000); return res.set('retry-after', String(wait)) && err(res, 429, 'locked', `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} min`); }
    adminFails.set('all', [...all, now]);
    const { email, password } = credentials(req.body), u = store.userByEmail(email), admin = u?.role === 'admin' ? u : null;
    const ok = await guess(adminFails, req.from, fails, async () => password.length <= 128 && (await verifyPassword(password, admin ? admin.pass_hash : DUMMY_HASH)) && !!admin);
    if (!ok) { wrongAdmin(); return err(res, 401, 'bad_credentials', 'Wrong email or password'); }
    if (admin.twoFactor) { if (!str(req.body?.code)) return err(res, 401, 'code_needed', 'Type the code from your authenticator app'); if (!codeOk(admin, req.body.code, res)) { wrongAdmin(); return; } }
    adminFails.get('all')?.pop(); if (!adminHomes().includes(home)) store.setMeta('admin_homes', JSON.stringify([home, ...adminHomes()].slice(0, 10))); noted('Signed in to the admin panel');
    if (isWeak(admin.pass_hash)) store.rehash(admin.id, await hashPassword(password));
    const token = signToken({ panel: true, sub: admin.id, v: admin.tokenV, g: Number(store.getMeta('admin_gen') ?? 0) }, secret, ADMIN_HOURS * 3600);
    res.set('set-cookie', adminCookie(req, token, ADMIN_HOURS * 3600)).json({ ok: true });
  }));
  /** What was changed in the panel, newest first. No email, phone or member name goes in. */
  const noteList = () => JSON.parse(store.getMeta('admin_log') ?? '[]'), noted = (text) => store.setMeta('admin_log', JSON.stringify([{ ts: Date.now(), text }, ...noteList()].slice(0, 60)));
  app.use('/api/admin', auth.panel); // everything below needs the panel session
  app.post('/api/admin/logout', (req, res) => { noted('Signed out on every device'); store.setMeta('admin_gen', Number(store.getMeta('admin_gen') ?? 0) + 1); res.set('set-cookie', adminCookie(req, '', 0)).sendStatus(204); });
  twoFactor('/api/admin', (_req, res, _u, codes) => { noted('Turned two-factor sign-in on'); res.json({ codes }); });
  app.get('/api/admin/health', (_req, res) => { const h = look(), m = process.memoryUsage(); res.json({ status: verdict(h.checks), ...h, memoryMb: Math.round(m.rss / 1048576), delayMs: Math.round(delay.percentile(99) / 1e6), fans: hub.size, alerts: push.status(), pool: pool?.status() ?? null, cache: cache.status(), copy: process.env.KB_COPY ?? null, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null, limits }); });
  app.get('/api/admin/errors', (_req, res) => res.json({ errors: errors.list() }));
  app.delete('/api/admin/errors/:errorId', (req, res) => (errors.remove(req.params.errorId) ? res.json({ ok: true }) : err(res, 404, 'not_found', 'That one is already gone')));
  app.delete('/api/admin/errors', (_req, res) => { errors.clear(); noted('Cleared the error list'); res.json({ ok: true }); });
  app.put('/api/admin/members/:userId/early', (req, res) => { const u = store.userById(Number(req.params.userId)); if (!u) return err(res, 404, 'not_found', 'That member is already gone'); if (typeof req.body?.on !== 'boolean') return err(res, 400, 'invalid', 'Send on as true or false'); content.early(u.id, req.body.on); noted(req.body.on ? 'Let a fan see new features first' : 'Stopped showing a fan new features first'); res.json({ early: req.body.on }); });
  const AHEAD = 20, brief = (no) => { const f = fixtureOf(no); return { matchNo: no, competition: f.competition, venue: `${f.venue.name}, ${f.venue.city}`, teams: f.teams.map(({ name, short, logo }) => ({ name, short, logo })), added: !!f.added, booked: store.bookedFor('demo', no) }; };
  app.get('/api/admin/overview', (_req, res) => {
    const cur = curNo('demo'), st = store.getState('demo'), sb = scoreboard(store.ballsOfInnings('demo', st.innings)), day = new Date().setHours(0, 0, 0, 0);
    res.json({ content: content.open(), seasons: season, twoFactor: store.userById(_req.user.id).twoFactor, twoFactorOpen, faults: errors.list().length, uptimeSec: Math.round(process.uptime()), lastSeq: store.lastSeq('demo'), fansOnline: hub.rooms.get('demo')?.size ?? 0, wrongTries: wrongToday(),
      counts: { ...store.adminCounts(), joinedToday: store.joinedSince(day), joinedWeek: store.joinedSince(Date.now() - 7 * 86400000) },
      ai: llm?.status?.() ?? [], voice: !!process.env.SARVAM_API_KEY, backup: !!(process.env.BACKUP_REDIS_URL && process.env.DATA_KEY),
      log: noteList().slice(0, 30), live: { ...brief(cur), run: content.run(), score: `${battingTeam(st.innings).name} ${sb.runs}/${sb.wickets} (${sb.overs})` }, upcoming: Array.from({ length: AHEAD }, (_, i) => brief(cur + 1 + i)), chat: store.recentChat('demo', 30).reverse().map(({ id, name, text, ts }) => ({ id, name, text, ts })) });
  });
  let aiChecked = 0;
  app.post('/api/admin/ai/check', later(async (_req, res) => {
    if (!llm?.check) return err(res, 409, 'no_ai', 'No AI key is set');
    if (Date.now() - aiChecked < 60_000) return err(res, 429, 'rate_limited', 'Just checked. Try again in a minute');
    aiChecked = Date.now(); await llm.check(); res.json({ ai: llm.status() });
  }));
  app.post('/api/admin/bowl', (req, res) => { const n = Math.min(Math.max(Number.parseInt(req.body?.balls ?? 1, 10) || 1, 1), 60); for (let i = 0; i < n; i++) sim.bowl(); noted(`Bowled ${n} ${n === 1 ? 'ball' : 'balls'} by hand`); res.json({ bowled: n }); });
  const changed = () => { refresh(); forget(); hub.publish('demo', { type: 'fixtures', matchId: 'demo', seasons: season, content: content.open() }); };
  const versus = (no) => fixtureOf(no).teams.map((t) => t.name).join(' v ');
  app.put('/api/admin/matches/:no', (req, res) => {
    const { home, away, venue } = req.body ?? {}, no = Number(req.params.no), cur = curNo('demo');
    if (!Number.isInteger(no) || no <= cur || no > cur + AHEAD) return err(res, 409, 'started', 'Only a match that has not started can be changed');
    if (typeof home !== 'string' || typeof away !== 'string' || home === away || !seriesFor(home, away)) return err(res, 400, 'invalid_teams', 'Choose two different teams from the same competition');
    if (!VENUES.some((v) => v.name === venue)) return err(res, 400, 'invalid_venue', 'Choose a ground from the list');
    const was = versus(no), { cancelled } = swapMatch(store, no, { home, away, venue }); changed(); noted(`Changed match ${no}: ${was} is now ${versus(no)}`); res.json({ match: brief(no), cancelled });
  });
  app.post('/api/admin/matches', (req, res) => {
    const { home, away, venue, at, series } = req.body ?? {}, cur = curNo('demo'), own = content.load().series.find((s) => s.slug === series);
    if (series !== undefined && !own) return err(res, 400, 'invalid_series', 'Choose a series from the list');
    if (typeof home !== 'string' || typeof away !== 'string' || home === away || !(own ? own.teams.includes(home) && own.teams.includes(away) : seriesFor(home, away))) return err(res, 400, 'invalid_teams', 'Choose two different teams from the same competition');
    if (!VENUES.some((v) => v.name === venue)) return err(res, 400, 'invalid_venue', 'Choose a ground from the list');
    if (!Number.isInteger(at) || at <= cur || at > cur + AHEAD) return err(res, 400, 'invalid_place', 'That match has already started. Choose a later place');
    addMatch(store, { at, home, away, venue, series }); changed(); noted(`Added the match ${versus(at)}`); res.status(201).json({ match: brief(at) });
  });
  app.delete('/api/admin/matches/:no', (req, res) => {
    const no = Number(req.params.no), cur = curNo('demo');
    if (!Number.isInteger(no) || no <= cur || no > cur + AHEAD) return err(res, 409, 'started', 'Only a match that has not started can be removed');
    const was = versus(no), { cancelled } = cutMatch(store, no); changed(); noted(`Removed the match ${was}`); res.json({ removed: no, cancelled });
  });
  app.delete('/api/admin/chat/:chatId', (req, res) => {
    const id = Number(req.params.chatId); if (!store.deleteChat('demo', id)) return err(res, 404, 'not_found', 'That message is already gone');
    store.touch(); noted('Removed a chat message'); hub.publish('demo', { type: 'chat_removed', matchId: 'demo', id }); res.json({ removed: id });
  });
  const setChat = (res, id, on) => {
    const u = Number.isInteger(id) ? store.userById(id) : null; if (!u) return err(res, 404, 'not_found', 'That member is already gone'); if (u.role === 'admin') return err(res, 409, 'admin', 'The admin account can always chat');
    content.mute(id, !on); noted(on ? 'Let a fan chat again' : 'Stopped a fan from chatting'); res.json({ muted: !on });
  };
  app.post('/api/admin/chat/:chatId/mute', (req, res) => { const by = store.chatBy('demo', Number(req.params.chatId)); return by === null ? err(res, 404, 'not_found', 'That message is already gone') : setChat(res, by, false); });
  app.put('/api/admin/members/:userId/chat', (req, res) => (typeof req.body?.on === 'boolean' ? setChat(res, Number(req.params.userId), req.body.on) : err(res, 400, 'invalid', 'Send on as true or false')));
  app.get('/api/admin/tickets', (_req, res) => { const rows = store.bookings('demo', curNo('demo')); res.json({ seats: rows.reduce((n, x) => n + x.seats, 0), bookings: rows.reduce((n, x) => n + x.bookings, 0), matches: rows.map((x) => ({ ...brief(x.matchNo), seats: x.seats, bookings: x.bookings, total: x.total, live: x.matchNo === curNo('demo') })) }); }); // totals only: never who booked
  app.delete('/api/admin/tickets/:no', (req, res) => { const no = Number(req.params.no), n = Number.isInteger(no) && no >= curNo('demo') ? store.cancelTickets('demo', no) : 0; if (!n) return err(res, 404, 'not_found', 'No bookings for that match'); store.touch(); noted(`Cancelled the bookings for ${versus(no)}`); res.json({ cancelled: n }); });
  app.get('/api/admin/problems', (_req, res) => res.json({ problems: store.problems() }));
  app.delete('/api/admin/problems/:problemId', (req, res) => { if (!store.removeProblem(req.params.problemId)) return err(res, 404, 'not_found', 'That report is already gone'); noted('Removed a problem report'); res.json({ ok: true }); });
  app.get('/api/admin/members', (req, res) => res.json({ members: store.members({ q: str(req.query.q).slice(0, 50), before: Number(req.query.before) || null }).map((m) => ({ ...m, muted: content.isMuted(m.id), early: content.isEarly(m.id) })) })); // names only: never an email or a phone number
  app.delete('/api/admin/members/:userId', (req, res) => {
    const id = Number(req.params.userId), u = Number.isInteger(id) ? store.userById(id) : null; if (!u) return err(res, 404, 'not_found', 'That member is already gone');
    if (!forgetFan(id)) return err(res, 409, 'admin', 'The admin account cannot be removed');
    noted('Removed a member'); res.json({ removed: id });
  });
  /* the rest of what the admin can change. `edit` turns a refused value into a plain answer */
  const edit = (fn) => async (req, res, next) => { try { await fn(req, res, req.body ?? {}); } catch (e) { if (!e.status) return next(e); err(res, e.status, e.code, e.message); } };
  const none = (what) => { throw Object.assign(new Error(what), { status: 404, code: 'not_found' }); };
  const resync = () => { if (o.calendar) season = seasons(); };
  app.get('/api/admin/series', (_req, res) => res.json({ series: content.seriesList(clock()) }));
  /** The rotation changes about twenty matches from now, because tickets are already sold for the ones before. So a series that is on gets its first matches put in between. */
  const bringIn = (s) => { if (!seriesOn(clock()).some((x) => x.slug === s.slug)) return; const cur = curNo('demo'); seasonFixtures([s.slug]).slice(0, 3).forEach((f, i) => addMatch(store, { at: cur + 2 + i * 2, home: f.teams[0].slug, away: f.teams[1].slug, venue: f.venue.name, series: s.slug })); };
  app.post('/api/admin/series', edit((req, res, b) => { const s = content.addSeries(b, clock()); resync(); bringIn(s); changed(); noted(`Added the series ${s.name}`); res.status(201).json({ series: { slug: s.slug, name: s.name } }); }));
  app.delete('/api/admin/series/:slug', edit((req, res) => {
    const slug = req.params.slug; content.seriesOff(slug, true, clock()); resync(); let removed = 0, cancelled = 0;
    for (let go = 0; go < 60; go++) { const cur = curNo('demo'), no = Array.from({ length: AHEAD }, (_, i) => cur + 1 + i).find((n) => seriesOf(n).slug === slug); if (!no) break; cancelled += cutMatch(store, no).cancelled; removed++; }
    changed(); noted(`Took off the series ${seriesBySlug(slug)?.name ?? slug}`); res.json({ removed, cancelled });
  }));
  app.post('/api/admin/series/:slug/back', edit((req, res) => { content.seriesOff(req.params.slug, false, clock()); resync(); changed(); noted(`Put back the series ${seriesBySlug(req.params.slug)?.name ?? req.params.slug}`); res.json({ ok: true }); }));
  app.post('/api/admin/squads/:slug/players', edit((req, res, b) => { const t = content.addPlayer(req.params.slug, b); changed(); noted(`Added ${String(b.name).trim()} to ${t.name}`); res.status(201).json({ squad: squadOf(t) }); }));
  app.put('/api/admin/squads/:slug/players/:name', edit((req, res, b) => { const t = content.editPlayer(req.params.slug, req.params.name, b); changed(); noted(`Changed the player ${req.params.name}${b.name === req.params.name ? '' : ` to ${String(b.name).trim()}`}`); res.json({ squad: squadOf(t) }); }));
  app.delete('/api/admin/squads/:slug/players/:name', edit((req, res) => { const instead = content.cutPlayer(req.params.slug, req.params.name); changed(); noted(`Removed the player ${req.params.name}`); res.json({ instead }); }));
  app.get('/api/admin/news', (_req, res) => { const { news, hiddenNews } = content.load(); res.json({ posts: news, auto: autoNews().filter((a) => a.kind !== 'live').map(({ id, tag, title, summary }) => ({ id, tag, title, summary, hidden: hiddenNews.includes(id) })) }); });
  app.post('/api/admin/news', edit((req, res, b) => { const post = content.addNews(b, Date.now()); changed(); noted(`Published the story “${post.title}”`); res.status(201).json({ post }); }));
  app.put('/api/admin/news/:newsId', edit((req, res, b) => { content.editNews(req.params.newsId, b); changed(); noted(`Changed the story “${String(b.title).trim()}”`); res.json({ ok: true }); }));
  app.put('/api/admin/news/:newsId/hide', edit((req, res, b) => { content.hideNews(req.params.newsId, b.hidden); changed(); noted(b.hidden ? 'Hid an automatic story' : 'Showed an automatic story again'); res.json({ ok: true }); }));
  app.delete('/api/admin/news/:newsId', edit((req, res) => { content.cutNews(req.params.newsId); changed(); noted('Removed a story'); res.json({ ok: true }); }));
  app.get('/api/admin/predictions', (_req, res) => { // totals, and the same names and points everyone sees on the leaderboard
    const m = view('demo'), over = (innings, no) => ({ matchNo: Math.ceil(innings / 2), innings, over: no, team: battingTeam(innings).name, counts: { ...Object.fromEntries(BUCKETS.map((k) => [k, 0])), ...store.picks('demo', innings, no) } });
    res.json({ open: m.nextOver === null ? null : over(m.innings, m.nextOver), recent: store.scoredOvers('demo', 10).map((x) => ({ ...over(x.innings, x.over), runs: x.runs, actual: bucketOf(x.runs) })), top: store.leaderboard('demo', 10).map(({ name, points, predictions }) => ({ name, points, predictions })) });
  });
  const LISTS = ['teams', 'batting', 'bowling', 'allRounders'], withList = (req) => { const { side: g, kind: k } = req.params, f = req.query.format ?? 't20i'; if (!Object.hasOwn(FORMATS, g) || !LISTS.includes(k) || !FORMATS[g].includes(f)) none('Unknown ranking'); return [g, k, f]; };
  app.get('/api/admin/rankings/:side/:kind', edit((req, res) => { const [g, k, f] = withList(req); res.json({ list: ranks()[g][f][k].slice(0, 50) }); }));
  app.put('/api/admin/rankings/:side/:kind', edit((req, res, b) => {
    const [g, k, f] = withList(req);
    if (!ranks()[g][f][k].some((x) => x.name === b.name)) return err(res, 400, 'invalid_name', k === 'teams' ? 'Choose a team from the list' : 'Choose a player from the list');
    content.setRank(rankKey(g, k, f), b.name, b.rating); changed(); noted(`${b.rating === null ? 'Put back the ranking points of' : 'Set the ranking points of'} ${b.name}`); res.json({ list: ranks()[g][f][k].slice(0, 50) });
  }));
  const withReport = (req) => { const no = Number(req.params.no), kind = req.params.kind; if (!Number.isInteger(no) || no < 1 || no >= curNo('demo') || !resultNo('demo', no)) none('That match has no report'); if (kind !== 'recap' && !Object.hasOwn(LANGS, kind)) none('Unknown report'); return [no, kind]; };
  const report = async (no, kind, wait) => { const own = content.report(no, kind); if (own) return { text: own, by: 'you' }; const r = kind === 'recap' ? await stories('demo', no, wait) : await recaps.text('demo', no, kind); return { text: r.text, by: r.source === 'ai' ? 'ai' : 'built-in' }; };
  app.get('/api/admin/reports', (_req, res) => res.json({ voice: recaps.hasVoice, votes: Object.fromEntries(Object.keys(LANGS).map((l) => [l, { up: Number(store.getMeta(`recapvote:${l}:up`) ?? 0), down: Number(store.getMeta(`recapvote:${l}:down`) ?? 0) }])), reports: resultsOf('demo', 20).map((r) => ({ matchNo: r.matchNo, competition: r.competition, result: r.result, teams: r.teams.map(({ name }) => { const t = TEAMS.find((x) => x.name === name); return { name, short: t?.short, logo: t?.logo }; }), by: content.report(r.matchNo, 'recap') ? 'you' : stories.kept('demo', r.matchNo) ? 'ai' : 'built-in' })) }));
  app.get('/api/admin/reports/:no/:kind', edit(async (req, res) => res.json(await report(...withReport(req)))));
  app.put('/api/admin/reports/:no/:kind', edit((req, res, b) => { const [no, kind] = withReport(req); content.setReport(no, kind, b.text ?? ''); noted(`Wrote the report of ${versus(no)}`); res.json({ ok: true }); }));
  app.post('/api/admin/reports/:no/:kind/again', edit(async (req, res) => { const [no, kind] = withReport(req); content.setReport(no, kind, null); noted(`Had the report of ${versus(no)} written again`); if (kind === 'recap') stories.forget('demo', no); else recaps.forget('demo', no, kind); res.json(await report(no, kind, 25_000)); }));
  app.put('/api/admin/sections/:key', edit((req, res, b) => { content.setSection(req.params.key, b.on, b.percent); changed(); noted(`${b.on ? 'Showed' : 'Hid'} ${SECTIONS[req.params.key].name}${b.on && b.percent < 100 ? ` for ${b.percent}% of fans` : ''}`); res.json({ ok: true }); }));
  app.put('/api/admin/theme', edit((req, res, b) => { const theme = content.setTheme(b); changed(); noted('Changed the theme'); res.json({ theme }); }));
  app.put('/api/admin/notice', edit((req, res, b) => { content.setNotice(b, Date.now()); changed(); noted('Put up a notice'); res.json({ ok: true }); }));
  app.put('/api/admin/welcome', edit((req, res, b) => { content.setWelcome(b); changed(); noted('Changed the welcome screen'); res.json({ ok: true }); }));
  app.put('/api/admin/live', edit((req, res, b) => { const was = content.run(); content.setLive(b); changed(); noted(b.paused !== was.paused ? (b.paused ? 'Paused the live match' : 'Started the live match again') : `Set the match speed to ${b.speed}`); res.json({ ok: true }); }));
  for (const [k, said] of [['theme', 'Put back the usual theme'], ['notice', 'Took down the notice'], ['welcome', 'Put back the usual welcome screen']]) app.delete(`/api/admin/${k}`, edit((req, res) => { content.clear(k); changed(); noted(said); res.json({ ok: true }); }));

  /** The admin's colours, as a small stylesheet the app loads after its own. Everything in it was checked when it was saved. */
  app.get('/look.css', (_req, res) => {
    refresh(); const t = content.load().theme, c = t && t.color !== LOOK.color ? shades(t.color) : null;
    const set = [...(c ? [`--m-red:${c.main}`, `--m-red-d:${c.dark}`, `--m-deep:${c.deep}`, `--m-tint:${c.tint}`, `--brand:${c.main}`, `--brand-d:${c.deep}`, `--brand-bg:rgb(${c.rgb} / .12)`, `--brand-rgb:${c.rgb}`] : []), ...(t ? [`--m-page:${LOOK.pages[t.page]}`] : [])];
    res.set('cache-control', 'no-cache').type('text/css').send(set.length ? `:root:root:root:root{${set.join(';')}}` : '/* the usual look */');
  });

  app.get(['/admin', '/admin.html'], (req, res) => res.set({ 'set-cookie': adminCookie(req, '', 0), 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }).sendFile(join(PUBLIC, 'admin.html'), { cacheControl: false }));

  app.get('/api/push/key', (_req, res) => res.json({ key: push.publicKey }));
  app.get('/api/push/latest', (_req, res) => res.set('cache-control', 'no-store').json({ alert: push.latest() }));
  app.post('/api/push/subscribe', (req, res) => {
    if (window(pushHits, req.from, 20, 60000)) return err(res, 429, 'rate_limited', 'Too many requests');
    const { endpoint, wk, start, keys, only } = req.body ?? {};
    if (typeof endpoint !== 'string' || !allowedEndpoint(endpoint)) return err(res, 400, 'invalid_endpoint', 'Not a browser push address');
    if ((keys != null && !goodKeys(keys)) || (only != null && !goodList(only))) return err(res, 400, 'invalid_subscription', 'That subscription is not complete');
    if (push.ended(endpoint)) return err(res, 410, 'ended', 'That subscription has ended. Make a new one');
    return push.subscribe(endpoint, { wk, start, keys, only }) ? res.status(201).json({ subscribed: true }) : err(res, 503, 'full', 'Alerts are full right now');
  });
  app.post('/api/push/test', later(async (req, res) => {
    if (window(pushHits, `t:${req.from}`, 6, 60000)) return err(res, 429, 'rate_limited', 'Too many tests. Try again in a minute');
    const status = await push.test(str(req.body?.endpoint)); if (status === null) return err(res, 404, 'not_found', 'Turn notifications on first');
    if (status === 404 || status === 410) return err(res, 410, 'ended', 'That subscription has ended. Make a new one');
    return status >= 200 && status < 300 ? res.json({ sent: true }) : err(res, 502, 'not_sent', 'The alert service did not take it. Try again soon');
  }));
  app.post('/api/push/unsubscribe', (req, res) => { push.unsubscribe(str(req.body?.endpoint)); res.sendStatus(204); });

  app.use('/api', (_req, res) => err(res, 404, 'not_found', 'No such endpoint'));
  if (cdn) {
    const read = (f) => readFileSync(join(PUBLIC, f), 'utf8'), send = (type, text) => (_req, res) => res.set('cache-control', 'public, max-age=0').type(type).send(text);
    app.get(['/', '/index.html'], send('html', read('index.html').replace(/(src|href|poster)="(\/(?:[\w-]+\.webp|fonts\/[\w-]+\.woff2))"/g, `$1="${cdn}$2"`).replace('<link rel="manifest"', `<meta name="cdn" content="${cdn}">\n<link rel="preconnect" href="${new URL(cdn).origin}" crossorigin>\n<link rel="manifest"`)));
    app.get('/fonts.css', send('css', read('fonts.css').replace(/src:url\((\/fonts\/[\w-]+\.woff2)\) format\("woff2"\)/g, `src:url(${cdn}$1) format("woff2"),url($1) format("woff2")`)));
  }
  app.use(express.static(PUBLIC, { extensions: ['html'], setHeaders: (r, p) => { if (/admin\.html$/i.test(p)) r.set({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }); else if (p.endsWith('sw.js')) r.set('cache-control', 'no-cache'); else if (p.endsWith('.woff2')) r.set('cache-control', 'public, max-age=31536000, immutable'); } }));
  app.use((e, req, res, next) => (res.headersSent ? next(e) : e.type === 'entity.parse.failed' ? err(res, 400, 'bad_json', 'Invalid JSON') : e.type === 'entity.too.large' ? err(res, 413, 'too_large', 'Request body is too large') : e.status >= 400 && e.status < 500 ? err(res, e.status, 'bad_request', 'The request could not be read') : (console.error(e), errors.add({ where: 'server', message: e?.message ?? e, stack: e?.stack, page: `${req.method} ${req.route?.path ?? req.path}` }), err(res, 500, 'internal', 'Something went wrong'))));

  await hub.initRedis();
  return {
    app, server, store, pool, cache, health, hub, sim, ai, hold,
    /** From here on everything the server writes down as an error is in the admin's list too. */
    errors: { ...errors, watch: () => { const say = console.error; console.error = (...a) => { say(...a); const e = a.find((x) => x instanceof Error); errors.add({ where: 'server', message: a.map((x) => (x instanceof Error ? x.message : String(x))).join(' '), stack: e?.stack }); }; } },
    sendAway: () => hub.sendAway(),
    listen: (port, host = '0.0.0.0') => new Promise((r, no) => { server.once('error', no); server.listen(port, host, () => { server.off('error', no); r(); }); }),
    start: () => { if (o.autosim !== false) sim.start(); },
    close: async () => { clearInterval(sweep); clearInterval(seasonTimer); sim.stop(); await hub.close(); onContent.splice(onContent.indexOf(unkeep), 1); const cut = setTimeout(() => server.closeAllConnections(), 2000); await new Promise((r) => server.close(r)); clearTimeout(cut); delay.disable(); cache.close(); await pool?.close(); store.close(); },
  };
}
