import { DatabaseSync } from 'node:sqlite';
import { bucketOf, pointsFor, newInnings } from './game.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS balls(
  match_id TEXT NOT NULL, seq INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL, ball INTEGER NOT NULL,
  legal INTEGER NOT NULL, runs INTEGER NOT NULL, extras INTEGER NOT NULL, extra_type TEXT, total INTEGER NOT NULL,
  wicket INTEGER NOT NULL, wicket_type TEXT, batter TEXT NOT NULL, bowler TEXT NOT NULL, dismissed TEXT, batting_team TEXT NOT NULL,
  cum_runs INTEGER NOT NULL, cum_wickets INTEGER NOT NULL, cum_legal INTEGER NOT NULL, target INTEGER,
  commentary TEXT, ts INTEGER NOT NULL, PRIMARY KEY(match_id, seq));
CREATE INDEX IF NOT EXISTS balls_over ON balls(match_id, innings, over);
CREATE INDEX IF NOT EXISTS balls_innings_seq ON balls(match_id, innings, seq);
CREATE TABLE IF NOT EXISTS predictions(
  id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, user_id INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL,
  bucket TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, scored INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  UNIQUE(match_id, user_id, innings, over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS summaries(match_id TEXT NOT NULL, innings INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(match_id, innings));
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL, match_id TEXT NOT NULL, match_no INTEGER NOT NULL, stand TEXT NOT NULL, qty INTEGER NOT NULL, total INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const toBall = (r) => ({
  type: 'ball', matchId: r.match_id, seq: r.seq, innings: r.innings, over: r.over, ball: r.ball, legal: !!r.legal, runs: r.runs, extras: r.extras,
  extraType: r.extra_type, total: r.total, wicket: !!r.wicket, wicketType: r.wicket_type, batter: r.batter, bowler: r.bowler, dismissed: r.dismissed,
  battingTeam: r.batting_team, target: r.target, commentary: r.commentary, ts: r.ts,
  score: { runs: r.cum_runs, wickets: r.cum_wickets, legalBalls: r.cum_legal, overs: `${Math.floor(r.cum_legal / 6)}.${r.cum_legal % 6}`,
    runRate: r.cum_legal ? Math.round((r.cum_runs / (r.cum_legal / 6)) * 100) / 100 : 0 },
});

export class Store {
  constructor(path = ':memory:', { oversLimit = 5 } = {}) {
    this.oversLimit = oversLimit;
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
    this.db.exec(SCHEMA);
    if (!this.db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'phone')) this.db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
    this.cache = new Map();
    // Matches used to be one fixed pair of teams. Old balls would not match the fixture schedule, so start match data fresh once. Users are kept.
    if (this.getMeta('schedule') !== 'v2') {
      this.tx(() => { for (const t of ['balls', 'predictions', 'chat', 'summaries']) this.db.exec(`DELETE FROM ${t}`); this.db.exec("DELETE FROM meta WHERE key LIKE 'state:%' OR key LIKE 'lease:%'"); this.setMeta('schedule', 'v2'); });
    }
  }
  q(sql) { let s = this.cache.get(sql); if (!s) this.cache.set(sql, (s = this.db.prepare(sql))); return s; }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  close() { this.db.close(); }

  /* meta */
  getMeta(k) { return this.q('SELECT value FROM meta WHERE key=?').get(k)?.value ?? null; }
  setMeta(k, v) { this.q('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v)); }

  /* users */
  createUser({ email, name, passHash, role = 'fan', phone = null }) {
    const r = this.q('INSERT INTO users(email,name,pass_hash,role,phone,created_at) VALUES(?,?,?,?,?,?)').run(email, name, passHash, role, phone, Date.now());
    return this.userById(Number(r.lastInsertRowid));
  }
  userByEmail(email) { return this.q('SELECT * FROM users WHERE email=?').get(email) ?? null; }
  userById(id) { return this.q('SELECT id,email,name,role,phone,created_at createdAt FROM users WHERE id=?').get(id) ?? null; }
  updateUser(id, { name, phone }) { this.q('UPDATE users SET name=?, phone=? WHERE id=?').run(name, phone, id); return this.userById(id); }
  userStats(id) {
    const r = this.q('SELECT COUNT(*) predictions, COALESCE(SUM(CASE WHEN scored=1 THEN points END),0) points, COALESCE(SUM(CASE WHEN scored=1 AND points=10 THEN 1 END),0) exact FROM predictions WHERE user_id=?').get(id);
    return { predictions: Number(r.predictions), points: Number(r.points), exact: Number(r.exact) };
  }
  /** Final score line of every innings that has balls. */
  inningsTotals(id) {
    return this.q('SELECT b.innings innings, b.batting_team team, b.cum_runs runs, b.cum_wickets wickets, b.cum_legal legalBalls, g.firstSeq firstSeq, g.lastSeq lastSeq FROM (SELECT innings, MIN(seq) firstSeq, MAX(seq) lastSeq FROM balls WHERE match_id=? GROUP BY innings) g JOIN balls b ON b.match_id=? AND b.seq=g.lastSeq ORDER BY g.innings').all(id, id);
  }

  /** One row per batter per innings, for leaders and profiles. */
  battingRows(id) {
    const outs = new Set(this.q('SELECT innings, dismissed FROM balls WHERE match_id=? AND wicket=1').all(id).map((r) => `${r.innings}|${r.dismissed}`));
    return this.q("SELECT batter name, innings, SUM(runs) runs, SUM(CASE WHEN extra_type='wd' THEN 0 ELSE 1 END) balls, SUM(runs=4) fours, SUM(runs=6) sixes FROM balls WHERE match_id=? GROUP BY batter, innings").all(id)
      .map((r) => ({ name: r.name, innings: Number(r.innings), runs: Number(r.runs), balls: Number(r.balls), fours: Number(r.fours), sixes: Number(r.sixes), out: outs.has(`${r.innings}|${r.name}`) }));
  }
  bowlingRows(id) {
    return this.q('SELECT bowler name, innings, SUM(total) runs, SUM(legal) balls, SUM(wicket) wickets FROM balls WHERE match_id=? GROUP BY bowler, innings').all(id)
      .map((r) => ({ name: r.name, innings: Number(r.innings), runs: Number(r.runs), balls: Number(r.balls), wickets: Number(r.wickets) }));
  }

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
  myTickets(userId) { return this.q('SELECT ref,match_id matchId,match_no matchNo,stand,qty,total,created_at createdAt FROM tickets WHERE user_id=? ORDER BY id DESC').all(userId); }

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
  ballsOfInnings(id, innings) { return this.q('SELECT * FROM balls WHERE match_id=? AND innings=? ORDER BY seq').all(id, innings).map(toBall); }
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

  /* predictions */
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
  myPredictions(id, userId) { return this.q('SELECT innings,over,bucket,points,scored FROM predictions WHERE match_id=? AND user_id=? ORDER BY id DESC LIMIT 50').all(id, userId); }
  scoreOver(id, innings, over) {
    const total = this.q('SELECT COALESCE(SUM(total),0) t FROM balls WHERE match_id=? AND innings=? AND over=?').get(id, innings, over).t;
    const actual = bucketOf(total);
    for (const p of this.q('SELECT id,bucket FROM predictions WHERE match_id=? AND innings=? AND over=? AND scored=0').all(id, innings, over))
      this.q('UPDATE predictions SET points=?, scored=1 WHERE id=?').run(pointsFor(p.bucket, actual), p.id);
    return { innings, over, total, bucket: actual };
  }
  leaderboard(id, limit = 50) {
    const rows = this.q(`SELECT u.id userId, u.name, COALESCE(SUM(CASE WHEN p.scored=1 THEN p.points END),0) points, COUNT(*) predictions, COALESCE(SUM(CASE WHEN p.scored=1 AND p.points=10 THEN 1 END),0) exact
      FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id=? GROUP BY u.id ORDER BY points DESC, exact DESC, u.name LIMIT ?`).all(id, limit);
    let rank = 0, prev = null;
    return rows.map((r, i) => { if (r.points !== prev) { rank = i + 1; prev = r.points; } return { rank, ...r }; });
  }

  /* chat */
  addChat(id, user, text) {
    const ts = Date.now(), r = this.q('INSERT INTO chat(match_id,user_id,name,text,ts) VALUES(?,?,?,?,?)').run(id, user.id, user.name, text, ts);
    return { type: 'chat', id: Number(r.lastInsertRowid), matchId: id, userId: user.id, name: user.name, text, ts };
  }
  recentChat(id, limit = 50) { return this.q('SELECT id,user_id userId,name,text,ts FROM chat WHERE match_id=? ORDER BY id DESC LIMIT ?').all(id, limit).reverse(); }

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
