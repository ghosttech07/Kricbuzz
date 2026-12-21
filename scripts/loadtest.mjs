// Usage: node scripts/loadtest.mjs <baseUrl> <clients=50> <balls=20>
// Every client must receive every ball, in order, within 1s of the server timestamp.
import { WebSocket } from 'ws';
const [base = 'http://localhost:3000', N = '50', BALLS = '20'] = process.argv.slice(2);
const clients = Number(N), want = Number(BALLS), url = base.replace(/^http/, 'ws') + '/ws?matchId=demo';
const res = Array.from({ length: clients }, () => ({ seqs: [], lat: [] }));
let open = 0;
await Promise.all(res.map((r) => new Promise((ok, bad) => {
  const ws = new WebSocket(url); ws.on('error', bad);
  ws.on('open', () => { open++; ok(); });
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') { r.seqs.push(m.seq); r.lat.push(Date.now() - m.ts); if (r.seqs.length >= want) r.done?.(); } });
  r.ws = ws;
})));
console.log(`${open}/${clients} clients connected, waiting for ${want} balls…`);
await Promise.all(res.map((r) => new Promise((ok) => { r.done = ok; if (r.seqs.length >= want) ok(); })));
let worst = 0, gaps = 0;
for (const r of res) { worst = Math.max(worst, ...r.lat); for (let i = 1; i < r.seqs.length; i++) if (r.seqs[i] !== r.seqs[i - 1] + 1) gaps++; r.ws.close(); }
const all = res.flatMap((r) => r.lat).sort((a, b) => a - b);
console.log(`balls/client=${res[0].seqs.length} gaps=${gaps} latency ms: p50=${all[all.length >> 1]} p99=${all[Math.floor(all.length * 0.99)]} max=${worst}`);
console.log(worst < 1000 && gaps === 0 ? 'PASS: all balls to all clients within 1s, in order' : 'FAIL');
process.exit(worst < 1000 && gaps === 0 ? 0 : 1);
