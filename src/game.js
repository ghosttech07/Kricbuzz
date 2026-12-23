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
  indW: { f: ['Ananya', 'Diya', 'Ishita', 'Kavya', 'Meera', 'Nisha', 'Pooja', 'Riya', 'Sanya', 'Tara'], l: ['Kapadia', 'Shetty', 'Naidu', 'Bhatt', 'Deshmukh', 'Mehra', 'Saxena', 'Rawat'] },
  ausW: { f: ['Matilda', 'Ruby', 'Chloe', 'Georgia', 'Tahlia', 'Imogen', 'Sienna', 'Zoe', 'Freya', 'Piper'], l: ['Holloway', 'Pritchard', 'Whitlock', 'Kingsley', 'Bannister', 'Penhall', 'Mulgrave', 'Fairbairn'] },
  engW: { f: ['Poppy', 'Florence', 'Beatrice', 'Harriet', 'Martha', 'Rosie', 'Edith', 'Lottie', 'Phoebe', 'Clara'], l: ['Ashdown', 'Pemberton', 'Radcliffe', 'Cartwright', 'Fenwick', 'Lockwood', 'Thornley', 'Aldridge'] },
  saW: { f: ['Lerato', 'Naledi', 'Anke', 'Zanele', 'Marike', 'Thandi', 'Elna', 'Nomsa', 'Carli', 'Busi'], l: ['Venter', 'Kruger', 'Mthembu', 'Zondi', 'Coetzer', 'Naidoo', 'Jonker', 'Oosthuizen'] },
  pakW: { f: ['Ayesha', 'Hira', 'Mahnoor', 'Zara', 'Iqra', 'Sana', 'Noor', 'Areeba', 'Laiba', 'Komal'], l: ['Qureshi', 'Chaudhry', 'Abbasi', 'Siddiqui', 'Mirza', 'Niazi', 'Bhatti', 'Gillani'] },
  nzW: { f: ['Aroha', 'Mereana', 'Hinemoa', 'Kiri', 'Ngaio', 'Anahera', 'Marama', 'Tia', 'Huia', 'Moana'], l: ['Parata', 'Tawhiri', 'Hapi', 'Kereama', 'Ngata', 'Rangihuna', 'Whaanga', 'Pomare'] },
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
  // women's national sides: always added last, so the squads above keep their names
  ['India Women', 'INW', 'india-women', 'indW', 'wheel', '#2456a6', '#ffb35c'],
  ['Australia Women', 'AUW', 'australia-women', 'ausW', 'cross', '#0b7d49', '#ffdf5e'],
  ['England Women', 'ENW', 'england-women', 'engW', 'rose', '#1d3a7a', '#ff8f9c'],
  ['South Africa Women', 'SAW', 'south-africa-women', 'saW', 'petals', '#0c6b45', '#ffd84d'],
  ['Pakistan Women', 'PKW', 'pakistan-women', 'pakW', 'crescent', '#0f7a48', '#ffffff'],
  ['New Zealand Women', 'NZW', 'new-zealand-women', 'nzW', 'fern', '#232a33', '#d9f0e3'],
];
const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const seedText = hash;
const used = new Set();
export const TEAMS = DEFS.map(([name, short, slug, region, emblem, c1, c2]) => {
  const rng = mulberry32(hash(slug)), { f, l } = POOLS[region], players = [];
  for (let guard = 0; players.length < 11 && guard < 5000; guard++) {
    const n = `${f[Math.floor(rng() * f.length)]} ${l[Math.floor(rng() * l.length)]}`;
    if (!used.has(n)) { used.add(n); players.push(n); }
  }
  return { name, short, slug, women: region.endsWith('W'), logo: `/teams/${slug}.svg`, crest: { emblem, c1, c2 }, players };
});
const team = (slug) => TEAMS.find((t) => t.slug === slug);
/** Fictional grounds, like the squads: nothing here is a real venue, so nothing implies real seats. */
export const VENUES = [
  ['Marine Drive Stadium', 'Mumbai', 'India', 52000, 'Balanced, true bounce'], ['Gateway Oval', 'Mumbai', 'India', 33000, 'Slow and low, helps spin'],
  ['Ravi Riverside Ground', 'Lahore', 'Pakistan', 27000, 'Dry, helps spin'], ['Harbourview Cricket Ground', 'Sydney', 'Australia', 48000, 'Even, pace and bounce'],
  ['Deccan Academy Ground', 'Hyderabad', 'India', 14000, 'Flat, good for batting'], ['Thames Meadow Park', 'London', 'England', 25000, 'Green, helps seam'],
  ['Lakeside Garden Stadium', 'Bengaluru', 'India', 38000, 'Flat, small boundaries'], ['Kiwi Bay Oval', 'Wellington', 'New Zealand', 31000, 'Windy, helps pace'],
  ['Maidan Club Ground', 'Mumbai', 'India', 20000, 'Balanced'], ['Swan Valley Arena', 'Perth', 'Australia', 60000, 'Fast and bouncy'],
  ['Indus Bank Stadium', 'Karachi', 'Pakistan', 34000, 'Flat, rewards timing'], ['Margalla View Ground', 'Islamabad', 'Pakistan', 21000, 'Seam early, then true'],
  ['Yarra Park Oval', 'Melbourne', 'Australia', 52000, 'Big square boundaries'], ['Torrens Gardens', 'Adelaide', 'Australia', 30000, 'Short square, long straight'],
  ['Table Bay Ground', 'Cape Town', 'South Africa', 25000, 'Swing in the air'], ['Highveld Park', 'Johannesburg', 'South Africa', 28000, 'High and fast'],
].map(([name, city, country, capacity, pitch]) => ({ name, city, country, capacity, pitch }));
export const venuesIn = (country) => VENUES.filter((v) => v.country === country);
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
/* A series is a league or tournament (with a points table), or a two-team international tour (with a series score and no table). */
const LEAGUES = new Set(['IPL', 'PSL', 'Big Bash', 'U19 World Cup', 'Domestic T20', "Women's T20 World Cup"]);
export const slugOf = (s) => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const blockKey = (list) => (LEAGUES.has(list[0].competition) ? list[0].competition : `${team(list[0].pair[0]).name} v ${team(list[0].pair[1]).name}`);
const [IN, AU, EN, SA, PK, NZ] = [['India', 'india'], ['Australia', 'australia'], ['England', 'england'], ['South Africa', 'south-africa'], ['Pakistan', 'pakistan'], ['New Zealand', 'new-zealand']];
const visit = ([host, a], [, b]) => tour(host, a, b, 3), visitW = ([host, a], [, b]) => tour(host, `${a}-women`, `${b}-women`, 3);
/* The year: when each series runs, as month-day. The dates repeat every year; an end before its start is in the next year. */
const YEAR = [
  ['12-14', '01-25', BLOCKS[3]], ['11-22', '12-31', BLOCKS[7]], ['12-05', '12-29', visitW(IN, AU)],
  ['01-01', '01-17', visit(NZ, EN)], ['01-05', '01-22', visitW(AU, IN)], ['01-15', '02-08', BLOCKS[4]], ['01-20', '02-07', visit(IN, EN)],
  ['02-06', '03-19', BLOCKS[2]], ['02-09', '02-26', visit(SA, AU)], ['02-10', '02-27', visitW(SA, PK)], ['02-28', '03-18', visit(SA, NZ)], ['03-05', '03-22', visitW(NZ, EN)],
  ['03-20', '05-31', BLOCKS[1]], ['03-20', '04-10', BLOCKS[6]], ['04-10', '04-28', visitW(IN, NZ)], ['04-13', '05-07', visit(AU, EN)], ['05-09', '05-29', visit(EN, NZ)], ['05-12', '05-28', visitW(EN, SA)],
  ['06-01', '06-16', visit(EN, AU)], ['06-01', '06-18', visit(SA, PK)], ['06-10', '07-04', league("Women's T20 World Cup", 'England', 4, ['india-women', 'australia-women', 'england-women', 'south-africa-women', 'pakistan-women', 'new-zealand-women'])],
  ['06-19', '07-04', visit(EN, IN)], ['06-19', '07-06', visit(AU, NZ)], ['07-07', '07-22', BLOCKS[5]], ['07-07', '07-24', visit(PK, AU)], ['07-20', '08-06', visitW(EN, IN)],
  ['07-25', '08-09', visit(EN, PK)], ['07-25', '08-11', visit(AU, SA)], ['08-12', '08-27', visit(IN, NZ)], ['08-12', '08-29', visit(PK, EN)],
  ['08-30', '09-14', BLOCKS[0]], ['08-30', '09-16', visit(NZ, PK)], ['09-05', '09-22', visitW(PK, AU)], ['09-17', '10-02', visit(IN, SA)], ['09-17', '10-04', visit(NZ, AU)],
  ['10-05', '10-20', visit(AU, IN)], ['10-05', '10-22', visit(PK, SA)], ['10-12', '10-29', visitW(NZ, AU)], ['10-23', '11-06', visit(SA, EN)], ['10-23', '11-08', visit(NZ, IN)],
  ['11-09', '11-24', visit(AU, PK)], ['11-09', '11-26', visit(NZ, SA)],
].map(([from, to, list]) => ({ from, to, list, slug: slugOf(blockKey(list)) }));
/** Turns blocks of matches into one running order. Each host's grounds are used in turn. */
function runningOrder(blocks) {
  const turns = new Map();
  return blocks.flatMap((list, block) => list.map((m, i) => ({ ...m, series: slugOf(blockKey(list)), at: i / list.length, block }))).sort((x, y) => x.at - y.at || x.block - y.block).map(({ competition, host, pair, series }) => {
    const grounds = VENUES.filter((v) => v.country === host), k = turns.get(host) ?? 0; turns.set(host, k + 1);
    return { competition, series, teams: pair.map(team), venue: grounds[k % grounds.length] };
  });
}
/** The first running order: the eight original series together. Matches stored before the calendar existed were played in this order, so it must not change. */
export const FIXTURES = runningOrder(BLOCKS);
const ALL_BLOCKS = [...BLOCKS, ...YEAR.map((x) => x.list).filter((l) => !BLOCKS.includes(l))];
export const SERIES = ALL_BLOCKS.map((list) => {
  const key = blockKey(list), hasTable = LEAGUES.has(key), teams = [...new Set(list.flatMap((m) => m.pair))].map(team);
  return { slug: slugOf(key), name: hasTable ? key : `${key} T20Is`, hasTable, length: list.length, women: teams[0].women, teams };
});
const ORDERS = new Map(), CUSTOM = [], OFF = new Set();
/** null: the first running order. 'all': every series once, used as history on a new install. A list of slugs: only those series, taking equal turns. */
export function seasonFixtures(slugs) {
  if (!slugs) return FIXTURES;
  const key = String(slugs);
  if (!ORDERS.has(key)) {
    const lists = slugs === 'all' ? ALL_BLOCKS : [...ALL_BLOCKS, ...CUSTOM.map((x) => x.list)].filter((l) => slugs.includes(slugOf(blockKey(l)))), longest = Math.max(...lists.map((l) => l.length));
    if (!lists.length) return FIXTURES; // a series this copy has not heard of yet
    ORDERS.set(key, runningOrder(slugs === 'all' ? lists : lists.map((l) => Array.from({ length: longest }, (_, i) => l[i % l.length]))));
  }
  return ORDERS.get(key);
}
/* What was decided about the schedule, oldest first. The server keeps it and sends it to the browser:
   { from, slugs } a season starts; { add, home, away, venue, series } the admin put a match in at that number; { cut } the admin took one out.
   Each entry uses the numbers as they were when it was made, so a match is found by undoing them from the newest back. */
let SEASONS = [{ from: 1, slugs: null }];
export const registerSeasons = (list) => { SEASONS = list?.length ? list : [{ from: 1, slugs: null }]; };
/** The schedule never ends: each running order loops until the next season starts. matchNo is 1-based; match n is innings 2n-1 and 2n. */
export function fixtureOf(matchNo) {
  let n = matchNo;
  for (let k = SEASONS.length - 1; k >= 0; k--) {
    const x = SEASONS[k];
    if (x.add) { if (n === x.add) return addedFixture(x); if (n > x.add) n--; } else if (x.cut) { if (n >= x.cut) n++; } else if (n >= x.from) return inOrder(x, n);
  }
  return inOrder(SEASONS[0], n);
}
const inOrder = (s, n) => { const order = seasonFixtures(s.slugs), i = (n - s.from) % order.length; return order[i < 0 ? i + order.length : i]; };
const ADDED = new Map();
function addedFixture({ home, away, venue, series }) {
  const key = `${home}|${away}|${venue}|${series ?? ''}`;
  if (!ADDED.has(key)) { const s = (series && seriesBySlug(series)) || seriesFor(home, away) || seriesBySlug(`one-off-${home}-v-${away}`) || SERIES[0]; ADDED.set(key, { competition: s.hasTable || s.custom ? s.name : 'International T20', series: s.slug, teams: [team(home), team(away)], venue: VENUES.find((v) => v.name === venue), added: true }); }
  return ADDED.get(key);
}
const DAY = 86400000, dayOf = (year, md) => Date.UTC(year, Number(md.slice(0, 2)) - 1, Number(md.slice(3)));
/** Every series that starts in this year, in date order. start and end are UTC times; end is the last moment of the last day. */
export const calendar = (year, all = false) => [...YEAR.map(({ from, to, slug }) => ({ slug, start: dayOf(year, from), end: dayOf(to < from ? year + 1 : year, to) + DAY - 1 })),
  ...CUSTOM.filter((x) => new Date(x.start).getUTCFullYear() === year).map(({ slug, start, end }) => ({ slug, start, end, early: 14 * 3600000 }))].filter((x) => all || !OFF.has(x.slug)).sort((a, b) => a.start - b.start || a.end - b.end);
/** The series being played at a moment, including one that started last year. */
export const seriesOn = (ts) => { const y = new Date(ts).getUTCFullYear(); return [...calendar(y - 1), ...calendar(y)].filter((x) => x.start - (x.early ?? 0) <= ts && ts <= x.end); }; // days are in UTC, and an added series starts when its first day starts anywhere
const BY_SLUG = new Map(SERIES.map((s) => [s.slug, s]));
export const COUNTRIES = new Set(SERIES.filter((s) => !s.hasTable).flatMap((s) => s.teams));
/** The series two sides would meet in: their league, or a single match between two countries. null when they never play each other. */
export function seriesFor(home, away) {
  const a = team(home), b = team(away); if (!a || !b || a === b) return null;
  if (COUNTRIES.has(a) && COUNTRIES.has(b)) return a.women === b.women ? seriesBySlug(`one-off-${a.slug}-v-${b.slug}`) : null;
  return SERIES.find((s) => s.hasTable && s.teams.includes(a) && s.teams.includes(b)) ?? null;
}
export function seriesBySlug(slug) {
  if (BY_SLUG.has(slug)) return BY_SLUG.get(slug);
  const m = /^one-off-([a-z-]+)-v-([a-z-]+)$/.exec(slug), a = m && team(m[1]), b = m && team(m[2]);
  if (!a || !b || a === b || a.women !== b.women || !COUNTRIES.has(a) || !COUNTRIES.has(b)) return null;
  const s = { slug, name: `${a.name} v ${b.name}`, hasTable: false, length: 1, women: a.women, teams: [a, b] }; BY_SLUG.set(slug, s); return s;
}
/* What the admin changed: series added or taken off, and player lists. The server keeps it and sends it to the browser with the schedule. */
const BUILT_IN = SERIES.length, OWN_PLAYERS = new Map(TEAMS.map((t) => [t.slug, [...t.players]]));
/** Things worked out from the teams and kept in memory add a function here that forgets them. */
export const onContent = [];
export function registerContent(c) {
  for (const t of TEAMS) { t.players.splice(0, 11, ...(c?.squads?.[t.slug] ?? OWN_PLAYERS.get(t.slug))); t.bench = c?.bench?.[t.slug] ?? []; }
  for (const x of CUSTOM) { BY_SLUG.delete(x.slug); LEAGUES.delete(x.name); }
  CUSTOM.length = 0; SERIES.length = BUILT_IN; OFF.clear(); for (const s of c?.off ?? []) OFF.add(s);
  for (const { slug, name, host, teams, start, end } of c?.series ?? []) {
    const list = teams.length > 2 ? league(name, host, Math.min(teams.length - 1, 5), teams).filter((m) => m.pair[0] !== m.pair[1]) : tour(host, ...teams, 3).map((m) => ({ ...m, competition: name })), sides = teams.map(team);
    const s = { slug, name, hasTable: teams.length > 2, custom: true, length: list.length, women: sides[0].women, teams: sides };
    LEAGUES.add(name); CUSTOM.push({ slug, name, list, start, end }); SERIES.push(s); BY_SLUG.set(slug, s);
  }
  ORDERS.clear(); ADDED.clear(); for (const forget of onContent) forget();
}
export const seriesOf = (matchNo) => seriesBySlug(fixtureOf(matchNo).series);
/* ---- the look of the app: one main colour the admin picks, and the shades worked out from it ---- */
export const LOOK = { color: '#d3122e', page: 'cool', pages: { cool: '#f1f3f8', plain: '#f8f8f9', warm: '#f7f3ee' } };
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hexOf = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const towards = (hex, to, by) => hexOf(rgbOf(hex).map((x, i) => x + (rgbOf(to)[i] - x) * by));
const light = (hex) => { const [r, g, b] = rgbOf(hex).map((x) => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The same colour, made darker until white words on it are easy to read. */
export function readable(hex) { let c = hex.toLowerCase(); for (let i = 0; i < 60 && contrast(c, '#ffffff') < 4.6; i++) c = towards(c, '#000000', 0.04); return c; }
export const shades = (hex) => ({ main: hex, dark: towards(hex, '#000000', 0.15), deep: towards(hex, '#000000', 0.24), tint: towards(hex, '#ffffff', 0.92), rgb: rgbOf(hex).join(' ') });

/** For the top of the Matches page: the live match's series, then the others being played, then any starting within two weeks. */
export function currentSeries(now, liveSlug) {
  const y = new Date(now).getUTCFullYear(), on = seriesOn(now), soon = [...calendar(y), ...calendar(y + 1)].filter((x) => x.start > now && x.start - now <= 14 * DAY);
  const list = [...on.map((x) => ({ ...x, on: true })), ...soon.map((x) => ({ ...x, on: false }))];
  if (liveSlug && !on.some((x) => x.slug === liveSlug)) list.unshift({ slug: liveSlug, on: true });
  return list.sort((a, b) => (b.slug === liveSlug) - (a.slug === liveSlug)).filter((x, i, all) => all.findIndex((o) => o.slug === x.slug) === i).map((x) => ({ ...seriesBySlug(x.slug), ...x }));
}
/** Where a team is: in the live match, in a match coming up, or waiting for its next series. */
export function teamNow(slug, liveNo, now) {
  for (let no = liveNo; no < liveNo + 130; no++) if (fixtureOf(no).teams.some((t) => t.slug === slug)) return { live: no === liveNo, matchNo: no, series: seriesOf(no), next: null };
  const y = new Date(now).getUTCFullYear(), next = [...calendar(y), ...calendar(y + 1)].find((x) => x.start > now && BY_SLUG.get(x.slug).teams.some((t) => t.slug === slug));
  return { live: false, matchNo: null, series: null, next: next ? { ...next, name: BY_SLUG.get(next.slug).name } : null };
}
/** Test series: five-day matches between two countries. Each date is the first day of one Test; the dates repeat every year. */
export const TEST_SERIES = [
  { slug: 'the-ashes', name: 'The Ashes', host: 'Australia', home: 'australia', away: 'england', starts: ['11-27', '12-04', '12-11', '12-18', '12-26'] },
  { slug: 'south-africa-v-pakistan-tests', name: 'South Africa v Pakistan Tests', host: 'South Africa', home: 'south-africa', away: 'pakistan', starts: ['12-06', '12-14', '12-22'] },
  { slug: 'new-zealand-v-india-tests', name: 'New Zealand v India Tests', host: 'New Zealand', home: 'new-zealand', away: 'india', starts: ['11-28', '12-06'] },
];
export const testCalendar = (year) => TEST_SERIES.map((s) => ({ slug: s.slug, name: s.name, home: s.home, away: s.away, year, test: true, start: dayOf(year, s.starts[0]), end: dayOf(year, s.starts.at(-1)) + 5 * DAY - 1 }));
export const seriesOfTeam = (slug) => SERIES.find((s) => s.teams.some((t) => t.slug === slug)) ?? null;

/** Roles by batting position. Positions 7 to 11 are the bowlers the engine uses, so the labels match what happens in the match. */
const ROLES = ['Opening batter', 'Opening batter', 'Top-order batter', 'Top-order batter', 'Wicketkeeper batter', 'All-rounder', 'Fast bowler', 'Fast bowler', 'Spinner', 'Spinner', 'Fast bowler'];
export const lineup = (t) => t.players.map((name, i) => ({ name, role: ROLES[i], captain: i === 0, keeper: i === 4 }));
/** The kinds of player there are. */
export const PLAYER_ROLES = [...new Set(ROLES)];
/** Everyone in a team: the eleven the simulator plays, then the players the admin added. */
export const squadOf = (t) => [...lineup(t), ...(t.bench ?? []).map(({ name, role }) => ({ name, role, captain: false, keeper: false }))];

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
/** Simulated like the shot directions: the balls do not record a catcher, so one is worked out from the ball, the same for everyone every time. The keeper takes the most. */
export function caughtBy(b, field) {
  const rng = mulberry32(hash(`catch|${b.innings}|${b.seq}|${b.dismissed}|${b.bowler}`)), x = rng(), others = field.filter((n, i) => n !== b.bowler && i !== 4);
  if (x < 0.06) return `c & b ${b.bowler}`;
  return `c ${x < 0.36 && field[4] !== b.bowler ? field[4] : others[Math.floor(rng() * others.length)]} b ${b.bowler}`;
}
export function buildScorecard(balls, innings, crease = {}) {
  const bat = battingTeam(innings), bowl = bowlingTeam(innings);
  const s = statsOf(balls), sb = scoreboard(balls);
  const dismissal = new Map();
  const fallOfWickets = [];
  let runs = 0;
  for (const b of balls) {
    runs += b.total;
    if (b.wicket) {
      const how = b.wicketType === 'caught' ? caughtBy(b, bowl.players) : b.wicketType === 'lbw' ? `lbw b ${b.bowler}` : `b ${b.bowler}`;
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
export const shortName = (n) => { const [first, ...rest] = n.split(' '); return rest.length ? `${first[0]} ${rest.join(' ')}` : n; };
/** 'c Andrews b Boult': surnames, with a first letter only when two players in the fielding side share one. */
export function shortHow(how, field = []) {
  const last = (n) => n.split(' ').slice(1).join(' ') || n, name = (n) => (field.filter((x) => last(x) === last(n)).length > 1 ? shortName(n) : last(n));
  const m = how.match(/^(?:c (?!& b )(.+) )?(c & b|lbw b|b) (.+)$/);
  return m ? `${m[1] ? `c ${name(m[1])} ` : ''}${m[2]} ${name(m[3])}` : how;
}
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
