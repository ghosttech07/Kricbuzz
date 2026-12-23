import { scrypt as scryptCb, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb); // worked out off the main thread: many sign-ins at once must not hold up the live score
export const hashPassword = async (pw) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`; };
export async function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':'); if (!salt || !hash) return false;
  const a = await scrypt(pw, Buffer.from(salt, 'hex'), 64), b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

const b64 = (b) => Buffer.from(b).toString('base64url');
export function signToken(payload, secret, ttlSec = 7 * 86400) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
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
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? ''); if (!m) return null;
    const p = verifyToken(m[1], secret), u = p && store.userById(p.sub);
    return u && !p.panel && (p.v ?? 0) === u.tokenV ? u : null; // changing the password raises tokenV, which ends older sessions
  };
  /* The admin panel has a session of its own: a cookie scripts cannot read, only sent to /api/admin. No other token opens the panel, and this one opens nothing else. */
  const panel = (req) => {
    const c = /(?:^|;\s*)kb_admin=([^;]+)/.exec(req.headers.cookie ?? ''), p = c && verifyToken(c[1], secret), u = p?.panel && store.userById(p.sub);
    return u && u.role === 'admin' && p.v === u.tokenV && p.g === Number(store.getMeta('admin_gen') ?? 0) && req.headers['x-admin-panel'] === '1' ? u : null; // other sites cannot send that header
  };
  const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } });
  return {
    panel: (req, res, next) => { req.user = panel(req); return req.user ? next() : fail(res, 401, 'unauthorized', 'Admin sign-in required'); },
    optional: (req, _res, next) => { req.user = load(req); next(); },
    required: (req, res, next) => { req.user = load(req); return req.user ? next() : fail(res, 401, 'unauthorized', 'Sign in required'); },
    admin: (req, res, next) => { req.user = load(req); if (!req.user) return fail(res, 401, 'unauthorized', 'Sign in required'); return req.user.role === 'admin' ? next() : fail(res, 403, 'forbidden', 'Admin only'); },
  };
}
