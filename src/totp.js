// Six-digit codes from an authenticator app (RFC 6238), and the picture that puts the key into the app. No service and no text messages, so it is free.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newKey = () => randomBytes(20);
export const base32 = (buf) => [...buf].map((b) => b.toString(2).padStart(8, '0')).join('').match(/.{1,5}/g).map((x) => ABC[parseInt(x.padEnd(5, '0'), 2)]).join('');
export function codeAt(key, step) {
  const at = Buffer.alloc(8); at.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', key).update(at).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** The step the code belongs to, or null. One step early or late is fine, because phone clocks drift. A step that was used is not taken again. */
export function checkCode(key, code, last = 0, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null; const at = Math.floor(now / 30_000); let found = null;
  for (const s of [at - 1, at, at + 1]) if (timingSafeEqual(Buffer.from(codeAt(key, Math.max(0, s))), Buffer.from(code)) && s > last && found === null) found = s;
  return found;
}
/** Ten codes for the day the phone is lost. No letters or digits that look alike. */
export const spareCodes = () => Array.from({ length: 10 }, () => { const c = [...randomBytes(10)].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789ab'[b % 32]).join(''); return `${c.slice(0, 5)}-${c.slice(5)}`; });
export const uriOf = (key, name) => `otpauth://totp/Krikbuzz:${name}?secret=${base32(key)}&issuer=Krikbuzz`;

/* ---- the QR code, versions 1 to 6 at error level M: enough for that address ---- */
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
const ecOf = (data, n) => { let g = [1]; for (let i = 0; i < n; i++) g = [...g, 0].map((c, k) => c ^ mul(g[k - 1] ?? 0, EXP[i])); const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, k) => { r[i + k] ^= mul(c, f); }); } return r.slice(data.length); };
const SIZES = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]]; // data bytes, error bytes in a block, blocks
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
export function qrMatrix(text) {
  const bytes = [...Buffer.from(text)], v = SIZES.findIndex(([d]) => bytes.length + 2 <= d) + 1; if (!v) throw new Error('Too long for a QR code');
  const [cap, ecn, blocks] = SIZES[v - 1], bits = ['0100', bytes.length.toString(2).padStart(8, '0'), ...bytes.map((b) => b.toString(2).padStart(8, '0')), '0000'].join('').slice(0, cap * 8), data = bits.match(/.{1,8}/g).map((x) => parseInt(x.padEnd(8, '0'), 2));
  while (data.length < cap) { data.push(236); if (data.length < cap) data.push(17); }
  const per = cap / blocks, D = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per)), E = D.map((b) => ecOf(b, ecn)), out = [];
  for (let i = 0; i < per; i++) for (const b of D) out.push(b[i]); for (let i = 0; i < ecn; i++) for (const b of E) out.push(b[i]);
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = x; };
  for (const [R, C] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) set(R + r, C + c, r >= 0 && r < 7 && c >= 0 && c < 7 && (r % 6 === 0 || c % 6 === 0 || (r > 1 && r < 5 && c > 1 && c < 5)) ? 1 : 0);
  if (v > 1) { const a = n - 7; for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) m[a + r][a + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1 ? 1 : 0; }
  for (let i = 8; i < n - 8; i++) { m[6][i] ??= (i + 1) % 2; m[i][6] ??= (i + 1) % 2; }
  const info = (mask) => { const d = mask; let r = d << 10; for (let i = 14; i >= 10; i--) if (r >> i & 1) r ^= 0x537 << (i - 10); const f = (d << 10 | r) ^ 0x5412, bit = (i) => f >> i & 1; // level M is 00
    for (let i = 0; i < 15; i++) { const [r1, c1] = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i]; m[r1][c1] = bit(i); if (i < 8) m[8][n - 1 - i] = bit(i); else m[n - 15 + i][8] = bit(i); } m[n - 8][8] = 1; };
  info(0); const free = m.map((r) => r.map((x) => x === null)), stream = out.map((b) => b.toString(2).padStart(8, '0')).join(''); let k = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (free[r][x]) m[r][x] = Number(stream[k++] ?? 0); } }
  const raw = m.map((r) => [...r]); let best = null, low = Infinity;
  MASKS.forEach((f, i) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (free[r][c]) m[r][c] = raw[r][c] ^ (f(r, c) === 0 ? 1 : 0); info(i); const p = penalty(m); if (p < low) { low = p; best = m.map((r) => [...r]); } });
  return best;
}
function penalty(m) {
  const n = m.length, lines = [...m, ...m[0].map((_, c) => m.map((r) => r[c]))].map((r) => r.join('')); let p = 0;
  for (const l of lines) { for (const run of l.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2; for (let i = 0; i + 11 <= n; i++) { const s = l.slice(i, i + 11); if (s === '10111010000' || s === '00001011101') p += 40; } }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  return p + Math.floor(Math.abs(m.flat().reduce((a, b) => a + b, 0) * 20 / (n * n) - 10)) * 10;
}
/** The dark squares as one drawing path, in a square of `size` units with the quiet edge included. */
export const qrPath = (text) => { const m = qrMatrix(text); return { size: m.length + 8, path: m.flatMap((r, y) => r.map((x, c) => (x ? `M${c + 4} ${y + 4}h1v1h-1z` : ''))).join('') }; };
