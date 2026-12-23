// Pictures for the match recap, drawn in the team's own colours. The sides and players are invented, so there are no photographs of them.
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const rand = (seed) => { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const safe = (c, or) => (/^#[0-9a-f]{6}$/i.test(c) ? c : or);
const mix = (c, to, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('')}`;
const SKIN = ['#e3b08a', '#c98e64', '#a86f47', '#8a5636'], HAIR = ['#1d1614', '#2e1f18', '#4a3020'];
const limb = (d, w, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const looks = (name) => { const h = hash(name); return { skin: SKIN[h % 4], hair: HAIR[(h >> 3) % 3], cut: (h >> 5) % 3, beard: (h >> 8) % 3 }; };

/** A small cartoon portrait of a player, the same every time for the same name. */
export function face(name, colors, women = false) {
  const a = safe(colors?.[0], '#2b3a78'), b = safe(colors?.[1], '#ffffff'), l = looks(name), shade = mix(l.skin, 0, 0.16);
  const back = women ? `<path d="M17 28c0-16 30-16 30 0v18H17z" fill="${l.hair}"/>` : '';
  const top = ['M18 27c-2-15 30-17 28 0-3-6-6-8-9-8-6 3-13 3-19 8z', 'M18 26c-1-16 29-16 28 0-2-5-4-7-6-8H25c-4 1-6 4-7 8z', 'M18 27c0-18 28-18 28 0-6-3-9-6-11-9-4 5-10 7-17 9z'][l.cut];
  const beard = !women && l.beard ? `<path d="M19.500 31c0 17 25 17 25 0-2 5-5 6-7 6-3-2-8-2-11 0-2 0-5-1-7-6z" fill="${l.hair}" opacity="${l.beard === 1 ? 0.9 : 0.35}"/>` : '';
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="${mix(a, 255, 0.82)}"/><g>${back}<path d="M8 64c1-13 10-17 24-17s23 4 24 17z" fill="${a}"/><path d="M25 47l7 8 7-8" fill="none" stroke="${b}" stroke-width="3"/><path d="M27 38h10v9c-2 4-8 4-10 0z" fill="${shade}"/><ellipse cx="32" cy="30" rx="13" ry="15" fill="${l.skin}"/>${beard}<path d="${top}" fill="${l.hair}"/><circle cx="27" cy="30" r="1.700" fill="#1d1614"/><circle cx="37" cy="30" r="1.700" fill="#1d1614"/><path d="M24.500 26.500h5M34.500 26.500h5" stroke="${l.hair}" stroke-width="1.600" stroke-linecap="round"/><path d="M28 37.500q4 3 8 0" fill="none" stroke="#7c2f26" stroke-width="1.700" stroke-linecap="round"/></g></svg>`;
}

/** The ground behind the players: a lit stand, the boundary boards and the grass. */
function ground(seed, a, b, grass) {
  const r = rand(seed), dots = Array.from({ length: 190 }, () => { const y = 58 + r() * 92; return `<circle cx="${(r() * 240).toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.8 + r() * 1.4).toFixed(1)}" fill="${[a, b, '#f3efe6', '#8f97b3', '#5b6485'][Math.floor(r() * 5)]}" opacity="${(0.35 + r() * 0.45).toFixed(2)}"/>`; }).join('');
  const lights = (x) => `<path d="M${x} 56V22" stroke="#6d7699" stroke-width="3"/><rect x="${x - 17}" y="10" width="34" height="15" rx="2" fill="#dfe6ff"/><path d="M${x - 17} 17.500h34M${x - 6} 10v15M${x + 6} 10v15" stroke="#8f9ac4" stroke-width="1.200"/>`;
  return `<rect width="240" height="300" fill="#1c2747"/>${lights(38)}${lights(202)}<path d="M0 60Q120 42 240 60V160H0z" fill="#2a3559"/>${dots}<rect y="150" width="240" height="16" fill="${mix(a, 0, 0.25)}"/><path d="M0 153h240" stroke="${b}" stroke-width="2"/><rect y="166" width="240" height="134" fill="${grass}"/><path d="M0 206h240M0 262h240" stroke="#fff" stroke-width="22" opacity=".05"/>`;
}
const shoe = (x, y, turn = 0) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="6.500" fill="#fff" transform="rotate(${turn} ${x} ${y})"/><path d="M${x - 11} ${y + 5}h22" stroke="#aeb5c9" stroke-width="2" transform="rotate(${turn} ${x} ${y})"/>`;
const head = (x, y, l, women) => `${women ? `<path d="M${x - 12} ${y - 6}q-16 10-12 34" fill="none" stroke="${l.hair}" stroke-width="9" stroke-linecap="round"/>` : ''}<path d="M${x - 6} ${y + 10}h12v14h-12z" fill="${mix(l.skin, 0, 0.16)}"/><ellipse cx="${x}" cy="${y}" rx="14" ry="16.500" fill="${l.skin}"/>`;
const smile = (x, y) => `<circle cx="${x - 5}" cy="${y}" r="1.700" fill="#1d1614"/><circle cx="${x + 5}" cy="${y}" r="1.700" fill="#1d1614"/><path d="M${x - 5} ${y + 7}q5 5 10 0" fill="#fff" stroke="#7c2f26" stroke-width="1.500"/>`;
const cap = (x, y, a, b, way = 1) => `<path d="M${x - 15} ${y - 5}c0-18 30-18 30 0z" fill="${a}"/><path d="M${x} ${y - 5}h${22 * way}" stroke="${b}" stroke-width="4" stroke-linecap="round"/>`;

function batter(a, b, l, women) {
  const kit = mix(a, 0, 0.12), dark = mix(a, 0, 0.45), pad = (d, x, y, t) => `${limb(d, 25, '#f4f1ea')}${limb(d, 1.500, '#c9c4b8')}<ellipse cx="${x}" cy="${y}" rx="14" ry="11" fill="#fff" stroke="#c9c4b8" stroke-width="1.500" transform="rotate(${t} ${x} ${y})"/>`;
  return `<ellipse cx="120" cy="276" rx="66" ry="8" fill="#000" opacity=".22"/><g>${shoe(72, 270, -6)}${shoe(164, 270, 4)}${limb('M112 186L90 220', 25, dark)}${pad('M88 224L78 258', 89, 222, 18)}${limb('M130 186L150 218', 25, dark)}${pad('M151 222L158 258', 151, 220, -12)}
<path d="M176 74L214 14" stroke="#e2bd82" stroke-width="17" stroke-linecap="round"/><path d="M180 72L212 21" stroke="#c99c5b" stroke-width="2"/><path d="M160 100L178 71" stroke="#2b2f3e" stroke-width="7" stroke-linecap="round"/>
${limb('M144 118L172 122', 21, a)}${limb('M172 122L168 92', 13, l.skin)}<path d="M92 120q4-14 22-14h20q18 0 20 14l-10 34 2 40q-24 8-48 0l2-40z" fill="${a}"/><path d="M98 130l8 26-2 38M148 130l-8 26 2 38" fill="none" stroke="${b}" stroke-width="4"/><path d="M98 188q24 8 48 0v8q-24 8-48 0z" fill="${dark}"/>
${head(124, 88, l, women)}${smile(127, 90)}<path d="M105 86c-2-32 40-32 39-2l3 3h-26z" fill="${kit}"/><path d="M126 60v22" stroke="${b}" stroke-width="4"/><path d="M121 88h29M121 96h26M123 104h20M148 86l-6 20" fill="none" stroke="#39405a" stroke-width="2"/>
${limb('M100 122L122 144', 21, kit)}${limb('M122 144L160 106', 13, l.skin)}<circle cx="166" cy="93" r="11" fill="#fff" stroke="#c9c4b8" stroke-width="1.500"/><circle cx="160" cy="106" r="11" fill="#fff" stroke="#c9c4b8" stroke-width="1.500"/></g>`;
}
function bowler(a, b, l, women) {
  const kit = mix(a, 0, 0.12), dark = mix(a, 0, 0.45);
  return `<ellipse cx="112" cy="280" rx="70" ry="7" fill="#000" opacity=".22"/>${shoe(196, 232, 40)}${limb('M130 184L160 206L186 226', 24, mix(a, 0, 0.55))}${shoe(48, 266, -8)}${limb('M112 184L80 208L58 254', 25, dark)}
${limb('M100 116L74 100L58 122', 19, kit)}${limb('M66 110L58 124', 13, l.skin)}<path d="M92 122q2-16 20-16l22-2q18 0 18 16l-8 34 0 40q-24 8-46-2l0-36z" fill="${a}"/><path d="M98 134l5 24-1 36M146 128l-7 30v36" fill="none" stroke="${b}" stroke-width="4"/>
${head(112, 82, l, women)}${smile(107, 84)}${women ? `<path d="M97 80c-3-26 32-26 30 0-10-6-20-8-30 0z" fill="${l.hair}"/>` : cap(112, 80, dark, b, -1)}${limb('M142 116L164 88', 21, kit)}${limb('M164 88L172 50', 13, l.skin)}<circle cx="173" cy="38" r="10" fill="#f6f3ec"/><path d="M167 32q8 5 5 15" fill="none" stroke="#c2263a" stroke-width="1.800"/>`;
}
function winners(a, b, c, d, women, seed) {
  const r = rand(seed), one = (x, way, k1, k2, l) => { const dk = mix(k1, 0, 0.45), kit = mix(k1, 0, 0.12), X = (v) => x + v * way;
    return `<ellipse cx="${x}" cy="280" rx="38" ry="6" fill="#000" opacity=".22"/>${shoe(X(-16), 274)}${shoe(X(18), 274)}${limb(`M${X(-8)} 194L${X(-15)} 264`, 24, dk)}${limb(`M${X(10)} 194L${X(17)} 264`, 24, dk)}${limb(`M${X(-24)} 128L${X(-38)} 158L${X(-22)} 176`, 19, kit)}
<path d="M${x - 29} 126q2-16 20-16h18q18 0 20 16l-7 36 2 38q-24 8-48 0l2-38z" fill="${k1}"/><path d="M${x - 23} 132l6 30-2 36M${x + 23} 132l-6 30 2 36" fill="none" stroke="${k2}" stroke-width="4"/>${head(x, 90, l, women)}${smile(X(2), 92)}${women ? `<path d="M${x - 15} 88c-3-26 33-26 30 0-10-7-20-7-30 0z" fill="${l.hair}"/>` : cap(x, 88, dk, k2, way)}${limb(`M${X(24)} 124L${X(38)} 98`, 20, kit)}${limb(`M${X(38)} 98L${X(48)} 62`, 13, l.skin)}<circle cx="${X(49)}" cy="56" r="8.500" fill="${l.skin}"/>`; };
  const bits = Array.from({ length: 34 }, () => `<rect x="${(r() * 236).toFixed(0)}" y="${(r() * 210).toFixed(0)}" width="6" height="3.500" fill="${[a, b, '#ffd166', '#fff'][Math.floor(r() * 4)]}" transform="rotate(${(r() * 180).toFixed(0)} ${(r() * 200).toFixed(0)} 100)"/>`).join('');
  return `${bits}${one(70, 1, a, b, looks(`${seed}a`))}${one(170, -1, c, d, looks(`${seed}b`))}`;
}
/** One picture of the recap: the winners, a batter or a bowler. */
export function picture({ kind, colors, other, women, name = '' }) {
  const a = safe(colors?.[0], '#2b3a78'), b = safe(colors?.[1], '#ffffff'), seed = hash(kind + name + a), l = looks(name);
  const art = kind === 'bat' ? batter(a, b, l, women) : kind === 'bowl' ? bowler(a, b, l, women) : winners(a, b, safe(other?.[0], a), safe(other?.[1], b), women, seed);
  return `<svg viewBox="0 0 240 300" aria-hidden="true" preserveAspectRatio="xMidYMid slice">${ground(seed, a, b, kind === 'bowl' ? '#5a8a3c' : '#4f8f45')}${art}</svg>`;
}
