import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

const CHUNK = 500, MAX_BUFFER = 1 << 20, MAX_NOISE = 200;

/** WebSocket fan-out. A socket is either replaying (DB catch-up) or live; the flip happens synchronously after a drain query, so no ball is lost or duplicated. */
export class Hub {
  constructor({ store, redisUrl = null, pollMs = 250, redisConnectMs = 3000, maxClients = 5000, maxPerAddress = 1000, joinsPerMinute = 3000, addressOf = (req) => req.socket?.remoteAddress ?? '' }) {
    Object.assign(this, { maxClients, maxPerAddress, joinsPerMinute, addressOf }); this.joins = new Map(); this.open = 0; this.from = new Map(); this.chat = new Map(); this.told = new Map();
    this.redisConnectMs = redisConnectMs;
    this.store = store; this.id = randomUUID(); this.rooms = new Map(); this.redisUrl = redisUrl; this.pub = null; this.sub = null;
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    // Safety net: the database is the source of truth, so if a pub/sub message is lost (or Redis is down) clients still catch up.
    this.poll = setInterval(() => { for (const id of this.rooms.keys()) { try { this.catchUp(id); } catch (e) { console.error('[hub] catch-up failed:', e.message); } } }, pollMs); this.poll.unref();
    this.beat = setInterval(() => { this.joins.clear();
      for (const ws of this.wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.noise = 0; try { ws.ping(); } catch {} }
    }, 20000); this.beat.unref();
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {});
      let path = null; try { path = new URL(req.url, 'http://x').pathname; } catch { /* not an address at all */ }
      if (path !== '/ws') return socket.destroy();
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
    ws.on('error', () => {});
    if (!this.store.match(matchId)) return ws.close(4404, 'unknown match');
    const who = this.addressOf(req), mine = this.from.get(who) ?? 0;
    const j = this.joins.get(who) ?? 0; this.joins.set(who, j + 1); // emptied every 20 seconds by the heartbeat
    if (this.open >= this.maxClients || mine >= this.maxPerAddress || j >= this.joinsPerMinute / 3) return ws.close(1013, 'too many connections');
    this.open++; this.from.set(who, mine + 1);
    ws.on('close', () => { this.open--; const n = this.from.get(who) - 1; if (n > 0) this.from.set(who, n); else this.from.delete(who); });
    ws.noise = 0; ws.on('message', () => { if (++ws.noise > MAX_NOISE) ws.terminate(); }); // viewers only listen
    const hasSince = q.has('since') && /^\d+$/.test(q.get('since'));
    ws.matchId = matchId; ws.alive = true; ws.replaying = true;
    const head = this.store.lastSeq(matchId);
    ws.lastSeq = hasSince ? Math.min(Number(q.get('since')), head) : head; // a page that is ahead knew an older copy of the match: it goes on from here
    ws.on('pong', () => { ws.alive = true; });
    ws.on('close', () => { const r = this.rooms.get(matchId); r?.delete(ws); if (r && !r.size) this.rooms.delete(matchId); });
    if (!this.rooms.has(matchId)) this.rooms.set(matchId, new Set());
    const room = this.rooms.get(matchId); if (!room.size) this.chat.set(matchId, { last: this.store.lastChatId?.(matchId) ?? 0, sent: new Set() }); // chat from before the first fan came is loaded by the page
    room.add(ws);
    ws.send(JSON.stringify({ type: 'hello', matchId, since: ws.lastSeq, lastSeq: head, history: this.store.getMeta?.('history') ?? null }));
    this.replay(ws).catch(() => ws.terminate());
  }

  async replay(ws) {
    for (;;) {
      if (ws.readyState !== 1) return;
      if (ws.bufferedAmount > MAX_BUFFER) { await new Promise((r) => setTimeout(r, 50)); continue; } // send no faster than the viewer reads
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
    if (msg.type === 'chat' && msg.id) { const c = this.chat.get(matchId); if (c) { if (msg.id <= c.last || c.sent.has(msg.id)) return; c.sent.add(msg.id); } } // it may come twice: through Redis and from the database
    const data = JSON.stringify(msg), isBall = msg.type === 'ball';
    for (const ws of room) {
      if (ws.readyState !== 1) continue;
      if (ws.bufferedAmount > MAX_BUFFER) { if (!ws.replaying) ws.terminate(); continue; } // slow consumer: it will reconnect and replay
      if (!isBall) { ws.send(data); continue; }
      if (ws.replaying || msg.seq <= ws.lastSeq) continue; // replay drain covers it / already sent
      if (msg.seq > ws.lastSeq + 1) { for (const b of this.store.ballsSince(matchId, ws.lastSeq, CHUNK)) { ws.send(JSON.stringify(b)); ws.lastSeq = b.seq; } continue; } // gap guard; the poll sends the rest
      ws.send(data); ws.lastSeq = msg.seq;
    }
  }

  /** Fans watching a match on this server or, by what the others last said, on any other. */
  watching(matchId) { return (this.rooms.get(matchId)?.size ?? 0) + (this.store.hereElsewhere?.(this.id, matchId) ?? 0); }
  /** Tells the other servers how many fans are here: when that starts or stops, and every five seconds in between. */
  sayHere(matchId, n) {
    const was = this.told.get(matchId) ?? { n: 0, at: 0 }, now = Date.now(); if (!this.store.setHere || (!n && !was.n) || (!!n === !!was.n && now - was.at < 5000)) return;
    this.told.set(matchId, { n, at: now }); this.store.setHere(this.id, matchId, n, now);
  }

  catchUp(matchId) {
    const room = this.rooms.get(matchId); if (!room) return;
    this.sayHere(matchId, room.size); const c = this.chat.get(matchId);
    if (c && room.size && this.store.chatAfter) for (const m of this.store.chatAfter(matchId, c.last)) { this.broadcastLocal(matchId, m); c.last = m.id; c.sent.delete(m.id); }
    const head = this.store.lastSeq(matchId);
    for (const ws of room) {
      if (ws.readyState !== 1 || ws.replaying || ws.lastSeq >= head || ws.bufferedAmount > MAX_BUFFER) continue;
      for (const b of this.store.ballsSince(matchId, ws.lastSeq, CHUNK)) { ws.send(JSON.stringify(b)); ws.lastSeq = b.seq; }
    }
  }

  get size() { return this.wss.clients.size; }

  /** Asks every open page to connect again: another server has taken over. */
  sendAway() { for (const ws of this.wss.clients) ws.close(1012, 'moved'); }

  async close() {
    clearInterval(this.beat); clearInterval(this.poll);
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    await Promise.allSettled([this.pub?.disconnect(), this.sub?.disconnect()]);
  }
}
