// Answers that are the same for everyone, kept for a moment. First in this server's memory; the slow-changing ones also in Redis, so a second server or
// a restarted one need not work them out again. Redis is a helper only: slow, gone or over its daily share, the answer is worked out as usual.
export function createCache({ redis = null, waitMs = 150, daily = 4000, most = 300, now = Date.now } = {}) {
  const mem = new Map(), n = { hits: 0, misses: 0, shared: 0, redisCalls: 0 }; let day = '', spent = 0;
  const may = () => { const d = new Date(now()).toISOString().slice(0, 10); if (d !== day) { day = d; spent = 0; } if (!redis || spent >= daily) return false; spent++; n.redisCalls++; return true; }; // free Redis plans count every call
  const keep = (k, text, ttl) => { mem.delete(k); mem.set(k, { text, until: now() + ttl * 1000 }); if (mem.size > most) mem.delete(mem.keys().next().value); };
  return {
    async get(k, wide = false) {
      const m = mem.get(k); if (m && m.until > now()) { n.hits++; return m.text; } mem.delete(k);
      if (wide && may()) {
        let t; const text = await Promise.race([Promise.resolve().then(() => redis.get(k)).catch(() => null), new Promise((r) => { t = setTimeout(r, waitMs, null); })]); clearTimeout(t);
        if (typeof text === 'string') { n.shared++; keep(k, text, 30); return text; }
      }
      n.misses++; return null;
    },
    put(k, text, ttl, wide = false) { keep(k, text, ttl); if (wide && text.length < 100_000 && may()) Promise.resolve().then(() => redis.set(k, text, ttl)).catch(() => {}); },
    clear: () => mem.clear(), keys: () => [...mem.keys()], status: () => ({ ...n, kept: mem.size, redis: redis ? (redis.ready?.() === false ? 'down' : 'ok') : 'off' }), close: () => redis?.close?.(),
  };
}

/** Connects in the background: the app never waits for it. */
export async function cacheRedis(url) {
  if (!url) return null;
  const { createClient } = await import('redis');
  const c = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 5000, reconnectStrategy: (n) => Math.min(n * 1000, 30_000) } }); c.on('error', () => {}); c.connect().catch(() => {});
  return { get: (k) => c.get(k), set: (k, v, ttl) => c.set(k, v, { EX: ttl }), ready: () => c.isReady, close: () => c.disconnect().catch(() => {}) };
}
