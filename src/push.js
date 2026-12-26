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
const QUIET_MS = 3 * 3600_000; // the demo never stops, so a phone whose owner has not opened the app for three hours gets its alerts without a sound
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

  const dead = new Set(), tally = { sent: 0, failed: 0, lastStatus: null, lastAt: null };
  /** Sends one alert. Gives back what the push service answered, or 0 when it could not be reached. */
  async function send({ endpoint, p256dh, auth }, alert) {
    const kind = alert.test ? 'test' : alert.kind; let status = 0;
    for (const pause of [0, 1000]) { // the push service gets a second try
      if (pause) await new Promise((r) => { setTimeout(r, pause); });
      try {
        const body = p256dh ? seal(JSON.stringify({ title: alert.title, body: alert.body, tag: alert.tag, ...(alert.quiet ? { quiet: true } : {}), ...(alert.test ? { test: true } : {}) }), { p256dh, auth }) : undefined;
        // kept for ten minutes for a phone without a signal; the topic makes a newer alert take the place of one still waiting
        const r = await fetchImpl(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body, headers: { ttl: '600', urgency: 'high', topic: `kb-${kind}`, authorization: header(endpoint), ...(body ? { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' } : {}) } });
        status = r.status; if (status < 500) break;
      } catch { status = 0; }
    }
    if (status === 404 || status === 410) { store.pushDelete(endpoint); if (dead.size > 5000) dead.clear(); dead.add(endpoint); }
    tally.lastStatus = status; tally.lastAt = now(); tally[status >= 200 && status < 300 ? 'sent' : 'failed']++;
    return status;
  }

  return {
    publicKey,
    latest: () => last,
    status: () => ({ browsers: store.pushCount(), ...tally }),
    /** The push service said this address has ended. The browser must ask for a new one. */
    ended: (endpoint) => dead.has(endpoint),
    subscribe: (endpoint, { wk = true, start = false, keys = null, only = null } = {}) => store.pushSave(endpoint, !!wk, !!start, keys, only, now()),
    unsubscribe: (endpoint) => store.pushDelete(endpoint),
    /** An alert to one browser, asked for from its own settings page. Null when that browser is not on the list. */
    async test(endpoint) { const to = store.pushOne(endpoint); return to && send(to, { title: 'Test alert', body: 'Wicket alerts will look like this', tag: 'test', test: true }); },
    /** alert: { kind: 'wicket' | 'start', title, body, tag, about }. `about` names the teams and players in the match, for fans who want only those. Never throws and never blocks the feed. */
    async notify({ about = [], ...alert }) {
      last = alert; const t = now(), start = alert.kind === 'start'; // a start comes once a match, so it neither waits for the gap nor holds back the next wicket
      const due = store.pushDue(alert.kind, start ? t : t - minGapMs).filter((x) => !x.only || JSON.parse(x.only).some((n) => about.includes(n)));
      await Promise.all(due.map((x) => { if (!start) store.pushSent(x.endpoint, t); return send(x, { ...alert, quiet: t - x.seen_at > QUIET_MS }); }));
    },
  };
}
