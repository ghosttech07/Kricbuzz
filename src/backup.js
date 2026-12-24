// Keeps an encrypted copy of the database outside the server, for hosts whose disk is wiped on every deploy.
// On an empty disk the copy is restored first; after that it is refreshed while the app runs and once more on shutdown.
import { createDecipheriv, hkdfSync, randomUUID } from 'node:crypto';
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Worker } from 'node:worker_threads';

const NAME = 'krikbuzz:snapshot', MAX = 9 * 1024 * 1024; // Upstash refuses a request over 10 MB

/** Trimmed, zipped and encrypted on another thread. */
const pack = (workerData) => new Promise((done, no) => {
  const w = new Worker(new URL('./backup-pack.js', import.meta.url), { workerData });
  w.once('message', done); w.once('error', no); w.once('exit', () => no(new Error('packing stopped early')));
});

export function createBackup({ client, key, now = Date.now, idleMs = 60 * 60_000, gapMs = 3 * 60_000, keepBalls = 60_000, max = MAX, waitMs = 15_000, log = console.warn }) {
  const secret = Buffer.from(hkdfSync('sha256', key, 'krikbuzz', 'snapshot', 32));
  let ready = false, savedAt = -Infinity, savedMark = null, busy = null;

  const within = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(no, waitMs, new Error('no answer')); })]).finally(() => clearTimeout(t)); };
  const open = (text) => { const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', secret, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])); };

  const write = async (store) => {
    const mark = store.peopleMark(), file = join(tmpdir(), `kb-${randomUUID()}.db`);
    try {
      store.copyTo(file);
      const text = await pack({ file, secret, keepBalls, max });
      if (text.length > max) { log(`[backup] the database is too big to copy (${Math.round(text.length / 1048576)} MB); keeping the last copy`); return false; }
      await within(client.set(NAME, text));
      savedAt = now(); savedMark = mark; return true;
    } catch (e) { log(`[backup] could not save: ${e.message}`); return false; } finally { rmSync(file, { force: true }); }
  };

  return {
    /** 'local' (disk already has data), 'restored', 'empty' (first ever run) or 'unavailable' (never save over a copy we could not read). */
    async restore(path) {
      if (existsSync(path)) { ready = true; return 'local'; }
      try {
        const text = await within(client.get(NAME));
        if (text) { writeFileSync(`${path}.part`, open(text)); renameSync(`${path}.part`, path); }
        ready = true; return text ? 'restored' : 'empty';
      } catch (e) { log(`[backup] could not read the saved copy (${e.message}); starting fresh and leaving it untouched`); return 'unavailable'; }
    },
    async save(store) { if (!ready) return false; await busy; busy = write(store); try { return await busy; } finally { busy = null; } },
    /** Called every minute. Saves when a fan did something, at most every gapMs so a free store's monthly traffic lasts; otherwise every idleMs for the match itself. */
    async tick(store) { return !busy && ((store.peopleMark() !== savedMark && now() - savedAt >= gapMs) || now() - savedAt >= idleMs) ? this.save(store) : false; },
  };
}

/** BACKUP_REDIS_URL is separate from REDIS_URL on purpose: old and new servers overlap during a deploy and must not share live events. */
export async function backupFromEnv(env = process.env) {
  if (!env.BACKUP_REDIS_URL) return null;
  if (!env.DATA_KEY) { console.warn('[backup] BACKUP_REDIS_URL is set but DATA_KEY is not, so nothing is copied: the copy must be encrypted'); return null; }
  const { createClient } = await import('redis');
  const client = createClient({ url: env.BACKUP_REDIS_URL, disableOfflineQueue: true, socket: { connectTimeout: 5000, reconnectStrategy: (n) => Math.min(n * 500, 5000) } });
  client.on('error', () => {});
  await Promise.race([client.connect().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
  return Object.assign(createBackup({ client, key: env.DATA_KEY }), { close: () => { client.disconnect().catch(() => {}); } });
}
