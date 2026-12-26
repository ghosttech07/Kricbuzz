try { process.loadEnvFile(); } catch { /* no .env file: fine */ }
import { createApp } from './app.js';
import { backfill } from './simulator.js';
import { backupFromEnv } from './backup.js';
import { keepAwake } from './awake.js';
import { mulberry32, seasonFixtures } from './game.js';

const port = Number(process.env.PORT || 3000);
const dbPath = process.env.DB_PATH || 'krikbuzz.db';
const first = !process.env.KB_COPY || process.env.KB_COPY === '1'; // behind the load balancer only one copy looks after the backup
const backup = first ? await backupFromEnv() : null;
if (backup) console.log(`[backup] ${await backup.restore(dbPath)}`);
const ctx = await createApp({ dbPath, calendar: Date.now });
const played = backfill(ctx.store, { matches: seasonFixtures('all').length + 12, // every series, then a few from the ones being played now
  rng: mulberry32(Date.now()), oversLimit: ctx.store.oversLimit });
if (played) console.log(`Played ${played} past matches so tables and stats have history`);
ctx.errors.watch(); ctx.health.backup = () => backup?.status() ?? null;
await ctx.listen(port, process.env.HOST);
ctx.start();
if (first) keepAwake();
console.log(`Krikbuzz Live on http://localhost:${port}  (demo match "demo", ball every ${ctx.sim.tickMs}ms)`);
if (backup) {
  setInterval(() => backup.tick(ctx.store).catch((e) => console.error('[backup]', e.message)), 10_000).unref();
  await backup.handOver(ctx).catch((e) => console.error('[backup] updates will not wait for the last copy:', e.message));
}
let stopping = false;
const stop = async (code) => {
  if (stopping) return; stopping = true;
  setTimeout(() => process.exit(code || 1), 25_000).unref(); // the host allows 30 seconds
  try { await backup?.save(ctx.store); backup?.close(); await ctx.close(); } catch (e) { console.error('could not stop cleanly:', e.message); }
  process.exit(code);
};
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0));
// Last line of defence. A forgotten failure is written down and the app goes on; after an unknown error it saves, stops, and the host starts it again.
process.on('unhandledRejection', (e) => console.error('unhandled failure:', e));
process.on('uncaughtException', (e) => { console.error('unexpected error:', e); stop(1); });
