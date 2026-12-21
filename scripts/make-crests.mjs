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
  chevron: (c1, c2) => [14, 24, 34].map((y) => `<path d="M19 ${y}l13 9 13-9" stroke="${c2}" stroke-width="4.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join(''),
  diamond: (c1, c2) => `<polygon points="32,9 45,24 32,39 19,24" fill="${c2}"/><polygon points="32,16 39,24 32,32 25,24" fill="${c1}"/>`,
  crescent: (c1, c2) => `<circle cx="30" cy="24" r="12" fill="${c2}"/><circle cx="35" cy="22" r="10" fill="${c1}"/>` + star(41, 21, 4.4, c2),
  fern: (c1, c2) => `<path d="M32 38V9" stroke="${c2}" stroke-width="2.2" stroke-linecap="round"/>` + [34, 28, 22, 16, 11].map((y, i) => `<path d="M32 ${y}l${-(11 - i * 1.6).toFixed(1)} -6M32 ${y}l${(11 - i * 1.6).toFixed(1)} -6" stroke="${c2}" stroke-width="2.4" stroke-linecap="round"/>`).join(''),
  bat: (c1, c2) => `<g transform="rotate(35 32 24)"><rect x="28.5" y="7" width="7" height="22" rx="3" fill="${c2}"/><rect x="30.5" y="28" width="3" height="9" rx="1.5" fill="${c2}"/></g><circle cx="42" cy="34" r="4.6" fill="${c2}"/><path d="M39.4 32q2.6 2.4 5.2 0" stroke="${c1}" stroke-width="1" fill="none"/>`,
  sun: (c1, c2) => `<circle cx="32" cy="24" r="7.5" fill="${c2}"/><path d="${ray(10, 11, 15.5)}" stroke="${c2}" stroke-width="2.6" stroke-linecap="round"/>`,
  bolt: (c1, c2) => `<path d="M37 7 23 27h9l-5 13 15-21h-9l4-12Z" fill="${c2}"/>`,
};

const crest = ({ name, short, crest: { emblem, c1, c2 } }) => {
  const size = short.length > 3 ? 9.5 : short.length === 3 ? 11 : 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${name} crest"><path d="M8 5h48v27c0 14-10 22-24 27C18 54 8 46 8 32Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/>${EMBLEMS[emblem](c1, c2)}<text x="32" y="51" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="${size}" fill="${c2}" letter-spacing=".5">${short}</text></svg>\n`;
};

const dir = new URL('../public/teams/', import.meta.url);
mkdirSync(dir, { recursive: true });
const keep = new Set(TEAMS.map((t) => `${t.slug}.svg`));
for (const f of readdirSync(dir)) if (f.endsWith('.svg') && !keep.has(f)) unlinkSync(new URL(f, dir)); // drop crests of teams that no longer exist
for (const t of TEAMS) writeFileSync(new URL(`${t.slug}.svg`, dir), crest(t));
console.log(`wrote ${TEAMS.length} crests`);
