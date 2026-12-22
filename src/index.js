try { process.loadEnvFile(); } catch { /* no .env file: fine */ }
import { createApp } from './app.js';
import { backfill } from './simulator.js';
import { FIXTURES, mulberry32 } from './game.js';

const port = Number(process.env.PORT || 3000);
const ctx = await createApp({ dbPath: process.env.DB_PATH || 'krikbuzz.db' });
const played = backfill(ctx.store, { matches: FIXTURES.length, rng: mulberry32(Date.now()), oversLimit: ctx.store.oversLimit });
if (played) console.log(`Played ${played} past matches so tables and stats have history`);
await ctx.listen(port);
ctx.start();
console.log(`Krikbuzz Live on http://localhost:${port}  (demo match "demo", ball every ${ctx.sim.tickMs}ms)`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await ctx.close(); process.exit(0); });
