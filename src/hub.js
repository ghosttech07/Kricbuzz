import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

const CHUNK = 500, MAX_BUFFER = 1 << 20;

/** WebSocket fan-out. A socket is either replaying (DB catch-up) or live; the flip happens synchronously after a drain query, so no ball is lost or duplicated. */
export class Hub {
  constructor({ store, redisUrl = null }) {
    this.store = store; this.id = randomUUID(); this.rooms = new Map(); this.redisUrl = redisUrl; this.pub = null; this.sub = null;
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    this.beat = setInterval(() => {
      for (const ws of this.wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch {} }
    }, 20000); this.beat.unref();
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => {
      if (new URL(req.url, 'http://x').pathname !== '/ws') return socket.destroy();
      this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit('connection', ws, req));
    });
  }

  async initRedis() {
    if (!this.redisUrl) return;
    const { createClient } = await import('redis');
    this.pub = createClient({ url: this.redisUrl }); this.sub = this.pub.duplicate();
    this.pub.on('error', () => {}); this.sub.on('error', () => {});
    await Promise.all([this.pub.connect(), this.sub.connect()]);
    await this.sub.subscribe('kb:events', (raw) => {
      try { const { origin, matchId, msg } = JSON.parse(raw); if (origin !== this.id) this.broadcastLocal(matchId, msg); } catch {}
    });
  }

  onConnection(ws, req) {
    const q = new URL(req.url, 'http://x').searchParams, matchId = q.get('matchId') || 'demo';
    if (!this.store.match(matchId)) return ws.close(4404, 'unknown match');
    const hasSince = q.has('since') && /^\d+$/.test(q.get('since'));
    ws.matchId = matchId; ws.alive = true; ws.replaying = true;
    ws.lastSeq = hasSince ? Number(q.get('since')) : this.store.lastSeq(matchId);
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { const r = this.rooms.get(matchId); r?.delete(ws); if (r && !r.size) this.rooms.delete(matchId); });
    if (!this.rooms.has(matchId)) this.rooms.set(matchId, new Set());
    this.rooms.get(matchId).add(ws);
    ws.send(JSON.stringify({ type: 'hello', matchId, since: ws.lastSeq, lastSeq: this.store.lastSeq(matchId) }));
    this.replay(ws).catch(() => ws.terminate());
  }

  async replay(ws) {
    for (;;) {
      if (ws.readyState !== 1) return;
      const rows = this.store.ballsSince(ws.matchId, ws.lastSeq, CHUNK);
      for (const b of rows) { ws.send(JSON.stringify(b)); ws.lastSeq = b.seq; }
      if (rows.length < CHUNK) { ws.replaying = false; return; } // same tick as the final query: atomic hand-over to live
      await new Promise((r) => setImmediate(r));
    }
  }

  publish(matchId, msg) {
    this.broadcastLocal(matchId, msg);
    this.pub?.publish('kb:events', JSON.stringify({ origin: this.id, matchId, msg })).catch(() => {});
  }

  broadcastLocal(matchId, msg) {
    const room = this.rooms.get(matchId); if (!room) return;
    const data = JSON.stringify(msg), isBall = msg.type === 'ball';
    for (const ws of room) {
      if (ws.readyState !== 1) continue;
      if (ws.bufferedAmount > MAX_BUFFER) { ws.terminate(); continue; } // slow consumer: it will reconnect and replay
      if (!isBall) { ws.send(data); continue; }
      if (ws.replaying || msg.seq <= ws.lastSeq) continue; // replay drain covers it / already sent
      if (msg.seq > ws.lastSeq + 1) { for (const b of this.store.ballsSince(matchId, ws.lastSeq)) { ws.send(JSON.stringify(b)); ws.lastSeq = b.seq; } continue; } // gap guard
      ws.send(data); ws.lastSeq = msg.seq;
    }
  }

  get size() { return this.wss.clients.size; }

  async close() {
    clearInterval(this.beat);
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
  }
}
