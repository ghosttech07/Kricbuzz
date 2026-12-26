import { scrypt as scryptCb, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const work = promisify(scryptCb); // worked out off the main thread, two at a time: many sign-ins at once must not hold up the live score
let going = 0; const line = [];
async function scrypt(...args) {
  if (going >= 2) await new Promise((r) => { line.push(r); }); else going++; // the one who finishes hands its place on
  try { return await work(...args); } finally { const next = line.shift(); if (next) next(); else going--; }
}
const COST = { N: 16384, r: 8, p: 5 }; // the strength OWASP advises for scrypt with 16 MB of memory
export const hashPassword = async (pw) => { const salt = randomBytes(16); return `p5:${salt.toString('hex')}:${(await scrypt(pw, salt, 64, COST)).toString('hex')}`; };
/** Passwords saved before the strength was raised have no "p5:" in front. They still work, and are saved again at the next sign-in. */
export const isWeak = (stored) => /^[0-9a-f]+:/.test(String(stored));
export async function verifyPassword(pw, stored) {
  const weak = isWeak(stored), [salt, hash] = String(stored).replace(/^p5:/, '').split(':'); if (!salt || !hash) return false;
  const s = Buffer.from(salt, 'hex'), a = await scrypt(pw, s, 64, weak ? { ...COST, p: 1 } : COST), b = Buffer.from(hash, 'hex');
  if (weak) await scrypt(pw, s, 64, { ...COST, p: COST.p - 1 }); // the same time as a new one, so the wait tells a stranger nothing
  return a.length === b.length && timingSafeEqual(a, b);
}

const b64 = (b) => Buffer.from(b).toString('base64url');
const WEEK = 7 * 86400;
export function signToken(payload, secret, ttlSec = WEEK) {
  const body = b64(JSON.stringify({ ...payload, iat: Date.now(), exp: Math.floor(Date.now() / 1000) + ttlSec }));
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
export function verifyToken(token, secret) {
  const [body, sig] = String(token).split('.'); if (!body || !sig) return null;
  const good = createHmac('sha256', secret).update(body).digest('base64url');
  if (sig.length !== good.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() / 1000 ? p : null; } catch { return null; }
}

/** Express middleware factory. Role is always re-read from the DB, never trusted from the token. */
export function authMiddleware(store, secret) {
  const load = (req) => {
    /* The app's own page keeps its session in a cookie no script can read. It counts only with a header that no other site can send. */
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '') ?? (req.headers['x-krikbuzz'] === '1' ? /(?:^|;\s*)kb_fan=([^;]+)/.exec(req.headers.cookie ?? '') : null); if (!m) return null;
    const p = verifyToken(m[1], secret), u = p && store.userById(p.sub);
    if (u && (p.iat ?? (p.exp - WEEK + 1) * 1000) < u.createdAt) return null; // made before this account was: it belonged to one that is gone
    return u && !p.panel && !p.step && (p.v ?? 0) === u.tokenV ? u : null; // changing the password raises tokenV, which ends older sessions
  };
  /* The admin panel has a session of its own: a cookie scripts cannot read, only sent to /api/admin. No other token opens the panel, and this one opens nothing else. */
  const panel = (req) => {
    const c = /(?:^|;\s*)kb_admin=([^;]+)/.exec(req.headers.cookie ?? ''), p = c && verifyToken(c[1], secret), u = p?.panel && store.userById(p.sub);
    return u && u.role === 'admin' && p.v === u.tokenV && p.g === Number(store.getMeta('admin_gen') ?? 0) && req.headers['x-admin-panel'] === '1' ? u : null; // other sites cannot send that header
  };
  const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } });
  return {
    // each one also says whose request this is, and from there on the database keeps to that person's rows
    panel: (req, res, next) => { req.user = panel(req); return req.user ? store.asServer(next) : fail(res, 401, 'unauthorized', 'Admin sign-in required'); },
    optional: (req, _res, next) => { req.user = load(req); return req.user ? store.asFan(req.user.id, next) : next(); },
    required: (req, res, next) => { req.user = load(req); return req.user ? store.asFan(req.user.id, next) : fail(res, 401, 'unauthorized', 'Sign in required'); },
    admin: (req, res, next) => { req.user = load(req); if (!req.user) return fail(res, 401, 'unauthorized', 'Sign in required'); return req.user.role === 'admin' ? store.asServer(next) : fail(res, 403, 'forbidden', 'Admin only'); },
  };
}
