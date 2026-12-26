// Keeps an encrypted copy of the database outside the server, for hosts whose disk is wiped on every deploy.
// On an empty disk the copy is restored first; after that it is refreshed while the app runs and once more on shutdown.
// Two copies: the whole database now and then, and a small one of what people did since, within seconds of them doing it.
// During an update the new server asks the old one for a last whole copy, and the old one then stands still.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync, gzip } from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const NAME = 'krikbuzz:snapshot', PEOPLE = 'krikbuzz:people', LEAVE = 'krikbuzz:leave', LEFT = 'krikbuzz:left', TAKEN = 'krikbuzz:taken', MAX = 9 * 1024 * 1024; // Upstash refuses a request over 10 MB

/* What people and the admin did. Photos are too big for this and wait for the whole copy; whatever belongs to a ball or a match number stays with the balls it came with. */
const TABLES = ['users', 'used_ids', 'predictions', 'chat', 'tickets', 'push_subs'], META = "key NOT IN ('schedule','history','seasons','ai_lines','pruned','copy_id') AND key NOT GLOB 'state:*' AND key NOT GLOB 'lease:*' AND key NOT GLOB 'toss:*' AND key NOT GLOB 'recap:*' AND key NOT GLOB 'story4:*'";
const readPeople = (db) => Object.fromEntries([...TABLES.map((t) => [t, db.prepare(`SELECT * FROM ${t}`).all()]), ['meta', db.prepare(`SELECT * FROM meta WHERE ${META}`).all()]]);
function writePeople(db, tables) {
  db.exec('BEGIN');
  try {
    for (const t of [...TABLES, 'meta']) {
      if (!tables[t]) continue; // saved by a version that did not have this table yet
      db.exec(`DELETE FROM ${t}${t === 'meta' ? ` WHERE ${META}` : ''}`); const cols = tables[t][0] && Object.keys(tables[t][0]); if (!cols) continue;
      const add = db.prepare(`INSERT INTO ${t}(${cols.map((k) => `"${k}"`)}) VALUES(${cols.map(() => '?')})`); for (const r of tables[t]) add.run(...cols.map((k) => r[k]));
    }
    db.exec('DELETE FROM photos WHERE user_id NOT IN (SELECT id FROM users)'); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** Trimmed, zipped and encrypted on another thread. */
const pack = (workerData) => new Promise((done, no) => {
  const w = new Worker(new URL('./backup-pack.js', import.meta.url), { workerData });
  w.once('message', done); w.once('error', no); w.once('exit', () => no(new Error('packing stopped early')));
});

export function createBackup({ client, bus = null, key, now = Date.now, idleMs = 3 * 60 * 60_000, gapMs = 3 * 60_000, keepBalls = 60_000, max = MAX, waitMs = 15_000, soonMs = 15_000, log = console.warn }) {
  const secret = Buffer.from(hkdfSync('sha256', key, 'krikbuzz', 'snapshot', 32));
  let ready = false, savedAt = -Infinity, savedMark = null, savedPhotos = null, busy = null, copyId = null, peopleAt = -Infinity, peopleSize = 0, still = false, told = !bus;
  const me = randomUUID(), sleep = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });

  const within = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(no, waitMs, new Error('no answer')); })]).finally(() => clearTimeout(t)); };
  const open = (text) => { const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', secret, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])); };

  const write = async (store) => {
    const mark = store.peopleMark(), photos = store.photoMark(), id = randomUUID(), file = join(tmpdir(), `kb-${randomUUID()}.db`);
    try {
      store.setMeta('copy_id', id); store.copyTo(file); // a small copy names the whole copy it belongs to
      const text = await pack({ file, secret, keepBalls, max });
      if (text.length > max) { log(`[backup] the database is too big to copy (${Math.round(text.length / 1048576)} MB); keeping the last copy`); return false; }
      await within(client.set(NAME, text));
      savedAt = now(); savedMark = mark; savedPhotos = photos; copyId = id; if (!told) { told = true; bus.publish(TAKEN, me).catch(() => {}); } return true;
    } catch (e) { log(`[backup] could not save: ${e.message}`); return false; } finally { rmSync(file, { force: true }); }
  };

  const seal = async (text) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secret, iv), body = Buffer.concat([c.update(await promisify(gzip)(text)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); };
  const writeSmall = async (store) => {
    const mark = store.peopleMark();
    try { const text = await seal(JSON.stringify({ copyId, tables: readPeople(store.db) })); if (text.length > max) return false; await within(client.set(PEOPLE, text)); peopleAt = now(); savedMark = mark; peopleSize = text.length; return true; }
    catch (e) { log(`[backup] could not save what people did: ${e.message}`); return false; }
  };
  /** Puts what people did after the whole copy was made on top of it. Only when it belongs to that copy: an older one must not undo anything. */
  const addPeople = async (file) => {
    let db;
    try {
      const text = await within(client.get(PEOPLE)); if (!text) return; const saved = JSON.parse(open(text).toString()); db = new DatabaseSync(file);
      if (saved.copyId && saved.copyId === db.prepare("SELECT value FROM meta WHERE key='copy_id'").get()?.value) writePeople(db, saved.tables);
    } catch (e) { log(`[backup] the newest changes could not be read (${e.message}); using the last whole copy`); } finally { db?.close(); }
  };
  /** Asks a server that is still running for its last copy. Nobody there, or no answer in time: the copy already saved is used. */
  const askToLeave = async () => {
    if (!bus) return;
    try { let done; const left = new Promise((r) => { done = r; }); await within(bus.subscribe(LEFT, (to) => { if (to === me) done(); })); if (await within(bus.publish(LEAVE, me))) await Promise.race([left, sleep(waitMs)]); } catch (e) { log(`[backup] could not ask the old server: ${e.message}`); }
  };
  const run = async (write, store) => { await busy; busy = write(store); try { return await busy; } finally { busy = null; } };

  return {
    /** 'local' (disk already has data), 'restored', 'empty' (first ever run) or 'unavailable' (never save over a copy we could not read). */
    async restore(path) {
      if (existsSync(path)) { ready = true; return 'local'; }
      await askToLeave(); const part = `${path}.part`;
      try {
        const text = await within(client.get(NAME));
        if (text) { writeFileSync(part, open(text)); await addPeople(part); renameSync(part, path); }
        ready = true; return text ? 'restored' : 'empty';
      } catch (e) { log(`[backup] could not read the saved copy (${e.message}); starting fresh and leaving it untouched`); return 'unavailable'; }
    },
    status: () => ({ ready, savedAt: Number.isFinite(savedAt) ? savedAt : null, up: client.isReady !== false }),
    async save(store) { return ready && !still ? run(write, store) : false; },
    /** Called every few seconds. A small copy soon after someone did something, spaced by its size so the free monthly traffic of the store (10 GB) and of the host (5 GB) lasts.
     *  The whole database when a photo changed (at most every gapMs), and every idleMs for the match itself. */
    async tick(store) {
      if (busy || still || !ready) return false; const age = now() - savedAt;
      if (age >= idleMs || (age >= gapMs && store.photoMark() !== savedPhotos)) return run(write, store);
      return copyId && store.peopleMark() !== savedMark && now() - peopleAt >= Math.max(soonMs, peopleSize / 1.2) ? run(writeSmall, store) : false;
    },
    /** Lets the next server take over: stand still, save everything, say so. If it never takes over, this one goes on after `ms`. */
    async handOver({ store, hold, sendAway }, ms = 180_000) {
      if (!bus) return; let timer; const goOnIn = (t) => { clearTimeout(timer); timer = setTimeout(() => { still = false; hold(false); }, t); timer.unref?.(); };
      await bus.subscribe(LEAVE, async (who) => {
        if (who === me || !ready || still) return;
        try { await hold(true); await run(write, store); still = true; goOnIn(ms); await bus.publish(LEFT, who); } catch (e) { still = false; hold(false); log(`[backup] could not hand over: ${e.message}`); }
      });
      await bus.subscribe(TAKEN, (who) => { if (who === me || !still) return; goOnIn(ms * 4); setTimeout(() => sendAway?.(), 20_000).unref(); }); // the host needs a moment to send people to the new server
    },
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
  const ear = client.duplicate({ disableOfflineQueue: false }); ear.on('error', () => {}); ear.connect().catch(() => {}); // listening needs a connection of its own
  const bus = { publish: (ch, m) => client.publish(ch, m), subscribe: (ch, f) => ear.subscribe(ch, f) };
  return Object.assign(createBackup({ client, bus, key: env.DATA_KEY }), { close: () => { client.disconnect().catch(() => {}); ear.disconnect().catch(() => {}); } });
}
