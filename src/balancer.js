// A load balancer: shares fans between several copies of the app. A fan stays on one copy (chosen from their address), so limits and live connections hold.
// It asks each copy how it is every two seconds. One that stops is left out, and its fans go to the others until it is back.
import http from 'node:http';
import net from 'node:net';
import { createHash } from 'node:crypto';

export function createBalancer(ports, { host = '127.0.0.1', everyMs = 2000, trusted = 0 } = {}) {
  const copies = ports.map((port) => ({ port, up: true, open: 0, served: 0 }));
  const score = (who, c) => createHash('md5').update(`${who}|${c.port}`).digest().readUInt32BE(0);
  /** Whose request it is. What a visitor wrote in X-Forwarded-For counts only when that many proxies of ours stand in front. */
  const from = (req) => { const via = trusted ? String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean) : [], me = req.socket.remoteAddress ?? ''; return { who: [...via, me][Math.max(0, via.length - trusted)], via: [...via, me].join(', ') }; };
  const order = (who) => copies.filter((c) => c.up).sort((a, b) => score(who, b) - score(who, a));
  const check = (c) => new Promise((r) => { const q = http.get({ host, port: c.port, path: '/api/health', timeout: 2000, agent: false }, (a) => { a.resume(); r(a.statusCode === 200); }); q.on('timeout', () => q.destroy()); q.on('error', () => r(false)); }).then((ok) => { if (ok !== c.up) console.log(`[balancer] the copy on ${c.port} is ${ok ? 'back' : 'not answering'}`); c.up = ok; });
  const timer = setInterval(() => copies.forEach(check), everyMs); timer.unref();
  const away = (res) => { if (res.headersSent) return res.destroy(); res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '5' }).end('{"error":{"code":"unavailable","message":"Krikbuzz is starting. Try again in a moment"}}'); };

  /** Nothing is sent on before the connection stands, so going to the next copy never does a thing twice. */
  const connect = (list, ok, none) => {
    const [c, ...rest] = list; if (!c) return none();
    const s = net.connect(c.port, host), no = () => { s.destroy(); c.up = false; connect(rest, ok, none); }; s.once('error', no); s.once('connect', () => { s.off('error', no); ok(c, s); });
  };
  const server = http.createServer((req, res) => {
    const { who, via } = from(req);
    connect(order(who), (c, socket) => {
      c.open++; c.served++; res.once('close', () => { c.open--; });
      const up = http.request({ host, port: c.port, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-for': via, connection: 'close' }, createConnection: () => socket }, (r) => { const { connection, 'keep-alive': _, ...head } = r.headers; res.writeHead(r.statusCode, head); r.pipe(res); r.on('error', () => res.destroy()); });
      up.on('error', () => away(res)); res.on('close', () => up.destroy()); req.pipe(up);
    }, () => away(res));
  });
  server.on('upgrade', (req, socket, head) => {
    const { who, via } = from(req); socket.on('error', () => {});
    connect(order(who), (c, up) => {
      c.open++; socket.once('close', () => { c.open--; up.destroy(); }); up.on('error', () => socket.destroy()); up.on('close', () => socket.destroy());
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries({ ...req.headers, 'x-forwarded-for': via }).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up);
    }, () => socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'));
  });
  return { listen: (port, h = '0.0.0.0') => new Promise((r, no) => { server.once('error', no); server.listen(port, h, r); }), port: () => server.address().port, status: () => copies.map((c) => ({ ...c })),
    close: () => new Promise((r) => { clearInterval(timer); server.close(r); server.closeAllConnections(); }) };
}
