// One connection of the pool: a thread that can only read the database.
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { toBall } from './ball.js';

const db = new DatabaseSync(workerData.file, { readOnly: true }); db.exec('PRAGMA busy_timeout=5000; PRAGMA query_only=1');
const balls = db.prepare('SELECT * FROM balls WHERE match_id=? AND seq>? ORDER BY seq LIMIT ?'), last = db.prepare('SELECT COALESCE(MAX(seq),0) m FROM balls WHERE match_id=?');
const jobs = {
  ping: () => Buffer.from('ok'),
  balls: ({ matchId, since, limit }) => { // the list and the last number are read together, so they always agree
    db.exec('BEGIN');
    try {
      const parts = []; let some = [];
      for (const r of balls.iterate(matchId, since, limit)) { some.push(JSON.stringify(toBall(r))); if (some.length === 1000) { parts.push(Buffer.from(`${parts.length ? ',' : ''}${some.join(',')}`)); some = []; } }
      if (some.length) parts.push(Buffer.from(`${parts.length ? ',' : ''}${some.join(',')}`));
      return Buffer.concat([Buffer.from('{"balls":['), ...parts, Buffer.from(`],"lastSeq":${last.get(matchId).m}}`)]);
    } finally { db.exec('COMMIT'); }
  },
};
parentPort.on('message', ({ id, job }) => {
  try { if (!Object.hasOwn(jobs, job.kind)) throw new Error('Unknown job'); const out = new Uint8Array(jobs[job.kind](job)); parentPort.postMessage({ id, out }, [out.buffer]); }
  catch (e) { parentPort.postMessage({ id, error: e.message }); }
});
