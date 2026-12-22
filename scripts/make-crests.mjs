// Draws an original shield crest per team from its colours and emblem (data lives in src/game.js).
// Run: node scripts/make-crests.mjs   -> writes public/teams/<slug>.svg
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { TEAMS } from '../src/game.js';

const star = (cx, cy, r, fill) => {
  const pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r * 0.42 : r; return `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`; });
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
};
const ray = (n, r1, r2, cx = 32, cy = 24) => Array.from({ length: n }, (_, i) => { const a = (i * 2 * Math.PI) / n; return `M${(cx + r1 * Math.cos(a)).toFixed(1)} ${(cy + r1 * Math.sin(a)).toFixed(1)}L${(cx + r2 * Math.cos(a)).toFixed(1)} ${(cy + r2 * Math.sin(a)).toFixed(1)}`; }).join('');

const EMBLEMS = {
  wheel: (c1, c2) => `<circle cx="32" cy="24" r="10.5" fill="none" stroke="${c2}" stroke-width="2.4"/><circle cx="32" cy="24" r="2.4" fill="${c2}"/><path d="${ray(12, 2.4, 10)}" stroke="${c2}" stroke-width="1.6"/>`,
  cross: (c1, c2) => [[32, 10, 4.6], [23, 23, 4.2], [41, 21, 4.2], [32, 37, 4.6]].map(([x, y, r]) => star(x, y, r, c2)).join('') + star(37.5, 29, 2.4, c2),
  wave: (c1, c2) => [16, 24, 32].map((y, i) => `<path d="M16 ${y}q4-5 8 0t8 0 8 0 8 0" stroke="${c2}" stroke-width="${3 - i * 0.4}" fill="none" stroke-linecap="round"/>`).join(''),
  crown: (c1, c2) => `<path d="M18 35l3-17 8 8 3-11 3 11 8-8 3 17Z" fill="${c2}"/><circle cx="21" cy="16" r="2" fill="${c2}"/><circle cx="32" cy="10" r="2" fill="${c2}"/><circle cx="43" cy="16" r="2" fill="${c2}"/>`,
  star: (c1, c2) => star(32, 24, 14, c2),
  six: (c1, c2) => `<text x="32" y="36" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="32" fill="${c2}">6</text>`,
  rose: (c1, c2) => Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; return `<circle cx="${(32 + 8 * Math.cos(a)).toFixed(1)}" cy="${(24 + 8 * Math.sin(a)).toFixed(1)}" r="6" fill="${c2}"/>`; }).join('') + `<circle cx="32" cy="24" r="4.5" fill="${c1}"/><circle cx="32" cy="24" r="2" fill="${c2}"/>`,
  petals: (c1, c2) => Array.from({ length: 8 }, (_, i) => `<ellipse cx="32" cy="24" rx="3.4" ry="11" fill="${c2}" transform="rotate(${i * 45} 32 24)" opacity="${i % 2 ? 0.7 : 1}"/>`).join('') + `<circle cx="32" cy="24" r="4.2" fill="${c1}"/>`,
  chevron: (c1, c2) => [11, 20, 29].map((y) => `<path d="M20 ${y}l12 8 12-8" stroke="${c2}" stroke-width="4.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join(''),
  diamond: (c1, c2) => `<polygon points="32,9 45,24 32,39 19,24" fill="${c2}"/><polygon points="32,16 39,24 32,32 25,24" fill="${c1}"/>`,
  crescent: (c1, c2) => `<circle cx="30" cy="24" r="12" fill="${c2}"/><circle cx="35" cy="22" r="10" fill="${c1}"/>` + star(41, 21, 4.4, c2),
  fern: (c1, c2) => `<path d="M32 38V9" stroke="${c2}" stroke-width="2.2" stroke-linecap="round"/>` + [34, 28, 22, 16, 11].map((y, i) => `<path d="M32 ${y}l${-(11 - i * 1.6).toFixed(1)} -6M32 ${y}l${(11 - i * 1.6).toFixed(1)} -6" stroke="${c2}" stroke-width="2.4" stroke-linecap="round"/>`).join(''),
  bat: (c1, c2) => `<g transform="rotate(35 32 24)"><rect x="28.5" y="7" width="7" height="22" rx="3" fill="${c2}"/><rect x="30.5" y="28" width="3" height="9" rx="1.5" fill="${c2}"/></g><circle cx="42" cy="34" r="4.6" fill="${c2}"/><path d="M39.4 32q2.6 2.4 5.2 0" stroke="${c1}" stroke-width="1" fill="none"/>`,
  sun: (c1, c2) => `<circle cx="32" cy="24" r="7.5" fill="${c2}"/><path d="${ray(10, 11, 15.5)}" stroke="${c2}" stroke-width="2.6" stroke-linecap="round"/>`,
  stumps: (c1, c2) => [23, 32, 41].map((x) => `<rect x="${x - 1.8}" y="14" width="3.6" height="24" rx="1.6" fill="${c2}"/>`).join('') + `<path d="M22 10.5h9M33 10.5h9" stroke="${c2}" stroke-width="2.6" stroke-linecap="round"/>`,
  tower: (c1, c2) => `<path d="M20 38V17h-2v-7h5v3h5v-3h8v3h5v-3h5v7h-2v21Z" fill="${c2}"/><path d="M27.5 38v-8a4.5 4.5 0 0 1 9 0v8Z" fill="${c1}"/>`,
  flame: (c1, c2) => `<path d="M33 8c2 7 11 11 11 20a12 12 0 0 1-24 0c0-5 3-8 5-11 1 3 2 4 4 5 1-5 1-9 4-14Z" fill="${c2}"/><path d="M32 25c2 3 5 5 5 8a5 5 0 0 1-10 0c0-3 3-5 5-8Z" fill="${c1}"/>`,
  arch: (c1, c2) => `<path d="M17 38V20Q17 15 24 13 30 12 32 8 34 12 40 13 47 15 47 20V38Z" fill="${c2}"/><path d="M23 38V25q0-4 5-5 3-1 4-4 1 3 4 4 5 1 5 5v13Z" fill="${c1}"/>`,
  arrow: (c1, c2) => `<path d="M21 35 41 13" stroke="${c2}" stroke-width="3.6" stroke-linecap="round"/><path d="M45 9l-3.5 13L32 13.5Z" fill="${c2}"/><path d="M19 29l1 7 7 1" stroke="${c2}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  leaf: (c1, c2) => `<path d="M32 8c13 9 13 21 0 28C19 29 19 17 32 8Z" fill="${c2}"/><path d="M32 15v21M32 23l5-4M32 23l-5-4M32 30l5-4M32 30l-5-4" stroke="${c1}" stroke-width="1.8" stroke-linecap="round"/>`,
  mountain: (c1, c2) => `<path d="M15 37 28 14l7 12 4-6 10 17Z" fill="${c2}"/>`,
  ball: (c1, c2) => `<circle cx="32" cy="24" r="13" fill="${c2}"/><path d="M27 12.5q7 11.5 0 23M37 12.5q-7 11.5 0 23" stroke="${c1}" stroke-width="1.8" fill="none" stroke-dasharray="2.6 1.8"/>`,
  bolt: (c1, c2) => `<path d="M37 7 23 27h9l-5 13 15-21h-9l4-12Z" fill="${c2}"/>`,
};

/** The second colour where it can be read on the first, otherwise white or near-black. */
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const inkOn = (c1, c2, min) => (contrast(c1, c2) >= min ? c2 : ['#ffffff', '#12142a'].sort((a, b) => contrast(c1, b) - contrast(c1, a))[0]);

const crest = ({ name, short, crest: { emblem, c1, c2 } }) => {
  const size = short.length > 3 ? 9.5 : short.length === 3 ? 11 : 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${name} crest"><path d="M8 5h48v27c0 14-10 22-24 27C18 54 8 46 8 32Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/>${EMBLEMS[emblem](c1, inkOn(c1, c2, 2.6))}<text x="32" y="51" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="${size}" fill="${inkOn(c1, c2, 4)}" letter-spacing=".5">${short}</text></svg>\n`;
};

const dir = new URL('../public/teams/', import.meta.url);
mkdirSync(dir, { recursive: true });
const keep = new Set(TEAMS.map((t) => `${t.slug}.svg`));
for (const f of readdirSync(dir)) if (f.endsWith('.svg') && !keep.has(f)) unlinkSync(new URL(f, dir)); // drop crests of teams that no longer exist
for (const t of TEAMS) writeFileSync(new URL(`${t.slug}.svg`, dir), crest(t));
console.log(`wrote ${TEAMS.length} crests`);
