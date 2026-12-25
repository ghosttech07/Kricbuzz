/* The Graphs tab: Manhattan, worm, innings progression, run rate and win percentage. */
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
export const overs = (n) => `${Math.floor(n / 6)}.${n % 6}`;
/** The score after every ball. `n` counts legal balls, so a wide or no-ball adds runs at the same point. */
export function ballSteps(balls) {
  let n = 0, runs = 0, wkts = 0; const out = [{ n, runs, wkts, wicket: false }];
  for (const b of balls) { n += b.legal ? 1 : 0; runs += b.total; wkts += b.wicket ? 1 : 0; out.push({ n, runs, wkts, wicket: !!b.wicket }); }
  return out;
}
export const scoreAt = (steps, n) => steps.findLast((s) => s.n <= n) ?? steps[0];
/** Powerplay, middle and death overs: 1-6, 7-14 and 15-20 in a T20, in proportion for other lengths. */
export function phases(limit) {
  const a = Math.ceil(limit * 0.3), c = Math.ceil(limit * 0.7);
  return [[1, a], [a + 1, c], [c + 1, limit]].filter(([f, t]) => f <= t);
}
export function progression(balls, limit) {
  const reached = balls.length ? balls.at(-1).over + 1 : 0;
  return phases(limit).filter(([f]) => f <= reached).map(([f, t]) => {
    const to = Math.min(t, reached), part = balls.filter((b) => b.over + 1 >= f && b.over + 1 <= to), runs = sum(part, (b) => b.total); let r = 0; const marks = [];
    for (const b of part) { r += b.total; if (b.wicket) marks.push(runs ? r / runs : 0); }
    return { label: f === to ? `${f}` : `${f}-${to}`, runs, marks };
  });
}
/** Wickets too close together to draw apart become one badge with a count. */
export function mergeMarks(list, gap) {
  const out = [];
  for (const at of list) { const l = out.at(-1); if (l && at - l.at < gap) { l.at = (l.at * l.n + at) / (l.n + 1); l.n++; } else out.push({ at, n: 1 }); }
  return out;
}
export function manhattan(balls) {
  let total = 0, wkts = 0;
  return Array.from({ length: balls.length ? balls.at(-1).over + 1 : 0 }, (_, i) => {
    const o = balls.filter((b) => b.over === i), runs = sum(o, (b) => b.total), wickets = sum(o, (b) => (b.wicket ? 1 : 0)), legal = sum(o, (b) => (b.legal ? 1 : 0));
    total += runs; wkts += wickets; return { runs, wickets, total, wkts, at: overs(i * 6 + legal) };
  });
}
export function ticks(max) {
  const top = Math.max(4, max), step = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((s) => Math.ceil(top / s) <= 6) ?? 500;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}
export function rateSteps(balls) {
  const s = ballSteps(balls), end = s.at(-1).n, at = []; for (let n = 6; n <= end; n += 6) at.push(n); if (end % 6) at.push(end);
  return at.map((n) => { const x = scoreAt(s, n); return { n, rate: (x.runs / n) * 6 }; });
}

/** `h` is the page's element helper. `data` = { inns: [balls, balls?], sides: [team, team], limit, win() }. */
export function createGraphs(h, data) {
  const st = { team: null, over: null, ball: null, rate: null, win: null }, live = new Set(); let d, steps, bars, rates, winPts, winKey;
  const last = () => d.inns.length - 1, team = () => Math.min(st.team ?? last(), last()), clamp = (v, a, z) => Math.max(a, Math.min(z, v));
  const load = (x) => { d = x; steps = d.inns.map(ballSteps); bars = d.inns.map(manhattan); rates = d.inns.map(rateSteps); };
  load(data);
  // The win model is heavy, so it runs only while its graph is showing.
  const win = () => { const k = d.inns.map((b) => b.length).join(); if (k !== winKey) { winKey = k; winPts = d.win(); } return winPts; };
  const refresh = () => live.forEach((f) => f());
  const L = 34, R = 10, T = 14, B = 26;
  const frame = (w, ht, tk, xs, y) => tk.map((v) => `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" class="${v === tk[0] ? 'g-base' : 'g-grid'}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')
    + xs.map(([x, t]) => `<text x="${x}" y="${ht - 6}" text-anchor="middle">${t}</text>`).join('');
  const everyOver = (from) => { const by = Math.ceil(d.limit / 7), out = []; for (let i = from; i <= d.limit; i += by) out.push(i); return out; };
  const cursor = (x, ht) => `<line x1="${x}" x2="${x}" y1="${T}" y2="${ht - B}" class="g-cur"/>`;
  const line = (pts, k) => `<path d="${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')}" class="g-line g${k}"/>`;
  const dot = (x, y, k, r = 5) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" class="g-dot g${k}"/>`;
  const maxBall = () => Math.max(...steps.map((s) => s.at(-1).n)), 
    // a live chase opens at the current ball, so both teams are compared at the same point
    now = () => (d.live && steps[last()].at(-1).n) || maxBall(), ballSel = () => clamp(st.ball ?? now(), 0, maxBall());
  const rateEnds = () => [...new Set(rates.flat().map((r) => r.n))].sort((a, b) => a - b), rateSel = () => clamp(st.rate ?? rateEnds().findLastIndex((n) => n <= now()), 0, Math.max(0, rateEnds().length - 1));
  const rateAt = (k, n) => rates[k].findLast((r) => r.n <= n);
  const sides = (f) => d.inns.map((_, k) => `${d.sides[k].short} ${f(k)}`).join(' · ');

  const KIND = {
    manhattan: {
      title: 'Manhattan', name: 'Runs in each over', unit: 'Runs', max: () => bars[team()].length - 1, get: () => clamp(st.over ?? 1e9, 0, Math.max(0, bars[team()].length - 1)), set: (v) => { st.over = v; },
      read() { const o = bars[team()][this.get()]; return o ? [`Over ${this.get() + 1}: ${o.runs} ${o.runs === 1 ? 'run' : 'runs'}`, `${d.sides[team()].short} ${o.total}/${o.wkts} (${o.at})`] : ['No overs yet', '']; },
      pick: (x, w) => Math.floor((x - L) / ((w - L - R) / d.limit)),
      draw(w, ht) {
        const k = team(), tk = ticks(Math.max(...bars.flat().map((o) => o.runs + (o.wickets ? 2 : 0)), 4)), col = (w - L - R) / d.limit, y = (v) => ht - B - (v / tk.at(-1)) * (ht - B - T), bw = Math.min(56, col - Math.min(10, col * 0.2)), sel = this.get();
        return frame(w, ht, tk, everyOver(1).map((i) => [L + col * (i - 0.5), i]), y) + bars[k].map((o, i) => { const cx = L + col * (i + 0.5), top = y(o.runs), r = Math.min(4, ht - B - top);
          return `<path d="M${cx - bw / 2} ${ht - B}V${top + r}q0 ${-r} ${r} ${-r}H${cx + bw / 2 - r}q${r} 0 ${r} ${r}V${ht - B}Z" class="g-bar g${k}${i === sel ? ' on' : ''}"/>${Array.from({ length: o.wickets }, (_, j) => dot(cx, top - 9 - j * 11, k, 4.5)).join('')}`; }).join('');
      },
    },
    worm: {
      title: 'Worm', name: 'Score ball by ball', unit: 'Runs', max: maxBall, get: ballSel, set: (v) => { st.ball = v; },
      read: () => [`At ${overs(ballSel())} ov`, sides((k) => { const s = scoreAt(steps[k], ballSel()); return `${s.runs}/${s.wkts}`; })],
      pick: (x, w) => Math.round(((x - L) / (w - L - R)) * d.limit * 6),
      draw(w, ht) {
        const tk = ticks(Math.max(...steps.map((s) => s.at(-1).runs))), X = (n) => L + (n / (d.limit * 6)) * (w - L - R), y = (v) => ht - B - (v / tk.at(-1)) * (ht - B - T), at = ballSel();
        return frame(w, ht, tk, everyOver(0).map((i) => [X(i * 6), i]), y) + cursor(X(at), ht) + steps.map((s, k) => line(s.map((p) => [X(p.n), y(p.runs)]), k)).join('')
          + steps.map((s, k) => s.filter((p) => p.wicket).map((p) => dot(X(p.n), y(p.runs), k)).join('')).join('');
      },
    },
    rate: {
      title: 'Run rate', name: 'Runs an over', unit: 'Runs an over', max: () => rateEnds().length - 1, get: rateSel, set: (v) => { st.rate = v; },
      read() { const n = rateEnds()[rateSel()]; return n ? [`After ${overs(n)} ov`, sides((k) => rateAt(k, n)?.rate.toFixed(1) ?? '–')] : ['No balls yet', '']; },
      pick(x, w) { const n = ((x - L) / (w - L - R)) * d.limit * 6, e = rateEnds(); return e.reduce((best, v, i) => (Math.abs(v - n) < Math.abs(e[best] - n) ? i : best), 0); },
      draw(w, ht) {
        const tk = ticks(Math.ceil(Math.max(...rates.flat().map((r) => r.rate), 4))), X = (n) => L + (n / (d.limit * 6)) * (w - L - R), y = (v) => ht - B - (v / tk.at(-1)) * (ht - B - T), n = rateEnds()[rateSel()];
        return frame(w, ht, tk, everyOver(0).map((i) => [X(i * 6), i]), y) + (n ? cursor(X(n), ht) : '') + rates.map((r, k) => line(r.map((p) => [X(p.n), y(p.rate)]), k) + r.map((p) => dot(X(p.n), y(p.rate), k, 4)).join('')).join('');
      },
    },
    win: {
      title: 'Win percentage', name: 'Chance of winning after each ball', unit: '%', max: () => win().length - 1, get: () => clamp(st.win ?? 1e9, 0, win().length - 1), set: (v) => { st.win = v; },
      read() { const i = this.get(), p = Math.round(win()[i].p), n = i <= d.inns[0].length ? steps[0][i].n : steps[1][i - d.inns[0].length].n;
        return [i ? `${d.sides[i <= d.inns[0].length ? 0 : 1].short} batting, ${overs(n)} ov` : 'Start', `${d.sides[0].short} ${p}% · ${d.sides[1].short} ${100 - p}%`]; },
      span: () => Math.max(win().length - 1, d.limit * 12),
      pick(x, w) { return Math.round(((x - L) / (w - L - R)) * this.span()); },
      draw(w, ht) {
        const pts = win(), n = this.span(), X = (i) => L + (i / n) * (w - L - R), y = (v) => ht - B - (v / 100) * (ht - B - T), half = d.inns[0].length, two = d.inns.length > 1, id = `gw${Math.round(w)}x${Math.round(ht)}`;
        const area = `M${X(0)} ${y(50)}${pts.map((p, i) => `L${X(i).toFixed(1)} ${y(p.p).toFixed(1)}`).join('')}L${X(pts.length - 1)} ${y(50)}Z`;
        return `<defs><clipPath id="${id}a"><rect x="0" y="0" width="${w}" height="${y(50)}"/></clipPath><clipPath id="${id}b"><rect x="0" y="${y(50)}" width="${w}" height="${ht}"/></clipPath></defs>`
          + frame(w, ht, [0, 25, 50, 75, 100], [[X(two ? half / 2 : n / 4), `${d.sides[0].short} innings`], ...(two ? [[X((half + n) / 2), `${d.sides[1].short} innings`]] : [])], y)
          + `<path d="${area}" class="g-area g0" clip-path="url(#${id}a)"/><path d="${area}" class="g-area g1" clip-path="url(#${id}b)"/>${two ? `<line x1="${X(half)}" x2="${X(half)}" y1="${T}" y2="${ht - B}" class="g-split"/>` : ''}${cursor(X(this.get()), ht)}`
          + `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${y(p.p).toFixed(1)}`).join('')}" class="g-line g-ink"/>`;
      },
    },
  };

  const legend = () => h('div', { class: 'g-key' }, d.sides.map((s, k) => h('span', {}, h('i', { class: `g${k}` }), s.short)));
  function graph(kind, full) {
    const K = KIND[kind], read = h('p', { class: 'g-read' }), box = h('div', { class: 'g-plot', role: 'slider', tabindex: '0', 'aria-label': `${K.title}. ${K.name}`, 'aria-valuemin': '0' }), pick = kind === 'manhattan' ? h('div', { class: 'g-teams', role: 'group', 'aria-label': 'Team' }) : null;
    const teamBtns = pick ? [0, 1].map((k) => h('button', { type: 'button', class: `g${k}`, onclick: () => { st.team = k; st.over = null; refresh(); } }, d.sides[k].short)) : []; pick?.append(...teamBtns);
    const draw = () => {
      const w = box.clientWidth, ht = box.clientHeight; if (!w || !ht) return;
      box.innerHTML = `<svg width="${w}" height="${ht}" viewBox="0 0 ${w} ${ht}" aria-hidden="true">${K.draw(w, ht)}</svg>`;
      const [a, b] = K.read(); read.replaceChildren(h('span', {}, a), b ? h('b', {}, b) : '');
      box.setAttribute('aria-valuemax', Math.max(0, K.max())); box.setAttribute('aria-valuenow', K.get()); box.setAttribute('aria-valuetext', `${a}. ${b}`);
      teamBtns.forEach((x, k) => { x.setAttribute('aria-pressed', k === team()); x.disabled = k > last(); });
    };
    const go = (v) => { K.set(clamp(v, 0, Math.max(0, K.max()))); refresh(); };
    // on an upright phone the full-screen graph lies on its side, so its x runs down the screen
    const turned = (r) => full && Math.abs(r.width - box.clientWidth) > 1;
    const move = (e) => { if (e.pointerType === 'mouse' || e.type === 'pointerdown' || e.buttons) { const r = box.getBoundingClientRect(); go(K.pick(turned(r) ? e.clientY - r.top : e.clientX - r.left, box.clientWidth)); } };
    box.onpointerdown = move; box.onpointermove = move;
    box.onkeydown = (e) => { const v = { ArrowLeft: K.get() - 1, ArrowDown: K.get() - 1, ArrowRight: K.get() + 1, ArrowUp: K.get() + 1, Home: 0, End: K.max() }[e.key]; if (v !== undefined) { e.preventDefault(); go(v); } };
    const ro = new ResizeObserver(draw); ro.observe(box); live.add(draw);
    const close = h('button', { type: 'button', class: 'g-link' }, full ? 'Close' : 'Full screen'), el = h('section', { class: `card g-card${full ? ' full' : ''}` }, h('div', { class: 'g-head' }, h('h2', {}, K.title), read), pick, h('p', { class: 'g-unit' }, K.unit), box, h('div', { class: 'g-foot' }, legend(), close));
    if (kind === 'win') el.append(h('p', { class: 'g-note' }, 'An estimate worked out by the app from the score, not a prediction.'));
    return { el, btn: close, stop() { ro.disconnect(); live.delete(draw); } };
  }
  function openFull(kind) {
    const g = graph(kind, true), dlg = h('dialog', { class: 'g-full', 'aria-label': `${KIND[kind].title}, full screen` }, g.el), off = () => dlg.close();
    g.btn.onclick = off; addEventListener('hashchange', off); dlg.onclose = () => { g.stop(); removeEventListener('hashchange', off); dlg.remove(); };
    document.body.append(dlg); dlg.showModal();
  }
  const block = (kind) => { const g = graph(kind); g.btn.onclick = () => openFull(kind); return g.el; };

  const progBodies = [0, 1].map(() => h('div', { class: 'g-prog' })), progBox = [0, 1].map((k) => h('details', { open: '' }, h('summary', {}, `${k ? '2nd' : '1st'} innings`, h('small', {}, data.sides[k].name)), progBodies[k]));
  const prog = h('section', { class: 'card g-card' }, h('div', { class: 'g-head' }, h('h2', {}, 'Innings progression')), progBox);
  const drawProg = () => {
    const all = d.inns.map((b) => progression(b, d.limit)), top = Math.max(1, ...all.flat().map((p) => p.runs)), wide = Math.max(60, prog.clientWidth - 32 - 46 - 76);
    progBox.forEach((x, k) => { x.hidden = !all[k]?.length; });
    all.forEach((rows, k) => progBodies[k].replaceChildren(...rows.map((p) => { const len = Math.max(28, (p.runs / top) * wide), out = p.marks.length;
      return h('div', { class: 'g-row' }, h('span', { class: 'g-ov' }, p.label), h('span', { class: `g-track g${k}`, style: `width:${len.toFixed(0)}px`, 'aria-hidden': 'true' }, mergeMarks(p.marks.map((m) => clamp(m * len, 12, len - 12)), 27).map((m) => h('i', { style: `left:${m.at.toFixed(0)}px` }, m.n > 1 ? `${m.n}W` : 'W'))),
        h('b', {}, `${p.runs} ${p.runs === 1 ? 'run' : 'runs'}`), out ? h('span', { class: 'sr-only' }, `, ${out} ${out === 1 ? 'wicket' : 'wickets'}`) : null); })));
  };
  const more = h('div', { hidden: '' }, block('rate'), data.win ? block('win') : null), moreBtn = h('button', { type: 'button', class: 'card g-more', 'aria-expanded': 'false' }, h('span', { class: 'g-thumb', 'aria-hidden': 'true' }), h('span', {}, h('b', {}, 'See more graphs'), h('small', {}, data.win ? 'Run rate, Win percentage' : 'Run rate')), h('i', { 'aria-hidden': 'true' }));
  moreBtn.querySelector('.g-thumb').innerHTML = '<svg viewBox="0 0 48 34"><path d="M4 3v27h41" class="g-base"/><path d="M5 29C14 14 24 24 43 9" class="g-line g1"/><path d="M5 29C15 8 28 22 43 5" class="g-line g0"/></svg>';
  moreBtn.onclick = () => { more.hidden = !more.hidden; moreBtn.setAttribute('aria-expanded', !more.hidden); };
  live.add(drawProg); new ResizeObserver(drawProg).observe(prog);
  const root = h('div', { class: 'graphs' });
  root.append(block('manhattan'), block('worm'), prog, moreBtn, more);
  return { root, update(x) { load(x); refresh(); } };
}
