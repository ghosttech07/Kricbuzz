// Works out which part of a match a question is about (one innings, one team, one over, or the whole match) and answers it from the recorded balls.
import { scoreboard, statsOf, partnership, battingTeam, bowlingTeam, fixtureOf, lineup, tossOf, tossText, oversStr, runRate } from './game.js';

const plural = (n, w) => `${n} ${n === 1 ? w : w === 'six' ? 'sixes' : `${w}s`}`;
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const listed = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6 };

const SAID = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
/** Speech recognition writes "over to" for over 2 and "force" for fours. Put right before the question is read. */
export const heard = (question) => question
  .replace(/\bwho(?:'s| is| has| was)? (?:been )?bowl(?:ed|ing)(?: the)? (?:best|well|better)\b/i, 'who is the best bowler').replace(/\bwho(?:'s| is| has| was)? (?:been )?batt?(?:ed|ing)(?: the)? (?:best|well|better)\b/i, 'who is the top scorer').replace(/\bwho(?:'s| is| has| was)? (?:been )?bowl(?:ed|ing)(?: the)? worst\b/i, 'who is the most expensive bowler')
  .replace(/\bover (to|too)\b(?=[\s?.]*$)/i, 'over 2').replace(/\bover for\b(?=[\s?.]*$)/i, 'over 4').replace(new RegExp(`\\bover (${SAID.join('|')})\\b`, 'gi'), (_, n) => `over ${SAID.indexOf(n.toLowerCase())}`)
  .replace(/\b(how many|most|the) (force|fores|forth)\b/gi, '$1 fours').replace(/\bwicked(s?)\b/gi, 'wicket$1').replace(/^(\s*)what did (.+?) (?:make|score|get)\b/i, '$1how many runs did $2 score');

/** Everything recorded about the match being played: both innings, the toss, the ground, and how the match before it ended. */
export function matchFacts(store, matchId, current) {
  const st = store.getState(matchId), no = Math.ceil(current / 2), f = fixtureOf(no), balls = (i) => store.ballsOfInnings(matchId, i), toss = tossOf(no);
  const innings = [no * 2 - 1, no * 2].map((i) => {
    const b = balls(i), s = statsOf(b);
    return { no: ((i - 1) % 2) + 1, battingTeam: battingTeam(i).name, bowlingTeam: bowlingTeam(i).name, begun: b.length > 0, done: i < st.innings, balls: b, score: scoreboard(b), batters: s.batters, bowlers: s.bowlers, fours: s.fours, sixes: s.sixes, wides: s.wides, noBalls: s.noBalls, extras: s.extras };
  });
  const result = (n) => { // how match n ended, or null when it has not
    if (n < 1 || n * 2 >= st.innings) return null; const [x, y] = [n * 2 - 1, n * 2].map((i) => scoreboard(balls(i))), [A, B] = [n * 2 - 1, n * 2].map((i) => battingTeam(i).name); if (!balls(n * 2).length) return null;
    return x.runs === y.runs ? `${A} and ${B} tied on ${x.runs}` : y.runs > x.runs ? `${B} beat ${A} by ${plural(10 - y.wickets, 'wicket')}` : `${A} beat ${B} by ${plural(x.runs - y.runs, 'run')}`;
  };
  return { innings, overs: store.oversLimit, competition: f.competition, venue: f.venue, toss: toss ? tossText(toss) : null, captains: f.teams.map((t) => ({ team: t.name, name: lineup(t)[0].name })), words: f.teams.map((t) => ({ name: t.name, short: t.short })), result: result(no), last: result(no - 1) };
}

/** The same facts, small enough to send to a model: no single balls, and only the leading players. */
export const matchForModel = (m) => ({ oversASide: m.overs, competition: m.competition, venue: m.venue && `${m.venue.name}, ${m.venue.city}`, toss: m.toss, captains: m.captains, result: m.result, matchBefore: m.last,
  innings: m.innings.filter((i) => i.begun).map((i) => ({ innings: i.no, battingTeam: i.battingTeam, finished: i.done, runs: i.score.runs, wickets: i.score.wickets, overs: i.score.overs, runRate: i.score.runRate, topBatters: i.batters.slice(0, 4), topBowlers: i.bowlers.slice(0, 4), fours: i.fours, sixes: i.sixes, extras: i.extras, runsEachOver: oversOf(i.balls).map((o) => o.runs) })) });

const oversOf = (balls) => { const m = new Map(); for (const b of balls) { const o = m.get(b.over) ?? m.set(b.over, { over: b.over + 1, runs: 0, wickets: 0, legal: 0, bowler: b.bowler }).get(b.over); o.runs += b.total; o.wickets += b.wicket ? 1 : 0; o.legal += b.legal ? 1 : 0; } return [...m.values()]; };
function bestStand(balls) {
  let cur = { runs: 0, balls: 0, who: new Set() }, best = cur;
  for (const b of balls) { cur.runs += b.total; cur.balls += b.extraType === 'wd' ? 0 : 1; cur.who.add(b.batter); if (cur.runs > best.runs) best = cur; if (b.wicket) cur = { runs: 0, balls: 0, who: new Set() }; }
  return best;
}

/* A question may name somebody who is not in this match. A name is a capital letter we do not know, or, in a question of a few words, any word we do not know. */
const PLAIN = new Set(`a about ahead all along already also am an and any anyone anything are as at away back ball balls bat bats batsman batsmen batted batter batters batting been before behind being best better between big biggest bowl bowled bowler bowlers bowling bowls boundaries boundary bro but by call can captain captains caught chase chased chasing cheapest city come coming compare complete conceded cost costliest could crease cricket current currently day deliveries delivery describe did display do does done dot dots dropped drs duck ducks each economical economy end ended ending ends equation ever extra extras faced far fast fastest few field fielding fifties fifty first five for four fours from game games gave gets getter get getting give given go going gone good got ground had hai happened happening has have he hello her hey hi high highest him his hit hitter hitters hits hitting how hundred hundreds hurt i i'm if in innings into is it its jeet kaun ke ki kitna kitne ko kya ka last lead leader leading leads least left legal like live lose losing lost lot made make many match matches me more most much my name need needed needs new next no not now number of off on once one only or other out over overs partnership partnerships per performance place played player players playing please pls previous raha rahe rate reached remain remaining remains required result right rr rrr run runs said say score scored scorecard scorer scorers scores scoring second series set she show side sides single singles six sixer sixers sixes so some stadium stand standing start started state status still strike striker striking summarise summarize summary take taken takes taking target team teams tell than thanks that the their them then there these they third this those three till time to today top toss total totals tournament two under until update up upper us venue versus very vs was way we well went were what what's whats when where which who who's whole whos whose why wicket wickets wide wides win winner winning wins with won worst would yes yet you your hand ahead no-ball no-balls bhai yaar plz`.split(/\s+/));
function strangers(question, m) {
  const known = [...m.innings.flatMap((i) => [...i.batters, ...i.bowlers].map((x) => x.name)), ...m.roster, ...m.words.flatMap((t) => [t.name, t.short]), m.venue?.name, m.venue?.city, m.venue?.country, m.competition].join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u), words = question.match(/[\p{L}][\p{L}'’-]*/gu) ?? [];
  const odd = (w) => { const x = w.toLowerCase().replace(/’/g, "'"), y = x.replace(/'s?$/, ''); return !PLAIN.has(x) && !PLAIN.has(y) && !known.includes(y) && !COUNT[y]; };
  if (words.length <= 3 && words.some(odd)) return true;
  return question !== question.toUpperCase() && words.slice(1).some((w) => /^\p{Lu}\p{Ll}/u.test(w) && odd(w));
}
const OUTSIDE = /\b(yesterday|tomorrow|last (night|week|month|year|season)|career|all[- ]time|ever (made|scored|taken)|next (match|game)|1[89]\d\d|20\d\d)\b/;
const UNSAID = /\b(power ?play|average|hat[- ]?tricks?|reviews?|drs|rain|injur\w*|retired|how fast|speed|kph|kmph|yorkers?|googl\w*|man of the match|player of the match|catch(es)?|dropped|umpires?|weather|crowd|pitch|age|salary|net worth|wife|married)\b/;

/** An answer, or undefined to leave the question to the plain answers about the innings being played, or null when the balls do not say. `plain(question, facts)` gives those answers. */
export function answerAcross(question, facts, plain) {
  const m = { ...facts.match, roster: facts.roster }, q = question.toLowerCase().replace(/’/g, "'"), inn = m.innings, now = inn.findLast((i) => i.begun) ?? inn[0], other = inn.find((i) => i !== now);
  if (!m.competition?.toLowerCase().includes('world cup') && /world cup/.test(q)) return null;
  if (OUTSIDE.test(q) || UNSAID.test(q) || strangers(question, m)) return null;

  /* things about the match itself */
  if (/\bwho won\b|\bresult\b|\bwinner\b/.test(q) && !/toss|last|previous|before/.test(q)) return m.result ? `${m.result}.` : `This match is still being played, so there is no result yet.`;
  if (/\b(last|previous) (match|game)\b|\bmatch before\b/.test(q)) return m.last && `${m.last} in the match before this one.`;
  if (/\btoss\b/.test(q)) return m.toss && `${m.toss}.`;
  if (/\bwhere\b|\bvenue\b|\bstadium\b|\bground\b/.test(q)) return m.venue ? `The match is at ${m.venue.name}, ${m.venue.city}.` : null;
  if (/\b(which|what) (series|tournament|competition|league)\b/.test(q)) return m.competition ? `This match is part of ${m.competition}.` : null;
  if (/\bcaptains?\b/.test(q)) { const c = m.captains.filter((x) => q.includes(x.team.toLowerCase())); return `${listed((c.length ? c : m.captains).map((x) => `${x.name} captains ${x.team}`))}.`; }
  if (/\b(which|what) (are the )?(teams|sides|two teams)\b|\bteams? (are )?playing\b|\bwho('s| is| are)? playing\b|\bwho .*\bagainst\b/.test(q)) return `${inn[0].battingTeam} are playing ${inn[1].battingTeam}.`;
  if (/how many overs\b.*\b(match|game|innings|side|each)\b/.test(q) && !/left|remain|bowled|so far/.test(q)) return `Each side bats for up to ${m.overs} overs.`;
  const scoreOf = (i) => `${i.battingTeam} ${i.done ? 'made' : 'are'} ${i.score.runs}/${i.score.wickets} ${i.done ? 'in' : 'after'} ${i.score.overs.replace('.0', '')} overs (run rate ${i.score.runRate})`;
  const stage = () => { const a = []; let legal = 0; for (const b of inn[0].balls) { if (legal === now.score.legalBalls && b.legal) break; a.push(b); legal += b.legal ? 1 : 0; } const s = scoreboard(a); return `At the same stage ${inn[0].battingTeam} were ${s.runs}/${s.wickets}.`; };
  const chase = () => `${now.battingTeam} need ${facts.need} more from ${plural(facts.ballsLeft, 'ball')} with ${plural(10 - now.score.wickets, 'wicket')} in hand.`;
  if (/\bcompare\b|\b(both|two) innings\b|\bversus\b|\bvs\b/.test(q)) return inn.every((i) => i.begun) ? `${inn.map(scoreOf).join('. ')}.${now.done ? '' : ` ${stage()}`}` : `${scoreOf(now)}. ${other.battingTeam} have not batted yet.`;
  if (/\bwho('s| is)?( currently)? (winning|ahead|leading|on top)\b|\bwhich (team|side) is (winning|ahead|leading)\b|\bkaun jeet\b/.test(q)) {
    if (!now.begun) return 'No balls have been bowled yet.'; if (m.result) return `The match is over: ${m.result}.`;
    return now === inn[1] ? `${chase()} ${stage()}` : `${scoreOf(now)}. ${other.battingTeam} have not batted yet, so nobody is ahead.`;
  }

  /* which part of the match */
  const sign = (t) => { const mine = t.name.toLowerCase(), rest = m.words.filter((x) => x !== t).map((x) => x.name.toLowerCase().split(' ')).flat(); return q.includes(mine) || new RegExp(`\\b${t.short.toLowerCase()}\\b`).test(q) || mine.split(' ').some((w) => w.length > 3 && !rest.includes(w) && new RegExp(`\\b${w}\\b`).test(q)); };
  const teams = m.words.filter(sign).map((t) => t.name), bowls = /wicket|bowl|econom|conced|\bgave\b|\bgiven\b/.test(q), named = m.roster.filter((n) => n.toLowerCase().split(' ').some((p) => new RegExp(`\\b${p}\\b`).test(q))), has = (n) => inn.some((x) => (bowls ? x.bowlers : x.batters).some((p) => p.name === n)), person = m.roster.find((n) => q.includes(n.toLowerCase())) ?? named.find(has) ?? named[0]; // half a name can fit two players: the one who did it is meant
  const nth = /\b(first|1st) (innings|half)\b|\binnings (1|one)\b/.test(q) ? 0 : /\b(second|2nd) (innings|half)\b|\binnings (2|two)\b/.test(q) ? 1 : /\b(last|previous) innings\b/.test(q) ? Math.max(0, inn.indexOf(now) - 1) : null;
  const goal = /\b(need|needs|needed|require[ds]?|target|chas(e|ing)|to win)\b/.test(q);
  const fielding = /\b(took|taken|take|takes|taking|bowl(ed|ing|ers?)?|conced\w*|gave|given|economy|economical)\b/.test(q) && !/\b(lost|lose|fell|fallen|left|in hand)\b/.test(q);
  let part = [now], asked = false;
  if (nth !== null) { part = [inn[nth]]; asked = true; }
  else if (person && inn.some((i) => i.begun)) { const i = inn.find((x) => (bowls ? x.bowlers : x.batters).some((p) => p.name === person)); if (i) { part = [i]; asked = i !== now; } else if (other.begun || !now.begun) { /* he has not batted or bowled at all */ } else return `${person} has not ${bowls ? 'bowled' : 'batted'} yet.`; }
  else if (teams.length === 1 && !goal) { part = [inn.find((i) => (fielding ? i.bowlingTeam : i.battingTeam) === teams[0])]; asked = true; }
  else if (/\b(match|game|overall|altogether|combined|in total|both (teams|sides))\b/.test(q) && inn[1].begun && !goal) { part = inn; asked = true; }
  if (!part[0].begun && !asked) return undefined;
  if (!part[0].begun) return nth !== null ? `The ${nth ? 'second' : 'first'} innings has not started yet.` : `${teams[0] ?? part[0].battingTeam} have not ${fielding ? 'bowled' : 'batted'} yet.`;
  const whole = part.length > 1, where = whole ? 'the match' : `innings ${part[0].no}`, batters = part.flatMap((i) => i.batters).sort((a, b) => b.runs - a.runs || a.balls - b.balls), bowlers = part.flatMap((i) => i.bowlers).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs), balls = part.flatMap((i) => i.balls), i0 = part[0];
  const leaders = (list, f) => { const top = Math.max(0, ...list.map(f)); return [top, listed(list.filter((x) => f(x) === top).slice(0, 4).map((x) => x.name))]; };

  /* one ball, one over, or the last few balls */
  if (/^(was|is) (that|it|this|the last (ball|one|delivery)) (a |an )?(no[- ]?ball|wide|wicket|out|dot|four|six|boundary)/.test(q) && now.begun) { const b = now.balls.at(-1); return `The last ball, ${b.bowler} to ${b.batter}, was ${b.wicket ? 'a wicket' : b.extraType === 'wd' ? 'a wide' : b.extraType === 'nb' ? 'a no-ball' : b.runs === 4 ? 'a four' : b.runs === 6 ? 'a six' : b.runs ? plural(b.runs, 'run') : 'a dot ball'}.`; }
  const overs = oversOf(i0.balls), told = (o) => `Over ${o.over} of ${where}: ${plural(o.runs, 'run')} and ${plural(o.wickets, 'wicket')}, bowled by ${o.bowler}${o.legal < 6 && !i0.done ? ` (${plural(o.legal, 'legal ball')} so far)` : ''}.`;
  const few = q.match(/\blast (\d+|two|three|four|five|six|ten|twelve) (balls|deliveries)\b/);
  if (few) { const n = Number(few[1]) || COUNT[few[1]], l = i0.balls.slice(-n); return `The last ${plural(l.length, 'ball')} of ${where}: ${plural(sum(l, (b) => b.total), 'run')} and ${plural(l.filter((b) => b.wicket).length, 'wicket')}.`; }
  if ((/\b(most|best|biggest|highest|expensive|costliest)\b.*\bover\b/.test(q) || /\bwhich over\b.*\b(most|expensive)\b/.test(q)) && !/\bover (rate|\d)/.test(q) && !/run ?rate/.test(q)) { const o = [...overs].sort((a, b) => b.runs - a.runs)[0]; return `The most expensive over of ${where} was over ${o.over}: ${plural(o.runs, 'run')}, bowled by ${o.bowler}.`; }
  if (/\bmaidens?\b/.test(q)) return `${plural(part.flatMap((i) => oversOf(i.balls)).filter((o) => o.legal === 6 && !o.runs).length, 'maiden over')} in ${where}.`;
  const which = q.match(/\bover (?:number |no\.? )?(\d+)\b|\b(\d+)(?:st|nd|rd|th) over\b|\b(first|second|third|fourth|fifth|sixth) over\b/);
  if (which) { const n = Number(which[1] ?? which[2]) || COUNT[which[3]], o = overs.find((x) => x.over === n); return o ? told(o) : n > m.overs || n < 1 ? `Each innings here has ${m.overs} overs.` : `Over ${n} of ${where} has not been bowled${i0.done ? '' : ' yet'}.`; }
  if (/\b(last|previous) over\b/.test(q)) { const o = overs.findLast((x) => x.legal === 6 || i0.done); return o ? told(o) : told(overs.at(-1)); }

  /* who did it */
  if (/\b(who|which (bowler|batter|batsman|player|team|side))\b/.test(q) && !person) {
    const over = (b) => `in over ${b.over + 1} of ${where}`;
    if (/\b(biggest|longest|furthest|fastest)\b/.test(q)) return null; // no distances or speeds are recorded
    const turn = q.match(/\b(bat|bats|batted|batting|bowl|bowled|bowling|field|fielded)\b(?: \w+)? (first|second)\b(?! (ball|over|innings|wicket|half))/); if (turn && nth === null) { const i = inn[turn[2] === 'first' ? 0 : 1]; return turn[1].startsWith('bat') ? `${i.battingTeam} ${i.begun ? 'batted' : 'bat'} ${turn[2]}.` : `${i.bowlingTeam} ${i.begun ? 'bowled' : 'bowl'} ${turn[2]}.`; }
    if (/\bopen(ed|ing|s)?\b.*\bbowl|\bbowl\w* the first ball\b/.test(q)) return `${i0.balls[0].bowler} bowled the first ball of ${where}.`;
    if (/\bbowl(ed|s)?\b.*\bmost\b.*\bdot|\bmost dot/.test(q)) { const [n, who] = leaders(bowlers, (x) => balls.filter((b) => b.bowler === x.name && b.total === 0).length); return `Most dot balls in ${where}: ${who} with ${n}.`; }
    if (/\bfac(ed|ing)\b.*\bmost\b|\bmost balls\b/.test(q)) { const [n, who] = leaders(batters, (x) => x.balls); return `Most balls faced in ${where}: ${who} with ${n}.`; }
    if (/\bmost overs\b/.test(q)) { const [n, who] = leaders(bowlers, (x) => x.legalBalls); return `Most overs bowled in ${where}: ${who} with ${oversStr(n)}.`; }
    const shot = q.match(/\b(last|latest|first)\b.*\b(six|four|boundary)\b/); if (shot && !/\bover\b/.test(q)) { const is = (b) => (shot[2] === 'boundary' ? b.runs === 4 || b.runs === 6 : b.runs === (shot[2] === 'six' ? 6 : 4)), b = shot[1] === 'first' ? balls.find(is) : balls.findLast(is); return b ? `${b.batter} hit the ${shot[1]} ${shot[2]}, off ${b.bowler} ${over(b)}.` : `Nobody has hit a ${shot[2]} in ${where} yet.`; }
    if (/\b(took|taken|got|gets)\b.*\bfirst wicket\b/.test(q)) { const b = balls.find((x) => x.wicket); return b ? `${b.bowler} took the first wicket, ${b.dismissed}, ${over(b)}.` : `No wicket has fallen in ${where} yet.`; }
    if (/\b(took|taken|has|have|got)\b.*\bwickets?\b/.test(q) && !/\b(most|best|(last|first) wicket)\b/.test(q)) { const t = bowlers.filter((x) => x.wickets); return t.length ? `Wickets in ${where}: ${listed(t.map((x) => `${x.name} ${x.wickets}`))}.` : `Nobody has taken a wicket in ${where} yet.`; }
    if (/^\W*(so )?who (has |have )?bowled( so far)?( in (the )?(first|second|1st|2nd|last|previous|this|whole)?\s*(innings|match|game))?\W*$/.test(q)) return `Bowlers in ${where}: ${bowlers.map((x) => `${x.name} ${x.wickets}/${x.runs}`).join(', ')}.`;
  }

  /* who leads in something */
  if (/\b(most|maximum|max|highest)\b.*\b(six|sixes|sixers)\b/.test(q)) { const [n, who] = leaders(batters, (x) => x.sixes); return n ? `Most sixes in ${where}: ${who} with ${n}.` : `Nobody has hit a six in ${where} yet.`; }
  if (/\b(most|maximum|max|highest)\b.*\b(four|fours|boundaries)\b/.test(q)) { const [n, who] = leaders(batters, (x) => x.fours); return n ? `Most fours in ${where}: ${who} with ${n}.` : `Nobody has hit a four in ${where} yet.`; }
  const best = /\b(best|lowest|cheapest|tightest|most economical)\b/.test(q), worst = /\b(worst|expensive|costliest|most runs conceded|conceded the most)\b/.test(q);
  if (/\beconom(y|ical)\b|\b(cheapest|tightest|expensive|costliest)\b.*\bbowl|\bbowler\b.*\b(cheapest|expensive|costliest)\b/.test(q) && !person && (best || worst)) { const pool = bowlers.filter((x) => x.legalBalls >= 6), per = (x) => x.runs / x.legalBalls, x = (pool.length ? pool : bowlers.filter((y) => y.legalBalls)).sort((a, b) => (worst ? per(b) - per(a) : per(a) - per(b)))[0]; return x ? `${worst ? 'Most expensive' : 'Most economical'} bowler in ${where}: ${x.name}, ${runRate(x.runs, x.legalBalls).toFixed(2)} runs an over (${x.runs} in ${oversStr(x.legalBalls)} overs).` : null; }
  if (!person && /\bmost\b.*\bruns?\b/.test(q) && /\b(gave|given|conceded|leaked|bowler)\b/.test(q)) { const [n, who] = leaders(bowlers, (x) => x.runs); return `Most runs conceded in ${where}: ${who} with ${n}.`; }
  const top = !person && q.match(/\btop (\d|two|three|four|five)\b.*\b(bat|scorer|run|bowl)/);
  if (top) { const n = Number(top[1]) || COUNT[top[1]]; return top[2] === 'bowl' ? `Leading bowlers in ${where}: ${bowlers.slice(0, n).map((x) => `${x.name} ${x.wickets}/${x.runs}`).join(', ')}.` : `Leading batters in ${where}: ${batters.slice(0, n).map((x) => `${x.name} ${x.runs} (${x.balls})`).join(', ')}.`; }
  if (/\b(best|highest|fastest|quickest)\b.*\bstrike rate\b/.test(q) && !person) { const pool = batters.filter((x) => x.balls >= 6), x = (pool.length ? pool : batters.filter((y) => y.balls)).sort((a, b) => b.runs / b.balls - a.runs / a.balls)[0]; return x ? `Best strike rate in ${where}: ${x.name} at ${(x.runs / x.balls * 100).toFixed(1)} (${x.runs} off ${plural(x.balls, 'ball')}).` : null; }
  if (/\b(best|highest|biggest|largest|longest|top)\b.*\b(partnership|stand)\b/.test(q)) { const s = part.map((i) => bestStand(i.balls)).sort((a, b) => b.runs - a.runs)[0]; return `Highest partnership in ${where}: ${plural(s.runs, 'run')} from ${plural(s.balls, 'ball')}${s.who.size === 2 ? `, ${listed([...s.who])}` : ''}.`; }
  if (/\bducks?\b/.test(q)) { const d = batters.filter((x) => x.out && !x.runs); return `${plural(d.length, 'duck')} in ${where}${d.length ? `: ${listed(d.map((x) => x.name))}` : ''}.`; }
  if (person && /\bhow\b.*\b(out|dismissed)\b|\bwho (got|dismissed|bowled out|took the wicket of)\b/.test(q)) { const b = balls.find((x) => x.wicket && x.dismissed === person); if (b) return `${person} was out ${b.wicketType === 'lbw' ? 'lbw to' : b.wicketType === 'bowled' ? 'bowled by' : `${b.wicketType} off`} ${b.bowler} in over ${b.over + 1} of ${where}.`; }

  /* what is left, and what has been bowled */
  const over = i0.done || whole;
  if (/\b(left|remain(s|ing)?|in hand)\b/.test(q) && !/\bruns?\b/.test(q)) {
    const left = Math.max(0, m.overs * 6 - i0.score.legalBalls); if (over) return `Innings ${i0.no} is over.`;
    if (/\bwickets?\b/.test(q)) return `${i0.battingTeam} have ${plural(10 - i0.score.wickets, 'wicket')} in hand.`;
    if (/\bovers?\b/.test(q)) return `${oversStr(left)} overs left in ${where} (${plural(left, 'ball')}).`; if (/\bballs?\b/.test(q)) return `${plural(left, 'ball')} left in ${where}.`;
  }
  if (/\bhow many (legal )?(balls|deliveries)\b/.test(q) && !person) { const legal = balls.filter((b) => b.legal).length; return `${plural(legal, 'legal ball')} bowled in ${where}${balls.length > legal ? `, and ${plural(balls.length - legal, 'extra delivery').replace('deliverys', 'deliveries')}` : ''}.`; }

  if (whole && !person && /\bscore\b|\btotal\b|\bruns\b|run ?rate/.test(q) && !/(top|highest|leading|most|best|biggest)/.test(q)) return `${part.map(scoreOf).join('. ')}.`;
  if (asked && !whole && !person && /\bscor(e|ed|ing)\b|\btotal\b|\bruns\b|\bmade?\b/.test(q) && !/(top|highest|leading|most|best|biggest|who|fifty|hundred|\b50|\b100)/.test(q) && !fielding) return `${scoreOf(i0)}.`;

  /* the plain answers, told which part to look at */
  const wk = balls.findLast((b) => b.wicket), same = !asked && !whole;
  const mine = person ? { ...facts, roster: [person] } : facts, text = plain(question, same ? mine : { ...mine, scope: { innings: i0.no, inningsNo: i0.no, label: where, battingTeam: i0.battingTeam, bowlingTeam: i0.bowlingTeam, current: false }, score: whole ? { ...i0.score, wickets: sum(part, (i) => i.score.wickets) } : i0.score, topBatters: batters, topBowlers: bowlers, dotBalls: balls.filter((b) => b.total === 0).length, partnership: whole || i0.done ? null : partnership(i0.balls),
    fours: sum(part, (i) => i.fours), sixes: sum(part, (i) => i.sixes), extras: { wides: sum(part, (i) => i.wides), noBalls: sum(part, (i) => i.noBalls), total: sum(part, (i) => i.extras) }, lastWicket: wk ? { batter: wk.dismissed, bowler: wk.bowler, type: wk.wicketType, over: wk.over + 1 } : null, ...(i0 === now ? {} : { target: null, currentOver: null, atCrease: null, lastBall: null }) });
  if (!text || !same || !other.begun) return text;
  if (text.startsWith('Top scorer in')) { const x = other.batters[0]; if (x && x.runs > (batters[0]?.runs ?? 0)) return `${text} The most in the match is ${x.runs} by ${x.name}, in innings ${other.no}.`; }
  if (text.startsWith('Best bowler in')) { const x = other.bowlers[0]; if (x && x.wickets > (bowlers[0]?.wickets ?? 0)) return `${text} The most in the match is ${x.wickets} by ${x.name}, in innings ${other.no}.`; }
  return text;
}
