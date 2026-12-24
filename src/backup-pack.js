// Packs a copy of the database on a thread of its own, so a slow server never holds up a live ball to do it.
import { createCipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

/** Shrinks a copy, never the running database: only the newest whole matches, and without photos if it is still too big. */
function trim(file, keepBalls, photos) {
  const db = new DatabaseSync(file);
  try {
    for (const { id } of db.prepare('SELECT DISTINCT match_id id FROM balls').all()) {
      const at = db.prepare('SELECT innings FROM balls WHERE match_id=? ORDER BY seq DESC LIMIT 1 OFFSET ?').get(id, keepBalls); // the newest innings that no longer fits
      if (at) db.prepare('DELETE FROM balls WHERE match_id=? AND innings<=?').run(id, at.innings % 2 ? at.innings + 1 : at.innings);
    }
    if (!photos) db.exec('DELETE FROM photos');
    db.exec('VACUUM');
  } finally { db.close(); }
}

const { file, secret, keepBalls, max } = workerData;
const seal = (buf) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secret, iv), body = Buffer.concat([c.update(gzipSync(buf)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); };
let text = '';
for (const photos of [true, false]) { trim(file, keepBalls, photos); text = seal(readFileSync(file)); if (text.length <= max) break; }
parentPort.postMessage(text);
