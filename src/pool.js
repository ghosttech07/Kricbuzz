// A small pool of read-only database connections, each on a thread of its own. A download of the whole history is read and packed there,
// so it never holds up a live ball. Writing stays on the one main connection: SQLite allows a single writer.
import { Worker } from 'node:worker_threads';

export function createPool(file, { size = 2, waitMs = 20_000 } = {}) {
  const seats = Array.from({ length: size }, () => ({ worker: null, waiting: new Map() })); let next = 0, done = 0, failed = 0, closed = false;
  const drop = (seat, why) => { const w = seat.worker; seat.worker = null; for (const p of seat.waiting.values()) { clearTimeout(p.timer); failed++; p.no(new Error(why)); } seat.waiting.clear(); w?.terminate(); };
  const open = (seat) => { // opened when first needed, and again after a failure
    const w = new Worker(new URL('./pool-worker.js', import.meta.url), { workerData: { file }, resourceLimits: { maxOldGenerationSizeMb: 128 } }); w.unref(); seat.worker = w;
    w.on('message', ({ id, out, error }) => { const p = seat.waiting.get(id); if (!p) return; seat.waiting.delete(id); clearTimeout(p.timer); if (error) { failed++; p.no(new Error(error)); } else { done++; p.yes(Buffer.from(out.buffer)); } });
    w.on('error', (e) => { if (seat.worker === w) drop(seat, e.message); }); w.on('exit', () => { if (seat.worker === w) drop(seat, 'the connection closed'); });
  };
  const run = (job) => new Promise((yes, no) => {
    if (closed) return no(new Error('the pool is closed'));
    const seat = seats.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a)), id = ++next; if (!seat.worker) open(seat);
    seat.waiting.set(id, { yes, no, timer: setTimeout(() => { if (seat.waiting.has(id)) drop(seat, 'the connection took too long'); }, waitMs) }); seat.worker.postMessage({ id, job });
  });
  return { run, balls: (matchId, since, limit) => run({ kind: 'balls', matchId, since, limit }), ping: () => run({ kind: 'ping' }),
    status: () => ({ size, open: seats.filter((s) => s.worker).length, busy: seats.reduce((n, s) => n + s.waiting.size, 0), done, failed }),
    close: async () => { closed = true; await Promise.all(seats.map((s) => { const w = s.worker; drop(s, 'the pool is closed'); return w?.terminate(); })); } };
}
