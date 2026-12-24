// A line of AI commentary for every ball, written from that ball's own data, without ever holding up the live feed.
// The simulator can look ahead to the end of the match, so one AI request writes the whole match and each ball leaves with its line
// already on it. Balls bowled before the lines came back get theirs a moment later as a "commentary" message.
// What is coming stays in this process's memory: it is never stored, sent to a page or shown to the admin.
import { createLines } from './lines.js';

const DAY = 86_400_000, MOST = 90, FEW = 8, WAIT = 60_000; // balls in one request, the missing lines worth another, and the wait after the AI gave nothing
const keyOf = (b) => [b.innings, b.batter, b.bowler, b.runs, b.extraType, b.wicketType].join('|');

/** write(balls) gives [{ seq, text }] for the lines that passed their checks. `lines` is the store that stands in when the AI cannot answer. */
export function createCommentator({ store, sim, write, watchers, send, lines = createLines(), id = 'demo', perDay = Number(process.env.AI_COMMENTARY_PER_DAY || 600), now = Date.now }) {
  const ready = new Map(), done = new Set(); // seq -> the line waiting for a ball still to come; and the balls that have their line
  let match = null, busy = false, next = 0, day = null, used = 0, asked = 0;

  sim.lineFor = (ball, seq) => {
    const r = ready.get(seq); ready.delete(seq);
    if (r?.key !== keyOf(ball)) return lines.lineFor(ball);
    done.add(seq); return r.text;
  };

  async function step() {
    const today = Math.floor(now() / DAY); if (today !== day) { day = today; used = 0; }
    if (busy || now() < next || used >= perDay || !watchers()) return;
    const first = Math.ceil(store.getState(id).innings / 2) * 2 - 1;
    if (first !== match) { match = first; asked = 0; done.clear(); }
    const all = [...store.ballsOfInnings(id, first), ...store.ballsOfInnings(id, first + 1), ...sim.ahead()];
    const want = all.filter((b) => !done.has(b.seq) && ready.get(b.seq)?.key !== keyOf(b));
    if (!want.length || (asked && want.length < FEW) || asked > Math.ceil(all.length / MOST)) return; // a few refused lines are left to the stand-in: another request would cost a whole match
    busy = true;
    try {
      const part = want.slice(0, MOST), got = await write(part), by = new Map(part.map((b) => [b.seq, b]));
      if (!got.length) { next = now() + WAIT; return; }
      used++; asked++; const last = store.lastSeq(id);
      for (const { seq, text } of got) {
        const b = by.get(seq); lines.learn(b, text);
        if (seq > last) { ready.set(seq, { key: keyOf(b), text }); continue; }
        const [bowled] = store.ballsSince(id, seq - 1, 1); if (!bowled || keyOf(bowled) !== keyOf(b)) continue; // bowled meanwhile, and not as expected
        store.setCommentary(id, seq, text); done.add(seq); send({ type: 'commentary', matchId: id, seq, text });
      }
    } finally { busy = false; }
  }
  return { step };
}
