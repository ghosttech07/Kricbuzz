import { nextDelivery, newInnings } from './game.js';
import { templateCommentary } from './ai.js';

/** Drives the always-live demo match. Only the lease holder bowls, so seq stays gap-free across instances. */
export class Simulator {
  constructor({ store, rng, tickMs = 2500, oversLimit = 5, matchId = 'demo', owner, onBall }) {
    Object.assign(this, { store, rng, tickMs, oversLimit, matchId, owner, onBall }); this.timer = null; this.running = false;
  }

  bowl() {
    const { store, matchId: id } = this;
    const st = store.getState(id), r = nextDelivery(st, this.rng, this.oversLimit);
    const seq = store.lastSeq(id) + 1;
    const nextState = r.ended ? newInnings(st.innings + 1, st.innings % 2 === 1 ? r.state.runs + 1 : null) : r.state;
    const out = store.appendBall(id, r.ball, r.state, { overDone: r.overDone, nextState, commentary: templateCommentary({ ...r.ball, seq }) });
    const result = { ...out, ended: r.ended };
    this.onBall?.(result);
    return result;
  }

  start() {
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      try { if (this.store.takeLease(`sim:${this.matchId}`, this.owner, this.tickMs * 4)) this.bowl(); } catch (e) { console.error('sim error', e); }
      this.timer = setTimeout(tick, this.tickMs);
    };
    tick();
  }
  stop() { this.running = false; clearTimeout(this.timer); }
}
