import { randomInt, randomUUID } from 'node:crypto';
import { makePrivacy } from './privacy.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { toBall } from './ball.js';
import { bucketOf, pointsFor, newInnings } from './game.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otps(key TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS balls(
  match_id TEXT NOT NULL, seq INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL, ball INTEGER NOT NULL,
  legal INTEGER NOT NULL, runs INTEGER NOT NULL, extras INTEGER NOT NULL, extra_type TEXT, total INTEGER NOT NULL,
  wicket INTEGER NOT NULL, wicket_type TEXT, batter TEXT NOT NULL, bowler TEXT NOT NULL, dismissed TEXT, batting_team TEXT NOT NULL,
  cum_runs INTEGER NOT NULL, cum_wickets INTEGER NOT NULL, cum_legal INTEGER NOT NULL, target INTEGER,
  commentary TEXT, ts INTEGER NOT NULL, PRIMARY KEY(match_id, seq));
CREATE TABLE IF NOT EXISTS kept_balls(
  match_id TEXT NOT NULL, seq INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL, ball INTEGER NOT NULL,
  legal INTEGER NOT NULL, runs INTEGER NOT NULL, extras INTEGER NOT NULL, extra_type TEXT, total INTEGER NOT NULL,
  wicket INTEGER NOT NULL, wicket_type TEXT, batter TEXT NOT NULL, bowler TEXT NOT NULL, dismissed TEXT, batting_team TEXT NOT NULL,
  cum_runs INTEGER NOT NULL, cum_wickets INTEGER NOT NULL, cum_legal INTEGER NOT NULL, target INTEGER,
  commentary TEXT, ts INTEGER NOT NULL, PRIMARY KEY(match_id, seq));
CREATE INDEX IF NOT EXISTS balls_over ON balls(match_id, innings, over);
CREATE INDEX IF NOT EXISTS balls_innings_seq ON balls(match_id, innings, seq);
CREATE INDEX IF NOT EXISTS kept_innings_seq ON kept_balls(match_id, innings, seq);
CREATE TABLE IF NOT EXISTS predictions(
  id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, user_id INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL,
  bucket TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, scored INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  UNIQUE(match_id, user_id, innings, over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS summaries(match_id TEXT NOT NULL, innings INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(match_id, innings));
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL, match_id TEXT NOT NULL, match_no INTEGER NOT NULL, stand TEXT NOT NULL, qty INTEGER NOT NULL, total INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS used_ids(hash TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS photos(user_id INTEGER PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS searches(kind TEXT NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(kind, id));
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hits(k TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS hits_k ON hits(k, at);
CREATE TABLE IF NOT EXISTS here(k TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY, wk INTEGER NOT NULL, start INTEGER NOT NULL, sent_at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS predictions_user ON predictions(user_id);
CREATE INDEX IF NOT EXISTS predictions_over ON predictions(match_id, innings, over);
CREATE INDEX IF NOT EXISTS chat_match ON chat(match_id, id);
CREATE INDEX IF NOT EXISTS chat_user ON chat(user_id);
CREATE INDEX IF NOT EXISTS tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS tickets_seats ON tickets(match_id, match_no, stand);
CREATE INDEX IF NOT EXISTS predictions_board ON predictions(match_id, user_id, scored, points);
CREATE INDEX IF NOT EXISTS searches_top ON searches(kind, n DESC, id);
CREATE INDEX IF NOT EXISTS otps_old ON otps(expires);
CREATE INDEX IF NOT EXISTS hits_old ON hits(at);
CREATE INDEX IF NOT EXISTS users_joined ON users(created_at);
CREATE INDEX IF NOT EXISTS push_wk ON push_subs(wk, sent_at);
CREATE INDEX IF NOT EXISTS push_start ON push_subs(start, sent_at);
`;

/* Row rules, kept by the database itself. SQLite has no row-level security, so every connection of the app gets this: private rows are read through
 * views that hold only the rows of the fan whose request it is, and a write to anyone else's row is refused. Nobody signed in means no private rows at all.
 * The server's own work (scoring an over, the admin panel) has to say so with asServer(). */
const OWNED = ['predictions', 'chat', 'tickets', 'photos'];
const RULES = `${OWNED.map((t) => `
CREATE TEMP VIEW my_${t} AS SELECT * FROM main.${t} WHERE user_id=current_fan() UNION ALL SELECT * FROM main.${t} WHERE is_server();
${[['INSERT', 'NEW'], ['DELETE', 'OLD'], ['UPDATE', 'OLD'], ['UPDATE', 'NEW']].map(([on, row]) => `CREATE TEMP TRIGGER ${t}_${on}_${row} BEFORE ${on} ON main.${t} WHEN NOT is_server() AND ${row}.user_id IS NOT current_fan() BEGIN SELECT RAISE(ABORT, 'row rule: not your row'); END;`).join('\n')}`).join('\n')}
CREATE TEMP TRIGGER users_change BEFORE UPDATE ON main.users WHEN current_fan() IS NOT NULL AND (OLD.id IS NOT current_fan() OR NEW.id IS NOT OLD.id OR NEW.role IS NOT OLD.role) BEGIN SELECT RAISE(ABORT, 'row rule: not your account'); END;
CREATE TEMP TRIGGER users_remove BEFORE DELETE ON main.users WHEN NOT is_server() AND OLD.id IS NOT current_fan() BEGIN SELECT RAISE(ABORT, 'row rule: not your account'); END;`;


/** A user ID: letters, numbers and underscore. Capitals are kept as typed, but do not make it a different one. */
export const USERNAME = /^[A-Za-z0-9_]{3,20}$/;
const RESERVED = new Set(['admin', 'administrator', 'krikbuzz', 'moderator', 'official', 'support', 'system']); // nobody may pose as the people who run the app
const freeId = () => `fan_${Array.from({ length: 6 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[randomInt(32)]).join('')}`;

export class Store {
  constructor(path = ':memory:', { oversLimit = 5 } = {}) {
    this.oversLimit = oversLimit;
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
    this.db.exec(SCHEMA);
    const push = new Set(this.db.prepare('PRAGMA table_info(push_subs)').all().map((c) => c.name));
    for (const c of ['p256dh', 'auth', 'only']) if (!push.has(c)) this.db.exec(`ALTER TABLE push_subs ADD COLUMN ${c} TEXT`);
    if (!push.has('seen_at')) this.db.exec('ALTER TABLE push_subs ADD COLUMN seen_at INTEGER NOT NULL DEFAULT 0'); // when the fan last opened the app
    const have = new Set(this.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    for (const c of ['phone', 'email_enc', 'phone_enc', 'phone_hash']) if (!have.has(c)) this.db.exec(`ALTER TABLE users ADD COLUMN ${c} TEXT`);
    if (!have.has('token_v')) this.db.exec('ALTER TABLE users ADD COLUMN token_v INTEGER NOT NULL DEFAULT 0');
    if (!have.has('proof')) this.db.exec('ALTER TABLE users ADD COLUMN proof INTEGER NOT NULL DEFAULT 0'); // 1: the email was proved to be theirs, 2: the phone was
    for (const [c, t] of [['totp_enc', 'TEXT'], ['totp_on', 'INTEGER NOT NULL DEFAULT 0'], ['totp_last', 'INTEGER NOT NULL DEFAULT 0'], ['totp_codes', 'TEXT']]) if (!have.has(c)) this.db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`); // two-factor sign-in
    if (!have.has('username')) this.db.exec('ALTER TABLE users ADD COLUMN username TEXT');
    if (!have.has('username_set')) this.db.exec('ALTER TABLE users ADD COLUMN username_set INTEGER NOT NULL DEFAULT 0'); // 1: the person chose it, so it stays
    this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_phone_hash ON users(phone_hash); CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username COLLATE NOCASE)');
    this.privacy = makePrivacy('krikbuzz-unconfigured-store'); // only until the app calls usePrivacy() with the real key
    this.cache = new Map();
    const bare = this.q('SELECT id,role FROM users WHERE username IS NULL ORDER BY id').all(); // accounts from before user IDs
    if (bare.length) this.tx(() => { for (const u of bare) this.q('UPDATE users SET username=? WHERE id=?').run(this._newUsername(u.role), u.id); });
    if (!this.getMeta('history')) this.setMeta('history', randomUUID()); // tells an open page whether the server still has the match history the page knows
    // Ball history only makes sense against the schedule it was played on. When the schedule changes, start match data fresh once. Users are kept.
    if (this.getMeta('schedule') !== 'v3') {
      this.tx(() => { for (const t of ['balls', 'kept_balls', 'predictions', 'chat', 'summaries']) this.db.exec(`DELETE FROM ${t}`); this.db.exec("DELETE FROM meta WHERE key LIKE 'state:%' OR key LIKE 'lease:%' OR key LIKE 'toss:%'"); this.setMeta('schedule', 'v3'); });
    }
    this.who = new AsyncLocalStorage();
    this.db.function('current_fan', () => this.who.getStore()?.fan ?? null); this.db.function('is_server', () => (this.who.getStore()?.server ? 1 : 0)); this.db.exec(RULES);
  }
  /** Runs `fn`, and everything it waits for, as this fan: the row rules above then allow only that fan's rows. */
  asFan(id, fn) { return this.who.run({ fan: Number(id) }, fn); }
  asServer(fn) { return this.who.run({ server: true }, fn); }
  q(sql) { let s = this.cache.get(sql); if (!s) this.cache.set(sql, (s = this.db.prepare(sql))); return s; }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  close() { this.db.close(); }
  copyTo(file) { this.db.prepare('VACUUM INTO ?').run(file); }
  /** Changes whenever a fan signs up, predicts, chats, books or changes a password: tells the backup there is something worth saving. */
  peopleMark() { return (this.getMeta('admin_edits') ?? '0') + '-' + this.db.prepare("SELECT (SELECT COALESCE(MAX(id),0) FROM users)||'-'||(SELECT COALESCE(MAX(id),0) FROM predictions)||'-'||(SELECT COALESCE(MAX(id),0) FROM chat)||'-'||(SELECT COALESCE(MAX(id),0) FROM tickets)||'-'||(SELECT COALESCE(SUM(token_v),0) FROM users)||'-'||(SELECT COUNT(*)||'.'||COALESCE(MAX(updated_at),0) FROM photos)||'-'||(SELECT COALESCE(SUM(points),0) FROM predictions) m").get().m; }
  photoMark() { const r = this.q('SELECT COUNT(*) n, COALESCE(MAX(updated_at),0) at FROM photos').get(); return `${r.n}.${r.at}`; }

  /* meta */
  pushSave(endpoint, wk, start, keys = null, only = null, at = Date.now()) { // capped, so nobody can fill the table with invented addresses
    if (this.q('SELECT COUNT(*) n FROM push_subs').get().n >= 5000 && !this.q('SELECT 1 FROM push_subs WHERE endpoint=?').get(endpoint)) return false;
    this.q('INSERT INTO push_subs(endpoint,wk,start,p256dh,auth,only,seen_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET wk=excluded.wk, start=excluded.start, p256dh=excluded.p256dh, auth=excluded.auth, only=excluded.only, seen_at=excluded.seen_at').run(endpoint, wk ? 1 : 0, start ? 1 : 0, keys?.p256dh ?? null, keys?.auth ?? null, only?.length ? JSON.stringify(only) : null, at); return true;
  }
  pushDelete(endpoint) { this.q('DELETE FROM push_subs WHERE endpoint=?').run(endpoint); }
  pushDue(kind, before) { return this.q(`SELECT endpoint,p256dh,auth,only,seen_at FROM push_subs WHERE ${kind === 'start' ? 'start' : 'wk'}=1 AND sent_at<=?`).all(before); }
  pushOne(endpoint) { return this.q('SELECT endpoint,p256dh,auth,only,seen_at FROM push_subs WHERE endpoint=?').get(endpoint) ?? null; }
  pushCount() { return this.q('SELECT COUNT(*) n FROM push_subs').get().n; }
  pushSent(endpoint, at) { this.q('UPDATE push_subs SET sent_at=? WHERE endpoint=?').run(at, endpoint); }
  getMeta(k) { return this.q('SELECT value FROM meta WHERE key=?').get(k)?.value ?? null; }
  setMeta(k, v) { this.q('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v)); }

  /* users */
  /** Switches on protection of personal data with the real key, checks it matches this database, and seals any old plaintext rows. */
  usePrivacy(p) {
    const check = this.getMeta('privacy_check');
    if (check) { let ok = false; try { ok = p.open(check) === 'ok'; } catch {} if (!ok) throw new Error('DATA_KEY does not match this database, so the stored personal data cannot be read'); }
    this.privacy = p;
    if (!check) this.setMeta('privacy_check', p.seal('ok'));
    this.tx(() => {
      const taken = new Set(this.q('SELECT phone_hash FROM users WHERE phone_hash IS NOT NULL').all().map((r) => r.phone_hash));
      for (const r of this.q('SELECT id,email,phone FROM users WHERE email_enc IS NULL ORDER BY id').all()) {
        const e = String(r.email).toLowerCase(), ph = r.phone ? String(r.phone).replace(/[\s\-().]/g, '') : null, hash = ph ? p.blind(ph) : null;
        const keep = hash && !taken.has(hash); if (keep) taken.add(hash); // one number belongs to one account: later duplicates lose it rather than blocking startup
        this.q('UPDATE users SET email=?, email_enc=?, phone=NULL, phone_enc=?, phone_hash=? WHERE id=?').run(p.blind(e), p.seal(e), keep ? p.seal(ph) : null, keep ? hash : null, r.id);
      }
    });
  }
  /* users: the email and phone columns hold only sealed or blinded values, never the readable ones */
  _user(r, withHash = false) {
    if (!r) return null;
    const un = (v) => { if (!v) return null; const t = this.privacy.open(v); return t === '' ? null : t; };
    return { id: r.id, email: un(r.email_enc), name: r.name, username: r.username, usernameChosen: !!r.username_set, role: r.role, phone: un(r.phone_enc), createdAt: r.created_at, created_at: r.created_at, tokenV: Number(r.token_v), twoFactor: !!r.totp_on, ...(withHash ? { pass_hash: r.pass_hash } : {}) };
  }
  userByUsername(u) { return this._user(this.q('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(u)); }
  _usedHash(u) { return this.privacy.blind(`user-id|${u.toLowerCase()}`); }
  /** Free means: not reserved, nobody has it, and nobody ever had it. */
  usernameFree(u) { return !RESERVED.has(u.toLowerCase()) && !this.q('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(u) && !this.q('SELECT 1 FROM used_ids WHERE hash=?').get(this._usedHash(u)); }
  _newUsername(role) {
    if (role === 'admin' && !this.userByUsername('admin')) return 'admin';
    for (;;) { const u = freeId(); if (this.usernameFree(u)) return u; }
  }
  /** Once chosen it stays. False when it is taken or already chosen. */
  chooseUsername(id, u) {
    return this.tx(() => {
      const me = this.userById(id); if (!me || me.usernameChosen || !this.usernameFree(u)) return false;
      this.q('INSERT OR IGNORE INTO used_ids(hash) VALUES(?)').run(this._usedHash(me.username)); this.q('UPDATE users SET username=?, username_set=1 WHERE id=?').run(u, id); this.touch(); return true;
    });
  }
  createUser({ email = null, name, passHash, role = 'fan', phone = null, username = null }) {
    const e = email ? String(email).toLowerCase() : null, p = this.privacy;
    if (!e && !phone) throw new Error('An email or a phone number is required');
    if (username && !this.usernameFree(username)) throw new Error('UNIQUE: users.username');
    const r = this.q('INSERT INTO users(email,name,pass_hash,role,phone,email_enc,phone_enc,phone_hash,created_at,username,username_set) VALUES(?,?,?,?,NULL,?,?,?,?,?,?)')
      .run(p.blind(e ?? `tel:${phone}`), name, passHash, role, p.seal(e ?? ''), phone ? p.seal(phone) : null, phone ? p.blind(phone) : null, Date.now(), username ?? this._newUsername(role), username ? 1 : 0);
    return this.userById(Number(r.lastInsertRowid));
  }
  userByEmail(email) { return this._user(this.q('SELECT * FROM users WHERE email=?').get(this.privacy.blind(String(email).toLowerCase())), true); }
  /** A new password also ends every session made before it: tokens carry the token_v they were signed with. */
  setPassword(id, passHash) { this.q('UPDATE users SET pass_hash=?, token_v=token_v+1 WHERE id=?').run(passHash, id); return this.userById(id); }
  /** Someone proved with a code or Google that this email or phone is theirs. Anyone can type an address when signing up, so whoever only typed it
   *  loses the account (email) or the number (phone). Gives the account to sign in to, or null when a new one is needed. */
  claim(ch, u) {
    const r = this.q('SELECT proof, pass_hash h, email_enc e, phone_enc p FROM users WHERE id=?').get(u.id), bit = ch === 'email' ? 1 : 2, own = r.h === '!' && !r.proof; // '!' is an account made by a code or Google. Later its owner may type a phone number, which proves nothing
    if (r.proof & bit) return u;
    if (own) { this.q('UPDATE users SET proof=proof|? WHERE id=?').run(bit, u.id); return this.userById(u.id); }
    if (ch === 'phone') { this.q('UPDATE users SET phone_enc=NULL, phone_hash=NULL WHERE id=?').run(u.id); this.touch(); return null; }
    this.q("UPDATE users SET pass_hash='!', totp_enc=NULL, totp_on=0, totp_codes=NULL, token_v=token_v+1, proof=1, username_set=0, phone_enc=CASE WHEN proof&2 THEN phone_enc END, phone_hash=CASE WHEN proof&2 THEN phone_hash END WHERE id=?").run(u.id);
    this.touch(); return this.userById(u.id);
  }
  /* two-factor sign-in: the key is sealed, the spare codes are kept only scrambled */
  totp(id) { const r = this.q('SELECT totp_enc k, totp_on o, totp_last l, totp_codes c FROM users WHERE id=?').get(id); return r?.k ? { key: Buffer.from(this.privacy.open(r.k), 'hex'), on: !!r.o, last: Number(r.l), codes: JSON.parse(r.c ?? '[]') } : null; }
  totpStart(id, key) { this.q('UPDATE users SET totp_enc=?, totp_on=0, totp_last=0, totp_codes=NULL WHERE id=? AND totp_on=0').run(this.privacy.seal(key.toString('hex')), id); }
  totpOn(id, step, codes) { this.q('UPDATE users SET totp_on=1, totp_last=?, totp_codes=? WHERE id=?').run(step, JSON.stringify(codes.map((c) => this._spare(id, c))), id); this.touch(); }
  totpOff(id) { this.q('UPDATE users SET totp_enc=NULL, totp_on=0, totp_last=0, totp_codes=NULL WHERE id=?').run(id); this.touch(); }
  _spare(id, c) { return this.privacy.blind(`spare|${id}|${c}`); }
  /** Marks a step or a spare code as used. False when someone else used it a moment before. */
  totpUsed(id, step) { const ok = this.q('UPDATE users SET totp_last=? WHERE id=? AND totp_last<?').run(step, id, step).changes > 0; if (ok) this.touch(); return ok; }
  totpSpare(id, c) { return this.tx(() => { const t = this.totp(id), h = this._spare(id, c); if (!t?.codes.includes(h)) return false; this.q('UPDATE users SET totp_codes=? WHERE id=?').run(JSON.stringify(t.codes.filter((x) => x !== h)), id); this.touch(); return true; }); }
  /** Can the database be read and written? */
  alive() { return this.tx(() => { this.setMeta('alive', Date.now()); return this.getMeta('alive') !== null; }); }
  /** Ends every session of this person; the caller then signs a new one for the device in hand. */
  endSessions(id) { this.q('UPDATE users SET token_v=token_v+1 WHERE id=?').run(id); return this.userById(id); }
  /** The same password, saved at today's strength. Nobody is signed out. */
  rehash(id, passHash) { this.q('UPDATE users SET pass_hash=? WHERE id=?').run(passHash, id); this.touch(); }
  passHash(id) { return this.q('SELECT pass_hash h FROM users WHERE id=?').get(id)?.h ?? null; }
  userByPhone(phone) { return this._user(this.q('SELECT * FROM users WHERE phone_hash=?').get(this.privacy.blind(phone))); }
  userById(id) { return this._user(this.q('SELECT * FROM users WHERE id=?').get(id)); }
  updateUser(id, { name, phone }) { this.q('UPDATE users SET proof=CASE WHEN phone_hash IS ? THEN proof ELSE proof&1 END, name=?, phone_enc=?, phone_hash=? WHERE id=?').run(phone ? this.privacy.blind(phone) : null, name, phone ? this.privacy.seal(phone) : null, phone ? this.privacy.blind(phone) : null, id); this.touch(); return this.userById(id); }
  /* profile photos: sealed like the email and phone, and only ever read back for their owner */
  setPhoto(id, type, bytes) { this.q('INSERT INTO photos(user_id,type,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET type=excluded.type, data=excluded.data, updated_at=excluded.updated_at').run(id, type, this.privacy.seal(Buffer.from(bytes).toString('base64')), Date.now()); }
  photo(id) { const r = this.q('SELECT type,data FROM my_photos WHERE user_id=?').get(id); return r ? { type: r.type, bytes: Buffer.from(this.privacy.open(r.data), 'base64') } : null; }
  deletePhoto(id) { this.q('DELETE FROM photos WHERE user_id=?').run(id); }
  /* how often each player and team is opened from search. Only totals: never who searched */
  addSearch(kind, id) { this.q('INSERT INTO searches(kind,id,n) VALUES(?,?,1) ON CONFLICT(kind,id) DO UPDATE SET n=n+1').run(kind, id); }
  topSearches(kind, limit = 5) { return this.q('SELECT id,n FROM searches WHERE kind=? ORDER BY n DESC, id LIMIT ?').all(kind, limit).map((r) => ({ id: r.id, n: Number(r.n) })); }
  /* one-time codes: only a keyed hash of the code is kept, and rows are removed once used or expired */
  otpGet(key) { return this.q('SELECT * FROM otps WHERE key=?').get(key) ?? null; }
  otpSave(key, codeHash, expires, now) { this.q('INSERT INTO otps(key,code_hash,expires,attempts,sent_at) VALUES(?,?,?,0,?) ON CONFLICT(key) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires, attempts=0, sent_at=excluded.sent_at').run(key, codeHash, expires, now); }
  otpBump(key) { return this.q('UPDATE otps SET attempts=attempts+1 WHERE key=? RETURNING attempts').get(key)?.attempts ?? 0; }
  otpDelete(key) { this.q('DELETE FROM otps WHERE key=?').run(key); }
  otpPurge(now) { this.q('DELETE FROM otps WHERE expires<?').run(now); }
  userStats(id) {
    const r = this.q('SELECT COUNT(*) predictions, COALESCE(SUM(CASE WHEN scored=1 THEN points END),0) points, COALESCE(SUM(CASE WHEN scored=1 AND points=10 THEN 1 END),0) exact FROM my_predictions WHERE user_id=?').get(id);
    return { predictions: Number(r.predictions), points: Number(r.points), exact: Number(r.exact) };
  }
  /** Old matches that are kept live in a table of their own, so a history question is asked of both, oldest first. */
  both(sql, ...args) { return ['kept_balls', 'balls'].flatMap((t) => this.q(sql.replaceAll('{balls}', t)).all(...args)); }
  /** Final score line of every innings that has balls. */
  inningsTotals(id, from = 1, to = 1e9) {
    return this.both('SELECT b.innings innings, b.batting_team team, b.cum_runs runs, b.cum_wickets wickets, b.cum_legal legalBalls, g.firstSeq firstSeq, g.lastSeq lastSeq FROM (SELECT innings, MIN(seq) firstSeq, MAX(seq) lastSeq FROM {balls} WHERE match_id=? AND innings BETWEEN ? AND ? GROUP BY innings) g JOIN {balls} b ON b.match_id=? AND b.seq=g.lastSeq ORDER BY g.innings', id, from, to, id);
  }

  /** One row per batter per innings, for leaders and profiles. */
  battingRows(id, from = 1, to = 1e9) {
    const outs = new Set(this.both('SELECT innings, dismissed FROM {balls} WHERE match_id=? AND innings BETWEEN ? AND ? AND wicket=1', id, from, to).map((r) => `${r.innings}|${r.dismissed}`));
    return this.both("SELECT batter name, innings, SUM(runs) runs, SUM(CASE WHEN extra_type='wd' THEN 0 ELSE 1 END) balls, SUM(runs=4) fours, SUM(runs=6) sixes FROM {balls} WHERE match_id=? AND innings BETWEEN ? AND ? GROUP BY batter, innings", id, from, to)
      .map((r) => ({ name: r.name, innings: Number(r.innings), runs: Number(r.runs), balls: Number(r.balls), fours: Number(r.fours), sixes: Number(r.sixes), out: outs.has(`${r.innings}|${r.name}`) }));
  }
  bowlingRows(id, from = 1, to = 1e9) {
    return this.both('SELECT bowler name, innings, SUM(total) runs, SUM(legal) balls, SUM(wicket) wickets FROM {balls} WHERE match_id=? AND innings BETWEEN ? AND ? GROUP BY bowler, innings', id, from, to)
      .map((r) => ({ name: r.name, innings: Number(r.innings), runs: Number(r.runs), balls: Number(r.balls), wickets: Number(r.wickets) }));
  }

  lastBooked(id) { return Number(this.q('SELECT COALESCE(MAX(match_no),0) n FROM tickets WHERE match_id=?').get(id).n); }
  seatsSold(id, matchNo, stand) { return Number(this.q('SELECT COALESCE(SUM(qty),0) n FROM tickets WHERE match_id=? AND match_no=? AND stand=?').get(id, matchNo, stand).n); }
  /** Seats are checked and written in one transaction, so two fans cannot both take the last ones. */
  bookTickets({ userId, id, matchNo, stand, qty, price, seats, ref }) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (this.seatsSold(id, matchNo, stand) + qty > seats) { this.db.exec('ROLLBACK'); return null; }
      this.q('INSERT INTO tickets(ref,user_id,match_id,match_no,stand,qty,total,created_at) VALUES(?,?,?,?,?,?,?,?)').run(ref, userId, id, matchNo, stand, qty, price * qty, Date.now());
      this.db.exec('COMMIT'); return this.q('SELECT ref,match_no matchNo,stand,qty,total,created_at createdAt FROM tickets WHERE ref=?').get(ref);
    } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  myTickets(userId) { return this.q('SELECT ref,match_id matchId,match_no matchNo,stand,qty,total,created_at createdAt FROM my_tickets WHERE user_id=? ORDER BY id DESC').all(userId); }

  getToss(id, matchNo) { const v = this.getMeta(`toss:${id}:${matchNo}`); return v ? JSON.parse(v) : null; }
  setToss(id, matchNo, toss) { this.setMeta(`toss:${id}:${matchNo}`, JSON.stringify(toss)); }

  /* matches + state */
  ensureMatch(id, title) {
    this.q('INSERT OR IGNORE INTO matches(id,title,status) VALUES(?,?,?)').run(id, title, 'live');
    if (!this.getMeta(`state:${id}`)) this.saveState(id, newInnings(1));
  }
  matches() { return this.q('SELECT id,title,status FROM matches').all(); }
  match(id) { return this.q('SELECT id,title,status FROM matches WHERE id=?').get(id) ?? null; }
  getState(id) { const v = this.getMeta(`state:${id}`); return v ? JSON.parse(v) : null; }
  saveState(id, st) { this.setMeta(`state:${id}`, JSON.stringify(st)); }

  /* balls */
  lastSeq(id) { return this.q('SELECT COALESCE(MAX(seq),0) m FROM balls WHERE match_id=?').get(id).m; }
  ballsSince(id, since, limit = 100000) { return this.q('SELECT * FROM balls WHERE match_id=? AND seq>? ORDER BY seq LIMIT ?').all(id, since, limit).map(toBall); }
  ballsOfInnings(id, innings) { return this.both('SELECT * FROM {balls} WHERE match_id=? AND innings=? ORDER BY seq', id, innings).map(toBall); }
  inningsStored(id) { return new Set(this.both('SELECT DISTINCT innings FROM {balls} WHERE match_id=?', id).map((r) => Number(r.innings))); }
  /** Keeps the database a steady size. The newest `max` balls stay in one unbroken run. Of the matches before that, the last `each` of every series move
   *  to kept_balls, so no series ever loses its results, and the rest go. Works in steps of 5%, so most matches end with nothing to do. */
  prune(id, { max, each = 5, seriesOf }) {
    const { first, last } = this.q('SELECT MIN(seq) first, MAX(seq) last FROM balls WHERE match_id=?').get(id); if (first === null || last - first + 1 <= max) return 0;
    const cut = Math.floor(last - max * 0.95), at = this.q('SELECT innings FROM balls WHERE match_id=? AND seq=?').get(id, cut)?.innings, now = Math.ceil(this.getState(id).innings / 2), upTo = Math.min(Math.ceil(at / 2), now - 1); if (!(upTo >= 1)) return 0;
    const stored = [...new Set([...this.inningsStored(id)].map((i) => Math.ceil(i / 2)))].filter((no) => no < now).sort((a, b) => b - a), seen = new Map(), gone = [];
    for (const no of stored) { const s = seriesOf(no), n = (seen.get(s) ?? 0) + 1; seen.set(s, n); if (no <= upTo && n > each) gone.push(no); }
    return this.tx(() => {
      for (const no of gone) {
        for (const t of ['balls', 'kept_balls']) this.q(`DELETE FROM ${t} WHERE match_id=? AND innings IN (?,?)`).run(id, no * 2 - 1, no * 2);
        this.q('DELETE FROM summaries WHERE match_id=? AND innings IN (?,?)').run(id, no * 2 - 1, no * 2);
        this.q('DELETE FROM meta WHERE key IN (?,?) OR (key>? AND key<?)').run(`toss:${id}:${no}`, `story4:${id}:${no}`, `recap:${id}:${no}:`, `recap:${id}:${no};`);
      }
      this.q('INSERT INTO kept_balls SELECT * FROM balls WHERE match_id=? AND innings<=?').run(id, upTo * 2); this.q('DELETE FROM balls WHERE match_id=? AND innings<=?').run(id, upTo * 2);
      this.setMeta('pruned', Number(this.getMeta('pruned') ?? 0) + 1); return gone.length;
    });
  }
  allBalls(id) { return this.ballsSince(id, 0); }
  setCommentary(id, seq, text) { this.q('UPDATE balls SET commentary=? WHERE match_id=? AND seq=?').run(text, id, seq); }

  /** Atomically: assign seq, store ball, advance sim state, score the finished over's predictions. */
  appendBall(id, ball, state, { overDone, commentary, nextState }) {
    return this.tx(() => {
      const seq = this.lastSeq(id) + 1, ts = Date.now();
      this.q(`INSERT INTO balls(match_id,seq,innings,over,ball,legal,runs,extras,extra_type,total,wicket,wicket_type,batter,bowler,dismissed,batting_team,cum_runs,cum_wickets,cum_legal,target,commentary,ts)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, seq, ball.innings, ball.over, ball.ball, +ball.legal, ball.runs, ball.extras, ball.extraType, ball.total, +ball.wicket,
        ball.wicketType, ball.batter, ball.bowler, ball.dismissed, ball.battingTeam, state.runs, state.wickets, state.legal, state.target, commentary, ts);
      this.saveState(id, nextState ?? state);
      const scored = overDone ? this.scoreOver(id, ball.innings, ball.over) : null;
      return { ball: toBall(this.q('SELECT * FROM balls WHERE match_id=? AND seq=?').get(id, seq)), scored };
    });
  }

  cutMeta(k) { this.q('DELETE FROM meta WHERE key=?').run(k); }
  /** The new name takes over everything the old one did. Saved AI texts that name the old player are dropped and written again when asked for. */
  renamePlayer(from, to) {
    for (const t of ['balls', 'kept_balls']) {
      this.q(`UPDATE ${t} SET commentary=REPLACE(commentary,?,?) WHERE batter=? OR bowler=? OR dismissed=?`).run(from, to, from, from, from);
      for (const c of ['batter', 'bowler', 'dismissed']) this.q(`UPDATE ${t} SET ${c}=? WHERE ${c}=?`).run(to, from);
    }
    this.q('UPDATE summaries SET data=REPLACE(data,?,?)').run(from, to);
    this.q("DELETE FROM meta WHERE (key LIKE 'recap:%' OR key LIKE 'story4:%') AND instr(value,?)>0").run(from);
    this.q("UPDATE OR REPLACE searches SET id=? WHERE kind='player' AND id=?").run(to, from);
  }
  /* predictions */
  /** How many fans picked each answer, for one over. Totals only. */
  picks(id, innings, over) { return Object.fromEntries(this.q('SELECT bucket, COUNT(*) n FROM predictions WHERE match_id=? AND innings=? AND over=? GROUP BY bucket').all(id, innings, over).map((r) => [r.bucket, Number(r.n)])); }
  scoredOvers(id, limit) { return this.q('SELECT p.innings, p.over, (SELECT COALESCE(SUM(b.total),0) FROM balls b WHERE b.match_id=p.match_id AND b.innings=p.innings AND b.over=p.over) runs FROM predictions p WHERE p.match_id=? AND p.scored=1 GROUP BY p.innings, p.over ORDER BY p.innings DESC, p.over DESC LIMIT ?').all(id, limit).map((r) => ({ innings: r.innings, over: r.over, runs: Number(r.runs) })); }
  overStarted(id, innings, over) { return !!this.q('SELECT 1 FROM balls WHERE match_id=? AND innings=? AND over=? LIMIT 1').get(id, innings, over); }
  createPrediction(id, userId, innings, over, bucket) {
    return this.tx(() => {
      const st = this.getState(id);
      if (innings < st.innings || (innings === st.innings && this.overStarted(id, innings, over))) return { error: 'locked' };
      if (innings > st.innings || over >= this.oversLimit) return { error: 'not_open' };
      try {
        this.q('INSERT INTO predictions(match_id,user_id,innings,over,bucket,created_at) VALUES(?,?,?,?,?,?)').run(id, userId, innings, over, bucket, Date.now());
      } catch (e) { if (/UNIQUE/.test(e.message)) return { error: 'duplicate' }; throw e; }
      return { ok: { innings, over, bucket } };
    });
  }
  myPredictions(id, userId) { return this.q('SELECT innings,over,bucket,points,scored FROM my_predictions WHERE match_id=? AND user_id=? ORDER BY id DESC LIMIT 50').all(id, userId); }
  scoreOver(id, innings, over) {
    const total = this.q('SELECT COALESCE(SUM(total),0) t FROM balls WHERE match_id=? AND innings=? AND over=?').get(id, innings, over).t;
    const actual = bucketOf(total);
    this.asServer(() => { for (const p of this.q('SELECT id,bucket FROM predictions WHERE match_id=? AND innings=? AND over=? AND scored=0').all(id, innings, over)) this.q('UPDATE predictions SET points=?, scored=1 WHERE id=?').run(pointsFor(p.bucket, actual), p.id); });
    return { innings, over, total, bucket: actual };
  }
  leaderboard(id, limit = 50) {
    const rows = this.q(`SELECT u.id userId, u.name, COALESCE(SUM(CASE WHEN p.scored=1 THEN p.points END),0) points, COUNT(*) predictions, COALESCE(SUM(CASE WHEN p.scored=1 AND p.points=10 THEN 1 END),0) exact
      FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id=? GROUP BY u.id ORDER BY points DESC, exact DESC, u.name LIMIT ?`).all(id, limit);
    let rank = 0, prev = null;
    return rows.map((r, i) => { if (r.points !== prev) { rank = i + 1; prev = r.points; } return { rank, ...r }; });
  }

  /* what the servers must agree on when there is more than one */
  /** Counts one attempt by `k`. Answers 0, or the seconds to wait when `limit` in `ms` was reached. Kept in the database, so a second server does not give a second allowance. */
  hit(k, limit, ms, now = Date.now()) {
    return this.tx(() => {
      const a = this.q('SELECT at FROM hits WHERE k=? AND at>? ORDER BY at').all(k, now - ms); if (a.length >= limit) return Math.max(1, Math.ceil((a[a.length - limit].at + ms - now) / 1000));
      this.q('INSERT INTO hits(k,at) VALUES(?,?)').run(k, now); return 0;
    });
  }
  hitsPurge(before) { this.q('DELETE FROM hits WHERE at<?').run(before); }
  /** How many fans each server has. A server that stopped saying so is forgotten after 20 seconds. */
  setHere(server, id, n, now = Date.now()) { this.q('INSERT INTO here(k,n,at) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n, at=excluded.at').run(`${id}|${server}`, n, now); this.q('DELETE FROM here WHERE at<?').run(now - 20_000); }
  hereElsewhere(server, id, now = Date.now()) { return Number(this.q('SELECT COALESCE(SUM(n),0) n FROM here WHERE k GLOB ? AND k<>? AND at>=?').get(`${id}|*`, `${id}|${server}`, now - 20_000).n); }

  /* chat */
  lastChatId(id) { return Number(this.q('SELECT COALESCE(MAX(id),0) n FROM chat WHERE match_id=?').get(id).n); }
  chatAfter(id, after) { return this.q('SELECT id,user_id userId,name,text,ts FROM chat WHERE match_id=? AND id>? ORDER BY id LIMIT 100').all(id, after).map((m) => ({ type: 'chat', matchId: id, ...m })); }
  addChat(id, user, text) {
    const ts = Date.now(), r = this.q('INSERT INTO chat(match_id,user_id,name,text,ts) VALUES(?,?,?,?,?)').run(id, user.id, user.name, text, ts);
    return { type: 'chat', id: Number(r.lastInsertRowid), matchId: id, userId: user.id, name: user.name, text, ts };
  }
  recentChat(id, limit = 50) { return this.q('SELECT id,user_id userId,name,text,ts FROM chat WHERE match_id=? ORDER BY id DESC LIMIT ?').all(id, limit).reverse(); }

  deleteChat(id, chatId) { return this.q('DELETE FROM chat WHERE match_id=? AND id=?').run(id, chatId).changes > 0; }
  chatBy(id, chatId) { const r = this.q('SELECT user_id n FROM chat WHERE match_id=? AND id=?').get(id, chatId); return r ? Number(r.n) : null; }
  /** For the admin panel. Names only: a member's email and phone are for that member alone. */
  adminCounts() { const n = (t) => Number(this.q(`SELECT COUNT(*) n FROM ${t}`).get().n); return { members: n('users'), predictions: n('predictions'), chat: n('chat'), tickets: n('tickets'), balls: n('balls') + n('kept_balls') }; }
  joinedSince(ts) { return Number(this.q('SELECT COUNT(*) n FROM users WHERE created_at>=?').get(ts).n); }
  /** Newest first, 30 at a time: `before` is the last id already shown, `q` part of a name or a user ID. */
  members({ q = '', before = null, limit = 30 } = {}) { return this.q("SELECT id,name,username,role,created_at createdAt FROM users WHERE id<? AND (name LIKE ? ESCAPE '!' OR username LIKE ? ESCAPE '!') ORDER BY id DESC LIMIT ?").all(before ?? Number.MAX_SAFE_INTEGER, ...Array(2).fill(`%${q.replace(/[!%_]/g, '!$&')}%`), limit); }
  /** Removes a fan and everything they left. Answers with the ids of their chat messages, or null when there is no such fan. */
  deleteUser(id) {
    return this.tx(() => {
      const u = this.userById(id); if (!u || u.role === 'admin') return null;
      const chat = this.q('SELECT id FROM chat WHERE user_id=?').all(id).map((r) => Number(r.id));
      for (const t of ['chat', 'predictions', 'tickets', 'photos']) this.q(`DELETE FROM ${t} WHERE user_id=?`).run(id);
      this.q('INSERT OR IGNORE INTO used_ids(hash) VALUES(?)').run(this._usedHash(u.username)); this.q('DELETE FROM users WHERE id=?').run(id); this._saveProblems(this._problems().filter((p) => p.by !== id)); this.touch(); return chat;
    });
  }
  /* problems people reported: one encrypted list, the newest 200, read only by the admin */
  _problems() { const v = this.getMeta('problems'); return v ? JSON.parse(this.privacy.open(v)) : []; }
  _saveProblems(list) { this.setMeta('problems', this.privacy.seal(JSON.stringify(list.slice(0, 200)))); }
  addProblem({ id, by, text, page }) { this.tx(() => { this._saveProblems([{ id, by, text, page, ts: Date.now() }, ...this._problems()]); this.touch(); }); }
  problems() { return this._problems().map(({ by, ...p }) => ({ ...p, name: by === null ? null : this.userById(by)?.name ?? null })); }
  removeProblem(id) { return this.tx(() => { const all = this._problems(), left = all.filter((p) => p.id !== id); if (left.length === all.length) return false; this._saveProblems(left); this.touch(); return true; }); }
  /** Tells the backup that the admin changed something. */
  touch() { this.setMeta('admin_edits', Number(this.getMeta('admin_edits') ?? 0) + 1); }
  bookedFor(id, matchNo) { return Number(this.q('SELECT COALESCE(SUM(qty),0) n FROM tickets WHERE match_id=? AND match_no=?').get(id, matchNo).n); }
  /** Bookings of each match from `from` on, as totals. */
  bookings(id, from) { return this.q('SELECT match_no matchNo,COUNT(*) bookings,SUM(qty) seats,SUM(total) total FROM tickets WHERE match_id=? AND match_no>=? GROUP BY match_no ORDER BY match_no').all(id, from).map((r) => ({ ...r })); }
  cancelTickets(id, matchNo) { return this.asServer(() => Number(this.q('DELETE FROM tickets WHERE match_id=? AND match_no=?').run(id, matchNo).changes)); }
  shiftTickets(id, from, by) { this.asServer(() => this.q('UPDATE tickets SET match_no=match_no+? WHERE match_id=? AND match_no>=?').run(by, id, from)); }

  /* summaries + lease */
  saveSummary(id, innings, data) { this.q('INSERT OR REPLACE INTO summaries(match_id,innings,data) VALUES(?,?,?)').run(id, innings, JSON.stringify(data)); }
  getSummary(id, innings) { const r = this.q('SELECT data FROM summaries WHERE match_id=? AND innings=?').get(id, innings); return r ? JSON.parse(r.data) : null; }
  /** Simple DB lease so only one instance drives the simulator. */
  takeLease(name, owner, ttlMs) {
    return this.tx(() => {
      const cur = this.getMeta(`lease:${name}`), now = Date.now(), v = cur ? JSON.parse(cur) : null;
      if (v && v.owner !== owner && v.until > now) return false;
      this.setMeta(`lease:${name}`, JSON.stringify({ owner, until: now + ttlMs })); return true;
    });
  }
}
