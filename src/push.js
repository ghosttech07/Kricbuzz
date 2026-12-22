// Web push for alerts while the app is closed. No payload is sent (so nothing needs encrypting):
// the push only wakes the service worker, which then asks /api/push/latest what happened.
import { generateKeyPairSync, createPrivateKey, sign } from 'node:crypto';

const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function allowedEndpoint(url) {
  try {
    const u = new URL(url);
    return String(url).length <= 1000 && u.protocol === 'https:' && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

const b64 = (v) => Buffer.from(v).toString('base64url');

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
    subscribe: (endpoint, { wk = true, start = false } = {}) => store.pushSave(endpoint, !!wk, !!start),
    unsubscribe: (endpoint) => store.pushDelete(endpoint),
    /** alert: { kind: 'wicket' | 'start', title, body, tag }. Never throws and never blocks the feed. */
    async notify(alert) {
      last = alert;
      const t = now(), due = store.pushDue(alert.kind, t - minGapMs);
      await Promise.all(due.map(async ({ endpoint }) => {
        store.pushSent(endpoint, t);
        try {
          const r = await fetchImpl(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), headers: { ttl: '60', authorization: header(endpoint) } });
          if (r.status === 404 || r.status === 410) store.pushDelete(endpoint);
        } catch { /* a push service being down is not our problem to retry: the next wicket will do */ }
      }));
    },
  };
}
