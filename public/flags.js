// Small flags for the rankings, drawn in code: a 60 by 60 square that the page rounds off. The West Indies side has no country flag, so it gets a palm and the sun.
const box = (x, y, w, h, c) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${c}"/>`;
const rows = (...c) => c.map((x, i) => box(0, (60 / c.length) * i, 60, 60 / c.length + (i < c.length - 1 ? 0.5 : 0), x)).join('');
const cols = (...c) => c.map((x, i) => box((60 / c.length) * i, 0, 60 / c.length + (i < c.length - 1 ? 0.5 : 0), 60, x)).join('');
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const star = (x, y, r, c, turn = 0, n = 5) => `<path d="M${Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI * (i / n - 0.5) + turn, k = i % 2 ? r * (n > 5 ? 0.6 : 0.4) : r; return `${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k).toFixed(1)}`; }).join('L')}z" fill="${c}"/>`;
const jack = `<svg width="32" height="30" viewBox="0 0 32 30">${box(0, 0, 32, 30, '#012169')}<path d="M0 0l32 30M32 0L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l32 30M32 0L0 30" stroke="#c8102e" stroke-width="2.4"/><path d="M16 0v30M0 15h32" stroke="#fff" stroke-width="9"/><path d="M16 0v30M0 15h32" stroke="#c8102e" stroke-width="5"/></svg>`;
const bird = (c) => `<path d="M34 8c6 2 8 7 14 8-3 2-4 5-8 6 1 3-1 6-3 8-1-4-4-6-5-10-3-1-5-3-6-6 4 1 7-2 8-6z" fill="${c}"/>`;
const FLAGS = {
  india: rows('#ff9933', '#fff', '#138808') + `<circle cx="30" cy="30" r="7.500" fill="none" stroke="#000088" stroke-width="1.600"/>${dot(30, 30, 1.6, '#000088')}<path d="M30 23v14M23 30h14M25 25l10 10M35 25L25 35" stroke="#000088" stroke-width=".8"/>`,
  australia: box(0, 0, 60, 60, '#012169') + jack + star(16, 45, 7, '#fff', 0, 7) + star(46, 11, 4, '#fff', 0, 7) + star(38, 27, 4, '#fff', 0, 7) + star(54, 24, 4, '#fff', 0, 7) + star(46, 47, 4.5, '#fff', 0, 7),
  'new-zealand': box(0, 0, 60, 60, '#012169') + jack + [[46, 12, 5], [38, 28, 5], [54, 25, 4.5], [46, 47, 5.5]].map(([x, y, r]) => star(x, y, r + 1.6, '#fff') + star(x, y, r, '#c8102e')).join(''),
  england: box(0, 0, 60, 60, '#fff') + box(24, 0, 12, 60, '#ce1124') + box(0, 24, 60, 12, '#ce1124'),
  'south-africa': box(0, 0, 60, 30, '#e03c31') + box(0, 30, 60, 30, '#001489') + '<path d="M0 0l30 30L0 60M28 30h32" fill="none" stroke="#fff" stroke-width="20"/><path d="M0 0l30 30L0 60M28 30h32" fill="none" stroke="#007749" stroke-width="12"/><path d="M0 11l19 19L0 49z" fill="#000" stroke="#ffb81c" stroke-width="4"/>',
  pakistan: box(0, 0, 60, 60, '#01411c') + box(0, 0, 13, 60, '#fff') + dot(35, 31, 14, '#fff') + dot(39, 27, 12.5, '#01411c') + star(44, 22, 5.5, '#fff', 0.5),
  'sri-lanka': box(0, 0, 60, 60, '#ffb700') + box(4, 5, 8, 50, '#00534e') + box(12, 5, 8, 50, '#df7500') + box(24, 5, 31, 50, '#941e32') + '<path d="M30 45V33l3-4-2-6 5-4 5 3v5h7l3-6-2-4 4 2-1 8-3 4v14h-4V36h-7l-3 9zM29 15v14" fill="#ffb700" stroke="#ffb700" stroke-width="1.500"/>',
  afghanistan: cols('#000', '#d32011', '#007a36') + '<circle cx="30" cy="30" r="9" fill="none" stroke="#fff" stroke-width="2"/><path d="M25 35v-5l5-5 5 5v5z" fill="#fff"/>',
  bangladesh: box(0, 0, 60, 60, '#006a4e') + dot(28, 30, 15, '#f42a41'),
  'west-indies': box(0, 0, 60, 60, '#7b0f33') + dot(41, 19, 8, '#ffc72c') + box(0, 46, 60, 14, '#1f7fbf') + '<path d="M18 50q14-7 28 0z" fill="#f3d9a4"/><path d="M30 48q1-14-3-24" fill="none" stroke="#8a5a2b" stroke-width="3.500"/><path d="M27 25q-9-8-16 2 9-4 16-2zM27 25q-2-12-13-10 9 2 13 10zM27 25q4-11 14-7-9 0-14 7zM27 25q9-3 14 6-7-6-14-6z" fill="#2fa84f"/>',
  ireland: cols('#169b62', '#fff', '#ff883e'),
  zimbabwe: rows('#006400', '#ffd200', '#d40000', '#000', '#d40000', '#ffd200', '#006400') + `<path d="M0 0l32 30L0 60z" fill="#fff" stroke="#000" stroke-width="2"/>${star(12, 30, 9, '#d40000')}${star(12, 30, 4.5, '#ffd200')}`,
  scotland: box(0, 0, 60, 60, '#005eb8') + '<path d="M0 0l60 60M60 0L0 60" stroke="#fff" stroke-width="11"/>',
  netherlands: rows('#ae1c28', '#fff', '#21468b'),
  usa: rows(...Array.from({ length: 13 }, (_, i) => (i % 2 ? '#fff' : '#b31942'))) + box(0, 0, 33, 32.3, '#0a3161') + [5, 12, 19, 26].flatMap((y) => [5, 13, 21, 29].map((x) => star(x, y + 0.5, 2.8, '#fff'))).join(''),
  uae: rows('#00732f', '#fff', '#000') + box(0, 0, 16, 60, '#ff0000'),
  nepal: box(0, 0, 60, 60, '#eef0f5') + `<path d="M16 5l30 24H27l20 24H16z" fill="#dc143c" stroke="#003893" stroke-width="3.500" stroke-linejoin="round"/>${star(25, 43, 6, '#fff', 0, 9)}<path d="M19 20a6 6 0 0 0 12 0 7 7 0 0 1-12 0z" fill="#fff"/>`,
  oman: rows('#fff', '#db161b', '#008000') + box(0, 0, 18, 60, '#db161b') + '<path d="M5 7l8 10M13 7L5 17" stroke="#fff" stroke-width="2"/>',
  namibia: '<path d="M0 0h60L0 60z" fill="#003580"/><path d="M60 0v60H0z" fill="#009543"/><path d="M-4 64L64-4" stroke="#fff" stroke-width="20"/><path d="M-4 64L64-4" stroke="#d21034" stroke-width="14"/>' + star(15, 16, 9, '#ffce00', 0, 12),
  canada: box(0, 0, 60, 60, '#fff') + box(0, 0, 13, 60, '#d80621') + box(47, 0, 13, 60, '#d80621') + '<path d="M30 14l3 6 4-2-2 9 5-4 1 3 5-1-2 5 2 2-9 6 1 4-7-1v7h-2v-7l-7 1 1-4-9-6 2-2-2-5 5 1 1-3 5 4-2-9 4 2z" fill="#d80621"/>',
  thailand: box(0, 0, 60, 60, '#a51931') + box(0, 10, 60, 40, '#fff') + box(0, 20, 60, 20, '#2d2a4a'),
  'papua-new-guinea': '<path d="M0 0h60v60z" fill="#ce1126"/><path d="M0 0l60 60H0z" fill="#000"/>' + bird('#fcd116') + [[15, 34, 2.5], [9, 42, 2.5], [22, 41, 2.5], [15, 51, 3]].map(([x, y, r]) => star(x, y, r, '#fff')).join(''),
  uganda: rows('#000', '#fcdc04', '#d90000', '#000', '#fcdc04', '#d90000') + dot(30, 30, 10, '#fff') + '<path d="M29 38v-7l-3-4 1-5 4 1 1 4 3 3-2 4-2 4z" fill="#555"/><path d="M27 21l3-3 2 4z" fill="#d90000"/>',
};
export const flag = (key) => (Object.hasOwn(FLAGS, key) ? `<svg viewBox="0 0 60 60" aria-hidden="true">${FLAGS[key]}</svg>` : '');
