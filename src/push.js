// Web push for alerts while the app is closed. The words are encrypted for the one browser that asked (RFC 8291), so the push service cannot read them.
// A browser that gave no keys gets an empty push, and its service worker asks /api/push/latest what happened.
import { generateKeyPairSync, createPrivateKey, sign, createECDH, createCipheriv, hkdfSync, randomBytes } from 'node:crypto';

const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function allowedEndpoint(url) {
  try {
    const u = new URL(url);
    return String(url).length <= 1000 && u.protocol === 'https:' && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

const b64 = (v) => Buffer.from(v).toString('base64url');
const derive = (key, salt, info, size) => Buffer.from(hkdfSync('sha256', key, salt, info, size));
/** Encrypts a message for one browser. Throws when its keys are not real ones. */
export function seal(text, { p256dh, auth }) {
  const to = Buffer.from(p256dh, 'base64url'), secret = Buffer.from(auth, 'base64url'), me = createECDH('prime256v1'), from = me.generateKeys(), salt = randomBytes(16);
  if (to.length !== 65 || secret.length !== 16) throw new Error('bad keys');
  const key = derive(me.computeSecret(to), secret, Buffer.concat([Buffer.from('WebPush: info\0'), to, from]), 32), c = createCipheriv('aes-128-gcm', derive(key, salt, 'Content-Encoding: aes128gcm\0', 16), derive(key, salt, 'Content-Encoding: nonce\0', 12));
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, from.length]), from, c.update(Buffer.from(text)), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}
export function goodKeys(k) { try { return typeof k.p256dh === 'string' && typeof k.auth === 'string' && k.p256dh.length < 120 && k.auth.length < 40 && !!seal('', k); } catch { return false; } }
/** The teams and players a fan wants alerts about. */
export const goodList = (l) => Array.isArray(l) && l.length <= 120 && l.every((x) => typeof x === 'string' && x.length <= 60);

export function createPush({ store, fetchImpl = globalThis.fetch, now = Date.now, minGapMs = 120_000, contact = 'https://github.com/ghosttech07/Kricbuzz' }) {
  let jwk = JSON.parse(store.getMeta('vapid') ?? 'null');
  if (!jwk) { jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }); store.setMeta('vapid', JSON.stringify(jwk)); }
  const key = createPrivateKey({ key: jwk, format: 'jwk' });
  const publicKey = b64(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]));
  let last = null;

  const header = (endpoint) => {
    const body = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now() / 1000) + 3600, sub: contact }))}`;
    return `vapid t=${body}.${b64(sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }))}, k=${publicKey}`;
  };

  return {
    publicKey,
    latest: () => last,
    subscribe: (endpoint, { wk = true, start = false, keys = null, only = null } = {}) => store.pushSave(endpoint, !!wk, !!start, keys, only),
    unsubscribe: (endpoint) => store.pushDelete(endpoint),
    /** alert: { kind: 'wicket' | 'start', title, body, tag, about }. `about` names the teams and players in the match, for fans who want only those. Never throws and never blocks the feed. */
    async notify({ about = [], ...alert }) {
      last = alert;
      const t = now(), text = JSON.stringify({ title: alert.title, body: alert.body, tag: alert.tag }), due = store.pushDue(alert.kind, t - minGapMs).filter((x) => !x.only || JSON.parse(x.only).some((n) => about.includes(n)));
      await Promise.all(due.map(async ({ endpoint, p256dh, auth }) => {
        store.pushSent(endpoint, t);
        try {
          const body = p256dh ? seal(text, { p256dh, auth }) : undefined;
          const r = await fetchImpl(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body, headers: { ttl: '60', urgency: 'high', authorization: header(endpoint), ...(body ? { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' } : {}) } });
          if (r.status === 404 || r.status === 410) store.pushDelete(endpoint);
        } catch { /* a push service being down is not our problem to retry: the next wicket will do */ }
      }));
    },
  };
}
