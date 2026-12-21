import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

const CHUNK = 500, MAX_BUFFER = 1 << 20;

/** WebSocket fan-out. A socket is either replaying (DB catch-up) or live; the flip happens synchronously after a drain query, so no ball is lost or duplicated. */
export class Hub {
  constructor({ store, redisUrl = null, pollMs = 250, redisConnectMs = 3000 }) {
    this.redisConnectMs = redisConnectMs;
    this.store = store; this.id = randomUUID(); this.rooms = new Map(); this.redisUrl = redisUrl; this.pub = null; this.sub = null;
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    // Safety net: the database is the source of truth, so if a pub/sub message is lost (or Redis is down) clients still catch up.
    this.poll = setInterval(() => { for (const id of this.rooms.keys()) this.catchUp(id); }, pollMs); this.poll.unref();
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

  /** Redis is an optimisation, not a dependency: if it is unreachable the app still starts and the database poll keeps clients current. */
  async initRedis() {
    if (!this.redisUrl) return;
    const { createClient } = await import('redis');
    const opts = { url: this.redisUrl, disableOfflineQueue: true, socket: { connectTimeout: this.redisConnectMs, reconnectStrategy: (n) => Math.min(n * 500, 5000) } };
    const pub = createClient(opts), sub = pub.duplicate();
    pub.on('error', () => {}); sub.on('error', () => {});
    const up = Promise.all([pub.connect(), sub.connect()]).then(() => sub.subscribe('kb:events', (raw) => {
      try { const { origin, matchId, msg } = JSON.parse(raw); if (origin !== this.id) this.broadcastLocal(matchId, msg); } catch {}
    }));
    this.pub = pub; this.sub = sub; // publish() is a no-op until connected (node-redis rejects, which we swallow)
    const timer = new Promise((r) => setTimeout(r, this.redisConnectMs + 500, 'timeout'));
    const res = await Promise.race([up.then(() => 'ok', () => 'fail'), timer]);
    if (res !== 'ok') console.warn(`[hub] Redis not reachable yet (${res}); running on the database poll and retrying in the background`);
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

  catchUp(matchId) {
    const room = this.rooms.get(matchId); if (!room) return;
    const head = this.store.lastSeq(matchId);
    for (const ws of room) {
      if (ws.readyState !== 1 || ws.replaying || ws.lastSeq >= head) continue;
      for (const b of this.store.ballsSince(matchId, ws.lastSeq, CHUNK)) { ws.send(JSON.stringify(b)); ws.lastSeq = b.seq; }
    }
  }

  get size() { return this.wss.clients.size; }

  async close() {
    clearInterval(this.beat); clearInterval(this.poll);
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    await Promise.allSettled([this.pub?.disconnect(), this.sub?.disconnect()]);
  }
}
