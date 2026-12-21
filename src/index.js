try { process.loadEnvFile(); } catch { /* no .env file: fine */ }
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const ctx = await createApp({ dbPath: process.env.DB_PATH || 'krikbuzz.db' });
await ctx.listen(port);
ctx.start();
console.log(`Krikbuzz Live on http://localhost:${port}  (demo match "demo", ball every ${ctx.sim.tickMs}ms)`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await ctx.close(); process.exit(0); });
