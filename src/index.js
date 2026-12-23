try { process.loadEnvFile(); } catch { /* no .env file: fine */ }
import { createApp } from './app.js';
import { backfill } from './simulator.js';
import { backupFromEnv } from './backup.js';
import { mulberry32, seasonFixtures } from './game.js';

const port = Number(process.env.PORT || 3000);
const dbPath = process.env.DB_PATH || 'krikbuzz.db';
const backup = await backupFromEnv();
if (backup) console.log(`[backup] ${await backup.restore(dbPath)}`);
const ctx = await createApp({ dbPath, calendar: Date.now });
const played = backfill(ctx.store, { matches: seasonFixtures('all').length + 12, // every series, then a few from the ones being played now
  rng: mulberry32(Date.now()), oversLimit: ctx.store.oversLimit });
if (played) console.log(`Played ${played} past matches so tables and stats have history`);
await ctx.listen(port);
ctx.start();
console.log(`Krikbuzz Live on http://localhost:${port}  (demo match "demo", ball every ${ctx.sim.tickMs}ms)`);
if (backup) setInterval(() => backup.tick(ctx.store), 60_000).unref();
let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { if (stopping) return; stopping = true; await backup?.save(ctx.store); backup?.close(); await ctx.close(); process.exit(0); });
