// Pure cricket logic: no I/O, fully unit-testable.
export const BUCKETS = ['0-5', '6-10', '11+'];

/* ---- teams, squads and the fixture schedule (pure data, shared with the browser) ---- */
// Squads are fictional and generated deterministically: every match here is simulated.
const POOLS = {
  ind: { f: ['Aarav', 'Vihaan', 'Reyansh', 'Ishaan', 'Kabir', 'Arnav', 'Dhruv', 'Yash', 'Neel', 'Tanmay', 'Parth', 'Shaurya', 'Veer', 'Advait', 'Rudra', 'Atharv', 'Krish', 'Om', 'Samar', 'Nakul', 'Harsh', 'Manav', 'Ritvik', 'Sarthak'], l: ['Mehra', 'Deshmukh', 'Pillai', 'Banerjee', 'Chaudhary', 'Kulkarni', 'Menon', 'Naidu', 'Bhatt', 'Ghosh', 'Sethi', 'Trivedi', 'Rastogi', 'Bajaj', 'Chopra', 'Hegde', 'Sinha', 'Rao', 'Dubey', 'Kapadia', 'Shetty', 'Varma', 'Solanki', 'Ahluwalia'] },
  aus: { f: ['Lachlan', 'Hamish', 'Callum', 'Riley', 'Declan', 'Flynn', 'Darcy', 'Beau', 'Jaxon', 'Harvey', 'Archie', 'Zane', 'Cooper', 'Mason'], l: ['Holloway', 'Pritchard', 'Whitlock', 'Fairbairn', 'Kingsley', 'Bannister', 'Thackeray', 'Mulgrave', 'Ashworth', 'Dunmore', 'Penhall', 'Strickland', 'Gallagher', 'Hartnett'] },
  eng: { f: ['Toby', 'Callan', 'Jasper', 'Freddie', 'Rupert', 'Ellis', 'Hugo', 'Alfie', 'Barnaby', 'Rory', 'Miles', 'Tristan', 'Wilf', 'Ned'], l: ['Ashdown', 'Pemberton', 'Hargreaves', 'Radcliffe', 'Winterbourne', 'Cartwright', 'Fenwick', 'Lockwood', 'Thornley', 'Whitcombe', 'Aldridge', 'Kettering', 'Ramsbottom', 'Sutcliffe'] },
  pak: { f: ['Zain', 'Hamza', 'Saad', 'Faizan', 'Awais', 'Talha', 'Daniyal', 'Rehan', 'Shayan', 'Arslan', 'Mubashir', 'Usman', 'Furqan', 'Adeel'], l: ['Qureshi', 'Chaudhry', 'Abbasi', 'Siddiqui', 'Mirza', 'Niazi', 'Bhatti', 'Gillani', 'Warraich', 'Cheema', 'Lodhi', 'Tareen', 'Janjua', 'Raza'] },
  sa: { f: ['Pieter', 'Johan', 'Thabo', 'Sipho', 'Wian', 'Duan', 'Ruan', 'Jaco', 'Bheki', 'Kagiso', 'Hennie', 'Stiaan', 'Neil', 'Lungi'], l: ['Venter', 'Kruger', 'Oosthuizen', 'Mthembu', 'Zondi', 'Coetzer', 'Naidoo', 'Jonker', 'Brink', 'Swanepoel', 'Mabaso', 'Louw', 'Engelbrecht', 'Botha'] },
  ban: { f: ['Tanvir', 'Rakib', 'Sabbir', 'Mehedi', 'Nayeem', 'Shoriful', 'Towhid', 'Anik'], l: ['Hossain', 'Rahman', 'Islam', 'Ahmed', 'Sarkar', 'Miah', 'Kabir', 'Chowdhury'] },
  sl: { f: ['Kasun', 'Dinuka', 'Pathum', 'Lahiru', 'Nuwan', 'Sadeera', 'Chamika', 'Isuru'], l: ['Perera', 'Fernando', 'Silva', 'Bandara', 'Jayasuriya', 'Ratnayake', 'Gunawardena', 'Herath'] },
  wi: { f: ['Kemar', 'Shamar', 'Akeem', 'Jediah', 'Kofi', 'Romario', 'Teddy', 'Alick'], l: ['Blackwood', 'Joseph', 'Charles', 'Greaves', 'Hinds', 'Braithwaite', 'Sinclair', 'Forde'] },
  afg: { f: ['Naveed', 'Farid', 'Ikram', 'Sediq', 'Wahid', 'Bashir', 'Noor', 'Khalil'], l: ['Zadran', 'Shinwari', 'Momand', 'Safi', 'Stanikzai', 'Ahmadzai', 'Ghafari', 'Omarkhil'] },
  ire: { f: ['Cian', 'Oisin', 'Fionn', 'Ronan', 'Eoin', 'Darragh', 'Tadhg', 'Lorcan'], l: ['Byrne', 'Doyle', 'Kavanagh', 'Mulligan', 'Sheehan', 'Quinlan', 'Brennan', 'Foley'] },
  zim: { f: ['Tendai', 'Tapiwa', 'Farai', 'Tinashe', 'Blessing', 'Kudzai', 'Takunda', 'Simba'], l: ['Moyo', 'Ncube', 'Dube', 'Chikore', 'Marufu', 'Sibanda', 'Gumbo', 'Mutasa'] },
  sco: { f: ['Angus', 'Euan', 'Fraser', 'Hamish', 'Ruaridh', 'Lewis', 'Gregor', 'Iain'], l: ['MacLeod', 'Sinclair', 'Buchanan', 'Drummond', 'Kerr', 'Gillespie', 'Rennie', 'Cunningham'] },
  usa: { f: ['Tyler', 'Jordan', 'Nikhil', 'Austin', 'Caleb', 'Devon', 'Ryan', 'Andre'], l: ['Brooks', 'Patel', 'Rivera', 'Hayes', 'Sullivan', 'Reddy', 'Carter', 'Nolan'] },
  jpn: { f: ['Haruto', 'Sota', 'Ren', 'Kaito', 'Yuki', 'Daiki', 'Takumi', 'Hiro'], l: ['Tanaka', 'Suzuki', 'Kobayashi', 'Nakamura', 'Yamamoto', 'Ito', 'Watanabe', 'Sato'] },
  tan: { f: ['Baraka', 'Juma', 'Amani', 'Hamisi', 'Rashidi', 'Zuberi', 'Faraji', 'Neema'], l: ['Mushi', 'Kimaro', 'Mwakyusa', 'Selemani', 'Massawe', 'Lyimo', 'Ngowi', 'Shayo'] },
  nz: { f: ['Tane', 'Hemi', 'Rawiri', 'Wiremu', 'Tama', 'Kauri', 'Ihaka', 'Rangi', 'Nikau', 'Mika', 'Tipene', 'Ariki', 'Matiu', 'Hone'], l: ['Parata', 'Tawhiri', 'Hapi', 'Kereama', 'Ngata', 'Rangihuna', 'Whaanga', 'Pomare', 'Tamihana', 'Kingi', 'Wihongi', 'Paora', 'Huata', 'Reihana'] },
};
// name, short, slug, region, crest emblem, primary and secondary colour
const DEFS = [
  ['India', 'IND', 'india', 'ind', 'wheel', '#1a5fb4', '#ff9933'],
  ['Australia', 'AUS', 'australia', 'aus', 'cross', '#00693e', '#f2c200'],
  ['Mumbai Indians', 'MI', 'mumbai-indians', 'ind', 'wave', '#0b4f9c', '#d9a21b'],
  ['Chennai Super Kings', 'CSK', 'chennai-super-kings', 'ind', 'crown', '#e0a800', '#1b3a8c'],
  ['Lahore Qalandars', 'LQ', 'lahore-qalandars', 'pak', 'star', '#1d7a3a', '#f5c542'],
  ['Karachi Kings', 'KK', 'karachi-kings', 'pak', 'crown', '#1f4aa8', '#8fd3f4'],
  ['Sydney Sixers', 'SS', 'sydney-sixers', 'aus', 'six', '#d6336c', '#ffe0ec'],
  ['Melbourne Stars', 'MS', 'melbourne-stars', 'aus', 'star', '#178a45', '#ffffff'],
  ['India U19', 'I19', 'india-u19', 'ind', 'wheel', '#3b82d6', '#d5dbe5'],
  ['Australia U19', 'A19', 'australia-u19', 'aus', 'cross', '#1e8f56', '#ffd23f'],
  ['England', 'ENG', 'england', 'eng', 'rose', '#12285c', '#d62839'],
  ['South Africa', 'SA', 'south-africa', 'sa', 'petals', '#0a7a4a', '#f4c20d'],
  ['Royal Challengers', 'RCB', 'royal-challengers', 'ind', 'chevron', '#b3121c', '#f3c969'],
  ['Kolkata Knight Riders', 'KKR', 'kolkata-knight-riders', 'ind', 'diamond', '#4b2a86', '#f0c040'],
  ['Pakistan', 'PAK', 'pakistan', 'pak', 'crescent', '#0b6b3a', '#ffffff'],
  ['New Zealand', 'NZ', 'new-zealand', 'nz', 'fern', '#161b22', '#e6e6e6'],
  ['Mumbai', 'MUM', 'mumbai', 'ind', 'bat', '#1d4e89', '#f2a900'],
  ['Delhi', 'DEL', 'delhi', 'ind', 'sun', '#1565c0', '#e53935'],
  ['Perth Scorchers', 'PS', 'perth-scorchers', 'aus', 'sun', '#f26b21', '#2b2b2b'],
  ['Brisbane Heat', 'BH', 'brisbane-heat', 'aus', 'flame', '#0f8b8d', '#ff6b35'],
  // the rest of the leagues
  ['Gujarat Titans', 'GT', 'gujarat-titans', 'ind', 'bolt', '#14213d', '#c9a227'],
  ['Punjab Kings', 'PBKS', 'punjab-kings', 'ind', 'stumps', '#c8102e', '#e8e8e8'],
  ['Rajasthan Royals', 'RR', 'rajasthan-royals', 'ind', 'tower', '#d5236f', '#ffe3f1'],
  ['Delhi Capitals', 'DC', 'delhi-capitals', 'ind', 'flame', '#17479e', '#ef1b23'],
  ['Sunrisers Hyderabad', 'SRH', 'sunrisers-hyderabad', 'ind', 'sun', '#e8590c', '#1c1c1c'],
  ['Lucknow Super Giants', 'LSG', 'lucknow-super-giants', 'ind', 'arch', '#0a6fb7', '#f28c28'],
  ['Peshawar Zalmi', 'PZ', 'peshawar-zalmi', 'pak', 'bolt', '#d4a800', '#14213d'],
  ['Islamabad United', 'IU', 'islamabad-united', 'pak', 'diamond', '#c0171d', '#ffffff'],
  ['Multan Sultans', 'MUL', 'multan-sultans', 'pak', 'sun', '#0f6b4f', '#f2c14e'],
  ['Quetta Gladiators', 'QG', 'quetta-gladiators', 'pak', 'chevron', '#4a1d7a', '#f0b429'],
  ['Hyderabad Kingsmen', 'HK', 'hyderabad-kingsmen', 'pak', 'petals', '#7a1f2b', '#f5d76e'],
  ['Rawalpindiz', 'RWP', 'rawalpindiz', 'pak', 'crescent', '#0b7285', '#ffffff'],
  ['Adelaide Strikers', 'AS', 'adelaide-strikers', 'aus', 'arrow', '#0072ce', '#ffffff'],
  ['Hobart Hurricanes', 'HH', 'hobart-hurricanes', 'aus', 'wave', '#5b2a86', '#d9c7f2'],
  ['Melbourne Renegades', 'MR', 'melbourne-renegades', 'aus', 'diamond', '#c1121f', '#111111'],
  ['Sydney Thunder', 'ST', 'sydney-thunder', 'aus', 'bolt', '#8ab800', '#14213d'],
  ['England U19', 'E19', 'england-u19', 'eng', 'rose', '#2a4a8f', '#ff6b6b'],
  ['South Africa U19', 'S19', 'south-africa-u19', 'sa', 'petals', '#148f5c', '#ffd43b'],
  ['Pakistan U19', 'P19', 'pakistan-u19', 'pak', 'crescent', '#178a50', '#ffffff'],
  ['New Zealand U19', 'N19', 'new-zealand-u19', 'nz', 'fern', '#2b3038', '#e6e6e6'],
  ['Bangladesh U19', 'B19', 'bangladesh-u19', 'ban', 'sun', '#0a6b47', '#f42a41'],
  ['Sri Lanka U19', 'SL19', 'sri-lanka-u19', 'sl', 'crown', '#1a3f8f', '#ffbe29'],
  ['West Indies U19', 'W19', 'west-indies-u19', 'wi', 'wave', '#7b1f3a', '#f5c518'],
  ['Afghanistan U19', 'AF19', 'afghanistan-u19', 'afg', 'mountain', '#1553a1', '#e03131'],
  ['Ireland U19', 'IR19', 'ireland-u19', 'ire', 'leaf', '#169b62', '#ff883e'],
  ['Zimbabwe U19', 'Z19', 'zimbabwe-u19', 'zim', 'star', '#b91c1c', '#ffd100'],
  ['Scotland U19', 'SC19', 'scotland-u19', 'sco', 'tower', '#20356b', '#b197fc'],
  ['USA U19', 'US19', 'usa-u19', 'usa', 'bolt', '#0a3161', '#e8112d'],
  ['Japan U19', 'J19', 'japan-u19', 'jpn', 'ball', '#8f0f22', '#ffffff'],
  ['Tanzania U19', 'T19', 'tanzania-u19', 'tan', 'flame', '#0f7d8c', '#fcd116'],
  ['Karnataka', 'KAR', 'karnataka', 'ind', 'crown', '#a61e22', '#ffd23f'],
  ['Tamil Nadu', 'TN', 'tamil-nadu', 'ind', 'six', '#f2b705', '#123a7a'],
  ['Bengal', 'BEN', 'bengal', 'ind', 'leaf', '#5b2d8e', '#f2c14e'],
  ['Punjab', 'PUN', 'punjab', 'ind', 'wheel', '#b4232a', '#ffffff'],
  ['Baroda', 'BRD', 'baroda', 'ind', 'diamond', '#0f766e', '#fbbf24'],
  ['Saurashtra', 'SAU', 'saurashtra', 'ind', 'wave', '#1e40af', '#fca311'],
];
const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const used = new Set();
export const TEAMS = DEFS.map(([name, short, slug, region, emblem, c1, c2]) => {
  const rng = mulberry32(hash(slug)), { f, l } = POOLS[region], players = [];
  for (let guard = 0; players.length < 11 && guard < 5000; guard++) {
    const n = `${f[Math.floor(rng() * f.length)]} ${l[Math.floor(rng() * l.length)]}`;
    if (!used.has(n)) { used.add(n); players.push(n); }
  }
  return { name, short, slug, logo: `/teams/${slug}.svg`, crest: { emblem, c1, c2 }, players };
});
const team = (slug) => TEAMS.find((t) => t.slug === slug);
/** Fictional grounds, like the squads: nothing here is a real venue, so nothing implies real seats. */
const VENUES = [
  ['Marine Drive Stadium', 'Mumbai', 'India', 52000, 'Balanced, true bounce'], ['Gateway Oval', 'Mumbai', 'India', 33000, 'Slow and low, helps spin'],
  ['Ravi Riverside Ground', 'Lahore', 'Pakistan', 27000, 'Dry, helps spin'], ['Harbourview Cricket Ground', 'Sydney', 'Australia', 48000, 'Even, pace and bounce'],
  ['Deccan Academy Ground', 'Hyderabad', 'India', 14000, 'Flat, good for batting'], ['Thames Meadow Park', 'London', 'England', 25000, 'Green, helps seam'],
  ['Lakeside Garden Stadium', 'Bengaluru', 'India', 38000, 'Flat, small boundaries'], ['Kiwi Bay Oval', 'Wellington', 'New Zealand', 31000, 'Windy, helps pace'],
  ['Maidan Club Ground', 'Mumbai', 'India', 20000, 'Balanced'], ['Swan Valley Arena', 'Perth', 'Australia', 60000, 'Fast and bouncy'],
  ['Indus Bank Stadium', 'Karachi', 'Pakistan', 34000, 'Flat, rewards timing'], ['Margalla View Ground', 'Islamabad', 'Pakistan', 21000, 'Seam early, then true'],
  ['Yarra Park Oval', 'Melbourne', 'Australia', 52000, 'Big square boundaries'], ['Torrens Gardens', 'Adelaide', 'Australia', 30000, 'Short square, long straight'],
  ['Table Bay Ground', 'Cape Town', 'South Africa', 25000, 'Swing in the air'], ['Highveld Park', 'Johannesburg', 'South Africa', 28000, 'High and fast'],
].map(([name, city, country, capacity, pitch]) => ({ name, city, country, capacity, pitch }));
/** Demo ticket stands: price per seat (demo currency) and the share of the ground each one holds. */
export const STANDS = [
  { id: 'pavilion', name: 'Pavilion Club', price: 90, share: 0.1 }, { id: 'premium', name: 'Premium Stand', price: 45, share: 0.25 },
  { id: 'general', name: 'General Stand', price: 18, share: 0.5 }, { id: 'family', name: 'Family Enclosure', price: 12, share: 0.15 },
];
export const standSeats = (venue, stand) => Math.floor(venue.capacity * stand.share);
/* The schedule: each league plays round robin rounds, so every team turns up, and the competitions take turns. */
const roundRobin = (slugs, rounds) => {
  const n = slugs.length, rest = slugs.slice(1), out = [];
  for (let r = 0; r < rounds; r++) {
    const order = [slugs[0], ...rest.slice(r % (n - 1)), ...rest.slice(0, r % (n - 1))];
    for (let i = 0; i < n / 2; i++) out.push(r % 2 ? [order[n - 1 - i], order[i]] : [order[i], order[n - 1 - i]]);
  }
  return out;
};
const league = (competition, host, rounds, slugs) => roundRobin(slugs, rounds).map(([a, b]) => ({ competition, host, pair: [a, b] }));
const tour = (host, a, b, games) => Array.from({ length: games }, () => ({ competition: 'International T20', host, pair: [a, b] }));
const BLOCKS = [
  tour('India', 'india', 'australia', 4),
  league('IPL', 'India', 4, ['mumbai-indians', 'chennai-super-kings', 'royal-challengers', 'kolkata-knight-riders', 'gujarat-titans', 'punjab-kings', 'rajasthan-royals', 'delhi-capitals', 'sunrisers-hyderabad', 'lucknow-super-giants']),
  league('PSL', 'Pakistan', 4, ['lahore-qalandars', 'karachi-kings', 'peshawar-zalmi', 'islamabad-united', 'multan-sultans', 'quetta-gladiators', 'hyderabad-kingsmen', 'rawalpindiz']),
  league('Big Bash', 'Australia', 4, ['sydney-sixers', 'melbourne-stars', 'perth-scorchers', 'brisbane-heat', 'adelaide-strikers', 'hobart-hurricanes', 'melbourne-renegades', 'sydney-thunder']),
  league('U19 World Cup', 'South Africa', 2, ['india-u19', 'australia-u19', 'england-u19', 'south-africa-u19', 'pakistan-u19', 'new-zealand-u19', 'bangladesh-u19', 'sri-lanka-u19', 'west-indies-u19', 'afghanistan-u19', 'ireland-u19', 'zimbabwe-u19', 'scotland-u19', 'usa-u19', 'japan-u19', 'tanzania-u19']),
  tour('England', 'england', 'south-africa', 4),
  tour('Pakistan', 'pakistan', 'new-zealand', 4),
  league('Domestic T20', 'India', 3, ['mumbai', 'delhi', 'karnataka', 'tamil-nadu', 'bengal', 'punjab', 'baroda', 'saurashtra']),
];
const turns = new Map();
export const FIXTURES = BLOCKS.flatMap((list, block) => list.map((m, i) => ({ ...m, at: i / list.length, block }))).sort((x, y) => x.at - y.at || x.block - y.block).map(({ competition, host, pair }) => {
  const grounds = VENUES.filter((v) => v.country === host), k = turns.get(host) ?? 0; turns.set(host, k + 1);
  return { competition, teams: pair.map(team), venue: grounds[k % grounds.length] };
});
/** The schedule loops forever, like the demo match. matchNo is 1-based; match n is innings 2n-1 and 2n. */
export const fixtureOf = (matchNo) => FIXTURES[(matchNo - 1) % FIXTURES.length];

/* A series is a league or tournament (with a points table), or a two-team international tour (with a series score and no table). */
const LEAGUES = new Set(['IPL', 'PSL', 'Big Bash', 'U19 World Cup', 'Domestic T20']);
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const seriesKey = (f) => (LEAGUES.has(f.competition) ? f.competition : `${f.teams[0].name} v ${f.teams[1].name}`);
export const SERIES = [...new Set(FIXTURES.map(seriesKey))].map((key) => {
  const mine = FIXTURES.filter((f) => seriesKey(f) === key), hasTable = LEAGUES.has(key);
  return { slug: slugOf(key), name: hasTable ? key : `${key} T20Is`, hasTable, teams: [...new Set(mine.flatMap((f) => f.teams))] };
});
export const seriesOf = (matchNo) => SERIES.find((s) => s.slug === slugOf(seriesKey(fixtureOf(matchNo))));
export const seriesOfTeam = (slug) => SERIES.find((s) => s.teams.some((t) => t.slug === slug)) ?? null;

/** Roles by batting position. Positions 7 to 11 are the bowlers the engine uses, so the labels match what happens in the match. */
const ROLES = ['Opening batter', 'Opening batter', 'Top-order batter', 'Top-order batter', 'Wicketkeeper batter', 'All-rounder', 'Fast bowler', 'Fast bowler', 'Spinner', 'Spinner', 'Fast bowler'];
export const lineup = (t) => t.players.map((name, i) => ({ name, role: ROLES[i], captain: i === 0, keeper: i === 4 }));

export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for an adjacent one, else 0. */
export function pointsFor(predicted, actual) {
  const d = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

export const oversStr = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
export const runRate = (runs, legal) => (legal ? Math.round((runs / (legal / 6)) * 100) / 100 : 0);

/** Scorecard for ONE innings from its balls. Overs count legal deliveries only. */
export function scoreboard(balls) {
  let runs = 0, wickets = 0, legal = 0;
  for (const b of balls) { runs += b.total; wickets += b.wicket ? 1 : 0; legal += b.legal ? 1 : 0; }
  return { runs, wickets, legalBalls: legal, overs: oversStr(legal), runRate: runRate(runs, legal) };
}

/* ---- the toss: who bats first is only known once the toss has happened ---- */
const TOSSES = new Map(), ORDER = new Map();
let tossLoader = null;
/** Server: where to look a toss up when this process has not seen it (e.g. another instance flipped it). */
export const setTossLoader = (fn) => { tossLoader = fn; };
export const resetTosses = () => { TOSSES.clear(); ORDER.clear(); tossLoader = null; };
export const registerToss = (matchNo, toss) => { TOSSES.set(matchNo, toss); ORDER.delete(matchNo); };
/** Client: a ball always says who batted, so the order can be learned from it even if the toss message was missed. */
export const registerBattingFirst = (matchNo, teamName) => { ORDER.set(matchNo, teamName); };
export const tossOf = (matchNo) => { let t = TOSSES.get(matchNo); if (!t && tossLoader) { t = tossLoader(matchNo); if (t) TOSSES.set(matchNo, t); } return t ?? null; };
/** A fair coin, then the winner chooses. Uses only the rng it is given. */
export function coinToss(rng, matchNo) {
  const [a, b] = fixtureOf(matchNo).teams;
  return { winner: (rng() < 0.5 ? a : b).name, decision: rng() < 0.5 ? 'bat' : 'bowl' };
}
export const tossText = (t) => `${t.winner} won the toss and chose to ${t.decision === 'bat' ? 'bat' : 'bowl'} first`;
export function battingFirst(matchNo) {
  const [a, b] = fixtureOf(matchNo).teams, t = tossOf(matchNo);
  if (t) { const winner = t.winner === b.name ? b : a, other = winner === a ? b : a; return t.decision === 'bat' ? winner : other; }
  return ORDER.get(matchNo) === b.name ? b : a; // no toss recorded (older matches): schedule order
}
const sides = (innings) => { const n = Math.ceil(innings / 2), first = battingFirst(n), [a, b] = fixtureOf(n).teams; return [first, first === a ? b : a]; };
export const battingTeam = (innings) => sides(innings)[(innings - 1) % 2];
export const bowlingTeam = (innings) => sides(innings)[innings % 2];

export function newInnings(innings, target = null) {
  return { innings, legal: 0, runs: 0, wickets: 0, striker: 0, nonStriker: 1, nextBatter: 2, target };
}

function pick(rng, table) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of table) { if ((r -= w) < 0) return v; }
  return table[table.length - 1][0];
}

const OUTCOMES = [['run0', 30], ['run1', 30], ['run2', 8], ['run3', 1], ['run4', 11], ['run6', 6], ['wicket', 5], ['wide', 4], ['noball', 2]];
const WICKETS = ['bowled', 'caught', 'lbw'];

/** Generate the next delivery from the innings state. Returns {ball, state, overDone, ended}. */
export function nextDelivery(state, rng, oversLimit) {
  return deliver(state, rng, oversLimit, battingTeam(state.innings), bowlingTeam(state.innings));
}
/** The same delivery rules for any two sides, so past matches at a ground are played by the real engine. */
export function deliver(state, rng, oversLimit, bat, bowl) {
  const over = Math.floor(state.legal / 6);
  const o = pick(rng, OUTCOMES);
  const ball = {
    innings: state.innings, over, ball: (state.legal % 6) + 1, legal: true, runs: 0, extras: 0, extraType: null,
    total: 0, wicket: false, wicketType: null, batter: bat.players[state.striker], bowler: bowl.players[6 + (over % 5)],
    dismissed: null, battingTeam: bat.name,
  };
  if (o === 'wide') Object.assign(ball, { legal: false, extras: 1, extraType: 'wd' });
  else if (o === 'noball') Object.assign(ball, { legal: false, extras: 1, extraType: 'nb', runs: pick(rng, [[0, 4], [1, 3], [4, 2], [6, 1]]) });
  else if (o === 'wicket') Object.assign(ball, { wicket: true, wicketType: pick(rng, WICKETS.map((w) => [w, 1])), dismissed: ball.batter });
  else ball.runs = Number(o.slice(3));
  ball.total = ball.runs + ball.extras;

  const s = { ...state };
  s.runs += ball.total;
  if (ball.legal) s.legal += 1;
  if (ball.wicket) { s.wickets += 1; if (s.wickets < 10) s.striker = s.nextBatter++; }
  else if (ball.runs % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  const overEnd = ball.legal && s.legal % 6 === 0;
  if (overEnd) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  const ended = s.legal >= oversLimit * 6 || s.wickets >= 10 || (s.target != null && s.runs >= s.target);
  return { ball, state: s, overDone: overEnd || ended, ended };
}

/** First over of the innings that has not started (null when the innings is complete). */
export function nextOver(state, oversLimit) {
  const o = state.legal % 6 === 0 ? state.legal / 6 : Math.floor(state.legal / 6) + 1;
  return o < oversLimit ? o : null;
}

/** Batting / bowling aggregates for a list of balls (any scope). */
export function statsOf(balls) {
  const bat = new Map(), bowl = new Map();
  const b = (n) => bat.get(n) ?? bat.set(n, { name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }).get(n);
  const w = (n) => bowl.get(n) ?? bowl.set(n, { name: n, legalBalls: 0, runs: 0, wickets: 0 }).get(n);
  let fours = 0, sixes = 0, wides = 0, noBalls = 0;
  for (const x of balls) {
    const bt = b(x.batter), bw = w(x.bowler);
    if (x.extraType !== 'wd') bt.balls += 1;
    bt.runs += x.runs;
    if (x.runs === 4) { bt.fours++; fours++; }
    if (x.runs === 6) { bt.sixes++; sixes++; }
    if (x.extraType === 'wd') wides++;
    if (x.extraType === 'nb') noBalls++;
    if (x.wicket) { b(x.dismissed).out = true; bw.wickets++; }
    bw.runs += x.total; if (x.legal) bw.legalBalls++;
  }
  const batters = [...bat.values()].sort((p, q) => q.runs - p.runs || p.balls - q.balls);
  const bowlers = [...bowl.values()].sort((p, q) => q.wickets - p.wickets || p.runs - q.runs);
  return { batters, bowlers, fours, sixes, wides, noBalls, extras: wides + noBalls };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Full scorecard for one innings: batting card, bowling figures, extras, fall of wickets. Pure, so the browser can import it too. */
export function buildScorecard(balls, innings, crease = {}) {
  const bat = battingTeam(innings), bowl = bowlingTeam(innings);
  const s = statsOf(balls), sb = scoreboard(balls);
  const dismissal = new Map();
  const fallOfWickets = [];
  let runs = 0;
  for (const b of balls) {
    runs += b.total;
    if (b.wicket) {
      const how = b.wicketType === 'caught' ? `c & b ${b.bowler}` : b.wicketType === 'lbw' ? `lbw b ${b.bowler}` : `b ${b.bowler}`;
      dismissal.set(b.dismissed, how);
      fallOfWickets.push({ wicket: fallOfWickets.length + 1, runs, batter: b.dismissed, over: `${b.over}.${b.ball}` });
    }
  }
  const stat = new Map(s.batters.map((x) => [x.name, x]));
  const appeared = new Set([...stat.keys(), crease.striker, crease.nonStriker].filter(Boolean));
  const batting = bat.players.filter((n) => appeared.has(n)).map((name) => {
    const x = stat.get(name) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
    return { name, runs: x.runs, balls: x.balls, fours: x.fours, sixes: x.sixes, strikeRate: x.balls ? Math.round((x.runs / x.balls) * 10000) / 100 : 0,
      out: dismissal.has(name), how: dismissal.get(name) ?? null, onStrike: name === crease.striker, atCrease: name === crease.striker || name === crease.nonStriker };
  });
  const bowling = s.bowlers.map((x) => ({ name: x.name, overs: oversStr(x.legalBalls), legalBalls: x.legalBalls, runs: x.runs, wickets: x.wickets, economy: runRate(x.runs, x.legalBalls) }));
  return { innings, battingTeam: bat.name, bowlingTeam: bowl.name, total: sb, batting, yetToBat: bat.players.filter((n) => !appeared.has(n)), bowling,
    extras: { wides: s.wides, noBalls: s.noBalls, total: s.extras }, fallOfWickets };
}

/** Who is on strike after these balls (same rules as nextDelivery), so clients never need a server round trip per ball. */
export function creaseOf(balls, innings) {
  const p = battingTeam(innings).players;
  let striker = 0, nonStriker = 1, next = 2, wickets = 0, legal = 0;
  for (const b of balls) {
    if (b.legal) legal += 1;
    if (b.wicket) { wickets += 1; if (wickets < 10) striker = next++; }
    else if (b.runs % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    if (b.legal && legal % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  }
  return { striker: p[striker], nonStriker: p[nonStriker] };
}

/* ---- match analysis: pure, shared with the browser ---- */
const NB_RUNS = [[0, 4], [1, 3], [4, 2], [6, 1]];
/** Play out the rest of an innings with the same outcome table the live engine uses. */
function simulateFinal({ runs, wickets, legal }, rng, oversLimit, target = null) {
  const max = oversLimit * 6;
  while (legal < max && wickets < 10 && !(target != null && runs >= target)) {
    const o = pick(rng, OUTCOMES);
    if (o === 'wide') runs += 1; else if (o === 'noball') runs += 1 + pick(rng, NB_RUNS);
    else { legal += 1; if (o === 'wicket') wickets += 1; else runs += Number(o.slice(3)); }
  }
  return runs;
}
const seedOf = (s) => (s.runs * 7919 + s.wickets * 104729 + s.legal * 1299709) >>> 0;
const PAR = new Map();
const parTotals = (oversLimit, sims) => { const k = `${oversLimit}|${sims}`; if (!PAR.has(k)) { const rng = mulberry32(0), a = []; for (let i = 0; i < sims; i++) a.push(simulateFinal({ runs: 0, wickets: 0, legal: 0 }, rng, oversLimit)); PAR.set(k, a.sort((x, y) => x - y)); } return PAR.get(k); };
const clampPct = (p) => Math.min(99, Math.max(1, Math.round(p * 100)));

/** Chance (0 to 100) that the side batting wins, from playing the rest of the match out many times. A model, not a promise. */
export function winProbability({ runs, wickets, legal, target = null, oversLimit }, sims = 400) {
  const max = oversLimit * 6;
  if (target != null) {
    if (runs >= target) return 100;
    if (legal >= max || wickets >= 10) return 0;
    const rng = mulberry32(seedOf({ runs, wickets, legal })); let won = 0;
    for (let i = 0; i < sims; i++) if (simulateFinal({ runs, wickets, legal }, rng, oversLimit, target) >= target) won++;
    return clampPct(won / sims);
  }
  const rng = mulberry32(seedOf({ runs, wickets, legal })), par = parTotals(oversLimit, sims); let score = 0;
  for (let i = 0; i < sims; i++) {
    const f = simulateFinal({ runs, wickets, legal }, rng, oversLimit); let lo = 0, hi = par.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (par[m] < f) lo = m + 1; else hi = m; }
    let eq = lo; while (eq < par.length && par[eq] === f) eq++;
    score += lo + (eq - lo) / 2;
  }
  return clampPct(score / (sims * par.length));
}
/** Final total if the current run rate holds, and the average over many simulated finishes. */
export function projectedScore({ runs, wickets, legal, oversLimit }, sims = 200) {
  const rng = mulberry32(seedOf({ runs, wickets, legal })); let sum = 0;
  for (let i = 0; i < sims; i++) sum += simulateFinal({ runs, wickets, legal }, rng, oversLimit);
  return { atCurrentRate: legal ? Math.round(runs + (runs / (legal / 6)) * ((oversLimit * 6 - legal) / 6)) : null, expected: Math.round(sum / sims) };
}
/** Runs and balls since the last wicket, split by batter. */
export function partnership(balls) {
  let from = 0; balls.forEach((b, i) => { if (b.wicket) from = i + 1; });
  const part = balls.slice(from), by = new Map();
  for (const b of part) { const x = by.get(b.batter) ?? by.set(b.batter, { name: b.batter, runs: 0, balls: 0 }).get(b.batter); x.runs += b.runs; if (b.extraType !== 'wd') x.balls++; }
  return { runs: part.reduce((s, b) => s + b.total, 0), balls: part.filter((b) => b.legal).length, batters: [...by.values()] };
}
/** Every partnership of an innings, first to last; the last is `unbroken` unless a wicket just ended it. */
export function partnerships(balls) {
  const parts = []; let from = 0;
  balls.forEach((b, i) => { if (b.wicket) { parts.push({ ...partnership(balls.slice(from, i + 1).map((x) => ({ ...x, wicket: false }))), unbroken: false }); from = i + 1; } });
  if (from < balls.length) parts.push({ ...partnership(balls.slice(from)), unbroken: true });
  return parts;
}
/* names short enough for a phone table: "S. Ghosh", "lbw b V. Naidu" */
export const shortName = (n) => { const [first, ...rest] = n.split(' '); return rest.length ? `${first[0]}. ${rest.join(' ')}` : n; };
export const shortHow = (how) => how.replace(/\bb (.+)$/, (_, n) => `b ${shortName(n)}`);
export function overByOver(balls) {
  const m = new Map();
  for (const b of balls) { const o = m.get(b.over) ?? m.set(b.over, { over: b.over, runs: 0, wickets: 0, legal: 0 }).get(b.over); o.runs += b.total; o.wickets += b.wicket ? 1 : 0; o.legal += b.legal ? 1 : 0; }
  return [...m.values()].sort((a, b) => a.over - b.over);
}
export function inningsFacts(balls, oversLimit) {
  const pp = Math.min(2, oversLimit), legal = balls.filter((b) => b.legal), early = balls.filter((b) => b.over < pp);
  const fours = balls.filter((b) => b.runs === 4 && b.extraType !== 'wd').length, sixes = balls.filter((b) => b.runs === 6 && b.extraType !== 'wd').length;
  return { powerplay: { runs: early.reduce((s, b) => s + b.total, 0), wickets: early.filter((b) => b.wicket).length, overs: pp },
    dotPct: legal.length ? Math.round((legal.filter((b) => b.total === 0).length / legal.length) * 100) : 0, boundaryPct: legal.length ? Math.round(((fours + sixes) / legal.length) * 100) : 0, fours, sixes, extras: balls.reduce((s, b) => s + b.extras, 0) };
}
/** Rates every player on runs plus 20 for each wicket; the best total wins. */
export function playerOfMatch(inn1, inn2) {
  const all = [...inn1, ...inn2], p = new Map(), get = (n) => p.get(n) ?? p.set(n, { name: n, runs: 0, balls: 0, wickets: 0, conceded: 0, bowled: 0 }).get(n);
  for (const b of all) { const x = get(b.batter); x.runs += b.runs; if (b.extraType !== 'wd') x.balls++; const w = get(b.bowler); if (b.wicket) w.wickets++; w.conceded += b.total; if (b.legal) w.bowled++; }
  const best = [...p.values()].sort((a, c) => (c.runs + 20 * c.wickets) - (a.runs + 20 * a.wickets))[0];
  const bat = best.balls ? `${best.runs} (${best.balls})` : null, bowl = best.bowled ? `${best.wickets}/${best.conceded}` : null;
  return { ...best, line: [bat, bowl && best.wickets ? `${bowl} with the ball` : null].filter(Boolean).join(' and ') };
}

/* ---- simulated shot direction and pitch map ----
 * The engine records no direction, line or length, so these come from a fixed formula over the ball's own fields.
 * Same ball, same answer, on the server and in the browser. They are simulated and the UI says so. */
const ZONES = ['Yorker', 'Full', 'Good length', 'Short'];
/** angle: degrees clockwise from straight down the ground. dist: 0 at the pitch, 1 at the rope, over 1 for a six.
 * line: -1 outside off to +1 down leg. length: distance from the batter's stumps, 0 a yorker to 1 a bouncer. */
export function ballTrack(b) {
  const rng = mulberry32(hash(`${b.innings}|${b.seq}|${b.batter}|${b.bowler}`));
  const angle = Math.floor(rng() * 360), line = Math.round((rng() * 2 - 1) * 100) / 100, length = Math.round(rng() * 100) / 100;
  const r = b.extraType === 'wd' ? 0 : b.runs;
  const u = rng();
  const dist = r >= 6 ? 1.08 + u * 0.1 : r === 4 ? 0.95 + u * 0.05 : r === 0 ? null : r === 1 ? 0.25 + u * 0.4 : r === 2 ? 0.5 + u * 0.3 : 0.65 + u * 0.25;
  return { angle, dist: dist == null ? null : Math.round(dist * 1000) / 1000, line, length };
}
/** Scoring shots, in order, optionally for one batter. */
export function wagonShots(balls, batter = null) {
  return balls.filter((b) => b.extraType !== 'wd' && b.runs > 0 && (!batter || b.batter === batter)).map((b) => ({ ...ballTrack(b), runs: b.runs, batter: b.batter, seq: b.seq }));
}
/** Where each legal delivery pitched. zones counts the four length bands. */
export function pitchMap(balls) {
  const points = balls.filter((b) => b.legal).map((b) => ({ ...ballTrack(b), wicket: !!b.wicket, runs: b.runs, seq: b.seq }));
  const zones = Object.fromEntries(ZONES.map((z) => [z, 0]));
  for (const p of points) zones[p.length <= 0.18 ? 'Yorker' : p.length <= 0.45 ? 'Full' : p.length <= 0.75 ? 'Good length' : 'Short']++;
  return { points, zones };
}

/* ---- match story: win probability for the side that batted first, after every ball ---- */
export function winTimeline(first, second, oversLimit, sims = 120) {
  const pts = [{ i: 0, innings: 1, p: 50, ball: null }];
  let runs = 0, wk = 0, legal = 0;
  first.forEach((b, k) => {
    runs += b.total; wk += b.wicket ? 1 : 0; legal += b.legal ? 1 : 0;
    pts.push({ i: k + 1, innings: 1, p: winProbability({ runs, wickets: wk, legal, target: null, oversLimit }, sims), ball: b });
  });
  const target = runs + 1, total = runs; runs = 0; wk = 0; legal = 0;
  second.forEach((b, k) => {
    runs += b.total; wk += b.wicket ? 1 : 0; legal += b.legal ? 1 : 0;
    const over = legal >= oversLimit * 6 || wk >= 10;
    const p = runs === total && over ? 50 : 100 - winProbability({ runs, wickets: wk, legal, target, oversLimit }, sims);
    pts.push({ i: first.length + k + 1, innings: 2, p, ball: b });
  });
  return pts;
}
/** The balls that moved the match most. Picks are kept at least 3 balls apart so one over does not fill the list. */
export function keyMoments(timeline, n = 3) {
  const moves = timeline.slice(1).map((pt, k) => ({ i: pt.i, ball: pt.ball, innings: pt.innings, delta: pt.p - timeline[k].p, p: pt.p }));
  const out = [];
  for (const m of [...moves].sort((a, c) => Math.abs(c.delta) - Math.abs(a.delta))) {
    if (out.length >= n) break;
    if (Math.abs(m.delta) < 1) break;
    if (out.every((o) => Math.abs(o.i - m.i) > 3)) out.push(m);
  }
  return out;
}
