// Usage: node scripts/loadtest.mjs <wsBase,...> [clients=50] [seconds=30]
// Spreads N WebSocket clients over the given base URLs (e.g. ws://host:3101,ws://host:3102), then checks every
// client saw balls with strictly consecutive seq numbers and reports delivery latency (server ball ts -> client receive).
import WebSocket from 'ws';
const bases = (process.argv[2] || 'ws://localhost:3000').split(',');
const N = Number(process.argv[3] || 50), SECS = Number(process.argv[4] || 30);
const stats = Array.from({ length: N }, (_, i) => ({ i, base: bases[i % bases.length], seqs: [], lat: [], opened: false, err: null }));
const t0 = Date.now();
await Promise.all(stats.map((s) => new Promise((resolve) => {
  const ws = new WebSocket(`${s.base}/ws?matchId=demo`);
  ws.on('open', () => { s.opened = true; });
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') { s.seqs.push(m.seq); s.lat.push(Date.now() - m.ts); } });
  ws.on('error', (e) => { s.err = e.message; });
  setTimeout(() => { ws.close(); resolve(); }, SECS * 1000);
})));
const pct = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const all = stats.flatMap((s) => s.lat);
let bad = 0; for (const s of stats) for (let k = 1; k < s.seqs.length; k++) if (s.seqs[k] !== s.seqs[k - 1] + 1) { bad++; break; }
const counts = stats.map((s) => s.seqs.length);
console.log(`clients ${N} over ${bases.length} instance(s), ${SECS}s, connected ${stats.filter((s) => s.opened).length}/${N}`);
console.log(`balls per client min ${Math.min(...counts)} max ${Math.max(...counts)}; clients with a gap/out-of-order: ${bad}`);
console.log(`latency ms  p50 ${pct(all, .5)}  p95 ${pct(all, .95)}  p99 ${pct(all, .99)}  max ${Math.max(...all)}  (${all.length} deliveries)`);
for (const b of bases) { const l = stats.filter((s) => s.base === b).flatMap((s) => s.lat); console.log(`  ${b}: p50 ${pct(l, .5)} max ${Math.max(...l)} (${l.length})`); }
console.log('ran', ((Date.now() - t0) / 1000).toFixed(0), 's; errors:', stats.filter((s) => s.err).length);
