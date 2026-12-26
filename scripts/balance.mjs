// npm run balance [copies]: starts that many copies of the app (2 if not said) on one database, with the load balancer in front. A copy that stops is started again.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBalancer } from '../src/balancer.js';
try { process.loadEnvFile(); } catch { /* no .env file: fine */ }

const n = Math.min(8, Math.max(2, Number(process.argv[2]) || 2)), port = Number(process.env.PORT || 3000), trusted = Number(process.env.TRUST_PROXY || 0), ports = Array.from({ length: n }, (_, i) => port + 1 + i), kids = []; let stopping = false;
const up = async (p, ms = 90_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fetch(`http://127.0.0.1:${p}/api/health`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 200)); } throw new Error(`the copy on ${p} did not start`); };
const start = (i) => { // the first copy looks after the backup; the others share its database
  const c = kids[i] = fork(fileURLToPath(new URL('../src/index.js', import.meta.url)), { env: { ...process.env, PORT: String(ports[i]), HOST: '127.0.0.1', TRUST_PROXY: String(trusted + 1), KB_COPY: String(i + 1) } });
  c.on('exit', () => { if (!stopping) { console.log(`[balancer] copy ${i + 1} stopped; starting it again`); setTimeout(() => start(i), 1000); } });
};
start(0); await up(ports[0]); for (let i = 1; i < n; i++) start(i); await Promise.all(ports.map((p) => up(p)));
const b = createBalancer(ports, { trusted }); await b.listen(port); console.log(`Load balancer on http://localhost:${port}, sharing fans between ${n} copies`);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (stopping) return; stopping = true; const left = kids.map((c) => new Promise((r) => { c.once('exit', r); c.kill(s); })); Promise.all([b.close(), ...left]).then(() => process.exit(0)); });
