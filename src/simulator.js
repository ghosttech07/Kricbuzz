import { nextDelivery, newInnings, coinToss, registerToss } from './game.js';
import { createLines } from './lines.js';

/** Plays past matches into an empty store, so a new install opens with real tables and stats instead of zeros. No broadcasting, no AI calls. */
export function backfill(store, { matches, rng, oversLimit = 5, matchId = 'demo' }) {
  store.ensureMatch(matchId, 'Krikbuzz demo');
  if (store.lastSeq(matchId) > 0) return 0;
  const sim = new Simulator({ store, rng, oversLimit, matchId, owner: 'backfill' });
  while (store.getState(matchId).innings <= matches * 2) sim.bowl();
  return matches;
}

/** Drives the always-live demo match. Only the lease holder bowls, so seq stays gap-free across instances. */
export class Simulator {
  constructor({ store, rng, tickMs = 2500, oversLimit = 5, matchId = 'demo', owner, onBall, onToss, beforeBall, lineFor = createLines().lineFor, pace = () => ({ paused: false, factor: 1 }) }) {
    Object.assign(this, { beforeBall, lineFor, pace, store, tickMs, oversLimit, matchId, owner, onBall, onToss }); this.timer = null; this.running = false;
    this.drawn = []; this.source = rng; this.rng = () => (this.drawn.length ? this.drawn.shift() : this.source()); // numbers looked at early are kept and used in the same order
  }

  /** The balls still to come in this match, exactly as they will be bowled. Nothing is stored or used up. */
  ahead() {
    const { store, matchId: id } = this, out = []; let i = 0, st = store.getState(id), seq = store.lastSeq(id);
    const peek = () => { if (i === this.drawn.length) this.drawn.push(this.source()); return this.drawn[i++]; };
    for (;;) {
      const r = nextDelivery(st, peek, this.oversLimit); out.push({ ...r.ball, seq: ++seq });
      if (r.ended && st.innings % 2 === 0) return out;
      st = r.ended ? newInnings(st.innings + 1, r.state.runs + 1) : r.state;
    }
  }

  /** The toss happens when a match starts, never before. A match already underway without one (older data) keeps its order. */
  ensureToss(matchNo) {
    const { store, matchId: id } = this;
    if (store.getToss(id, matchNo) || store.ballsOfInnings(id, matchNo * 2 - 1).length) return;
    const toss = coinToss(this.rng, matchNo);
    store.setToss(id, matchNo, toss); registerToss(matchNo, toss); this.onToss?.(matchNo, toss);
  }

  bowl() {
    this.beforeBall?.();
    const { store, matchId: id } = this;
    const st = store.getState(id); this.ensureToss(Math.ceil(st.innings / 2));
    const r = nextDelivery(st, this.rng, this.oversLimit);
    const seq = store.lastSeq(id) + 1;
    const nextState = r.ended ? newInnings(st.innings + 1, st.innings % 2 === 1 ? r.state.runs + 1 : null) : r.state;
    const out = store.appendBall(id, r.ball, r.state, { overDone: r.overDone, nextState, commentary: this.lineFor(r.ball, seq) });
    const result = { ...out, ended: r.ended };
    this.onBall?.(result);
    if (r.ended && st.innings % 2 === 0) this.ensureToss(Math.ceil((st.innings + 1) / 2)); // the next match starts: toss now
    return result;
  }

  start() {
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      let run = { paused: false, factor: 1 };
      try { run = this.pace(); if (this.store.takeLease(`sim:${this.matchId}`, this.owner, this.tickMs * run.factor * 4) && !run.paused) this.bowl(); } catch (e) { console.error('sim error', e); }
      this.timer = setTimeout(tick, this.tickMs * run.factor);
    };
    tick();
  }
  stop() { this.running = false; clearTimeout(this.timer); }
}
