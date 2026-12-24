// The stand-in commentary. commentator.js has the AI write a fresh line for every ball; these lines are used only when it cannot, for
// example when the free limits are used up. They were written ahead of time by an AI (Claude) and the ball's own details are filled in.
// They say only what the ball data says: no fielders, places or speeds, because none are recorded.
// Each fresh line that passes its checks is kept here as a pattern too, so the stand-ins grow on their own.
import { UNRECORDED, consistentWithBall, numbersGrounded } from './ai.js';

export const LINES = {
  dot: ['Dot ball. {bowler} keeps {batter} quiet.', '{batter} defends and there is no run.', 'Tidy from {bowler}, nothing for {batter}.', '{batter} cannot get {bowler} away.', 'No run. {bowler} wins that little contest.', '{bowler} gives {batter} nothing to hit.',
    '{batter} looks for a run off {bowler}, but it is not there.', 'Good discipline from {bowler}. No run.', '{batter} blocks it and waits for something better.', 'Pressure from {bowler}, and {batter} stays put.', 'Nothing doing there. {batter} respects the bowling.', '{bowler} is right on the money. No run.',
    'Solid from {batter}, but the score does not move.', '{batter} and {bowler} size each other up. Dot ball.', 'That is a dot, and {bowler} will be happy with it.', '{bowler} asks the question and {batter} has only a block for an answer.', 'No room for {batter} to score off {bowler}.', '{batter} watches it closely and plays it safe.',
    'Quiet ball. {bowler} holds the upper hand.', '{batter} keeps it down, no run taken.', '{bowler} ties {batter} down.', 'Scoreless ball from {bowler}. Every dot counts.', '{batter} gets nothing for the effort.', 'Smart bowling. {batter} has to wait.', '{bowler} hurries in and {batter} shuts the door.', 'The runs dry up for a moment as {bowler} stays accurate.',
    '{batter} plays it, nobody moves. No run.', 'Careful from {batter} against {bowler}.', '{bowler} lands it well and {batter} lets the chance go.', 'Stalemate between {bowler} and {batter}.'],
  one: ['{batter} takes a single off {bowler}.', 'A quick single, and {batter} is off strike.', '{batter} works {bowler} away for a run.', 'Just the single to {batter}.', '{batter} nudges it and jogs through.', 'Easy run for {batter}, who keeps things moving.', '{batter} finds a single against {bowler}.', 'Sensible cricket. {batter} takes the run on offer.',
    '{batter} calls early and gets a single.', '{bowler} concedes a single to {batter}.', 'Soft hands from {batter}, and that is a run.', '{batter} rotates the strike.', 'A push from {batter}, a run added.', '{batter} takes what {bowler} gives. Single.', 'They scamper through, and {batter} has a run.', '{batter} keeps the board ticking with a single.',
    'Good running. {batter} picks up a single off {bowler}.', '{batter} turns the strike over with a calm single.', 'No fuss from {batter}, just a run.', '{bowler} is worked away by {batter} for a single.', 'A single, and {batter} gets to the other end.', '{batter} steals a run off {bowler}.', 'Neat from {batter}. A run to the total.', '{batter} eases {bowler} away and takes the single.', 'Busy batting from {batter}. Single taken.'],
  two: ['{batter} comes back for the second. Two runs.', 'Two more to {batter} off {bowler}.', 'Hard running from {batter} brings two.', '{batter} places it well and collects a couple.', '{bowler} is worked away for two by {batter}.', 'Good call, good running. {batter} gets two.', '{batter} turns it into two with sharp feet.', 'A couple to {batter}, who never stopped running.',
    'Two runs. {batter} reads it nicely.', '{batter} pushes {bowler} into space for a couple.', 'Smart batting by {batter}, and that is two.', '{batter} hustles back to make it two.', 'Well judged by {batter}. Two added.', '{bowler} gives away two to {batter}.', 'Nothing but effort: {batter} running hard for two.', 'Two to the total, thanks to {batter}.'],
  three: ['{batter} runs three off {bowler}. Great effort.', 'Three runs, and {batter} earned every step.', '{batter} keeps running, and they get three.', 'Rare sight: {batter} picks up three.', 'All run. {batter} takes three off {bowler}.', '{bowler} is worked away for three by {batter}.', 'Three to {batter}, with lungs working hard.', 'Superb running from {batter} brings three.', '{batter} pushes for three and gets it.', 'Three more. {batter} makes {bowler} pay.'],
  four: ['FOUR! {batter} finds the rope off {bowler}.', 'FOUR! {batter} times it beautifully.', 'Cracking shot from {batter}. That is four.', 'FOUR! {bowler} is put away by {batter}.', '{batter} races it to the boundary.', 'Four more to {batter}, struck with real authority.', 'FOUR! No stopping that from {batter}.', '{bowler} errs and {batter} cashes in with a boundary.', 'Sweet timing. {batter} has four.', 'FOUR! {batter} makes {bowler} pay.',
    'Boundary! {batter} is looking good.', '{batter} leans on it and it flies away for four.', 'FOUR! Crisp, clean and all {batter}.', 'That is a gem from {batter}. Four runs.', '{bowler} watches it go. Four to {batter}.', 'FOUR! {batter} breaks free.', '{batter} threads the gap for a boundary.', 'Glorious from {batter}. The rope is found and it is four.', 'FOUR! {batter} was waiting for that from {bowler}.', 'Class from {batter}, four to the score.'],
  six: ['SIX! {batter} launches {bowler}.', 'SIX! {batter} clears the ropes with ease.', 'Massive from {batter}. That is six.', 'SIX! {bowler} is sent into orbit by {batter}.', '{batter} goes big, and it is a maximum.', 'SIX! Clean as a whistle from {batter}.', 'Up, up and gone. {batter} has six.', 'SIX! {batter} takes on {bowler} and wins.', 'What a hit! {batter} deposits it over the ropes.', 'SIX! Pure power from {batter}.',
    '{bowler} disappears for six. Brilliant from {batter}.', 'SIX! {batter} does not hold back.', 'A maximum for {batter}, struck with total belief.', 'SIX! That stayed hit. {batter} is flying.', '{batter} swings hard and gets every bit of it. Six.', 'SIX! {bowler} can only watch as {batter} lets fly.'],
  wd: ['Wide from {bowler}, one extra.', '{bowler} strays and it is called wide.', 'Wide. {bowler} loses the line.', 'Too far from {batter}, and the umpire signals wide.', 'A wide from {bowler}, a free run.', '{bowler} will not like that. Wide ball.', 'Wide called. {bowler} has to bowl it again.', '{batter} leaves it alone. Wide.', 'Not where {bowler} wanted it. Wide.', 'Extra run: {bowler} sends down a wide.', 'The radar is off for {bowler}. Wide.', 'Wide, and {batter}’s side gets a run without playing a shot.'],
  nb: ['No-ball from {bowler}, one extra.', '{bowler} oversteps the mark. No-ball.', 'The umpire calls no-ball against {bowler}.', 'No-ball. {bowler} gives away an extra.', 'Costly mistake from {bowler}: a no-ball.', '{bowler} will have to bowl that again. No-ball.', 'No-ball called, and {batter} stays where they are.', 'An extra to the total as {bowler} sends down a no-ball.', 'No-ball. {batter} gets another look at {bowler}.', '{bowler} is called for a no-ball.'],
  nbRuns: ['No-ball from {bowler}! {batter} adds {runs} off it.', 'No-ball, and {batter} takes {runs} as well.', '{bowler} is called for a no-ball, and {batter} makes it worse with {runs}.', 'Double trouble for {bowler}: a no-ball and {runs} to {batter}.', 'No-ball called, {runs} off the bat for {batter}.', '{batter} punishes the no-ball with {runs}.', '{bowler} pays for the no-ball. {batter} gets {runs}.', 'A no-ball from {bowler}, plus {runs} for {batter}.', 'A gift for {batter}: {runs} off a no-ball.', 'No-ball, and {batter} cashes in with {runs}.'],
  bowled: ['WICKET! {bowler} bowls {batter}.', 'BOWLED! {batter} is beaten by {bowler}.', 'Timber! {bowler} gets through {batter}. Bowled.', 'WICKET! The stumps are hit and {batter} is bowled.', '{bowler} knocks over {batter}. Bowled, and what a moment.', 'Gone! {batter} misses, {bowler} hits. Bowled.', 'BOWLED! {bowler} finds the gap and {batter} walks back.', 'WICKET! {bowler} has {batter} bowled.', '{batter} is bowled, and {bowler} strikes.', 'Clean bowled! {bowler} is too good for {batter}.', 'WICKET! {batter} has no answer to {bowler}. Bowled.'],
  caught: ['WICKET! {batter} is caught off {bowler}.', 'CAUGHT! {bowler} gets {batter}.', 'In the air and taken. {batter} is caught, {bowler} strikes.', 'WICKET! {batter} goes for it and is caught.', '{bowler} draws the mistake and {batter} is caught.', 'Up it goes, and {batter} is caught off {bowler}.', 'WICKET! Safe hands, and {batter} has to go. Caught.', 'CAUGHT! {batter} cannot keep it down against {bowler}.', 'The catch is held. {bowler} removes {batter}.', 'WICKET! {bowler} gets the reward as {batter} is caught.', 'Big wicket for {bowler}: {batter} is caught.'],
  lbw: ['WICKET! {batter} is lbw to {bowler}.', 'LBW! {bowler} traps {batter}.', 'Trapped in front! {batter} is lbw to {bowler}.', 'WICKET! Up goes the finger and {batter} is lbw.', '{bowler} hits the pad and {batter} is given lbw.', 'LBW! {batter} is struck in front by {bowler}.', 'WICKET! {bowler} pins {batter} lbw.', 'Big appeal, and it is given. {batter} is lbw to {bowler}.', '{batter} misses it and is lbw. {bowler} strikes.', 'WICKET! {bowler} gets the lbw decision against {batter}.', 'Plumb! {batter} is lbw to {bowler}.'],
};

const RUNS = { 0: 'dot', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: 'six' };
export const kindOf = (b) => (b.wicket ? b.wicketType : b.extraType === 'wd' ? 'wd' : b.extraType === 'nb' ? (b.runs ? 'nbRuns' : 'nb') : RUNS[b.runs]);

// words that tie a line to one moment or one person, so it could be untrue for another ball
const MOMENT = /\b(again|another|first|second|third|last|next|final|opening|over|innings|match|maiden|partnership|today|he|his|him|himself|she|her|hers|herself)\b/i;
const isTrue = (text, ball) => consistentWithBall(text, ball) && numbersGrounded(text, ball);

/** The line with its two names taken out, or null when it would not be true for every ball of this kind. */
export function asPattern(text, ball) {
  if (!text || text.length > 160 || /[{}\d]/.test(text) || MOMENT.test(text) || kindOf(ball) === 'nbRuns' || !isTrue(text, ball)) return null;
  const p = text.replaceAll(ball.batter, '{batter}').replaceAll(ball.bowler, '{bowler}');
  if (p === text || `${ball.batter} ${ball.bowler}`.split(/\s+/).some((n) => p.includes(n))) return null; // no names at all, or half a name left behind
  return p;
}

/** Picks a line for each ball and keeps fresh AI ones. load/save hold the kept lines as text, at most `cap` for each kind. */
export function createLines({ load = () => null, save = () => {}, cap = 60 } = {}) {
  let kept = {}; try { kept = JSON.parse(load() ?? '{}') ?? {}; } catch { /* a damaged save: start with the written lines */ }
  for (const k of Object.keys(kept)) kept[k] = Array.isArray(kept[k]) ? kept[k].filter((l) => !UNRECORDED.test(l)) : [];
  const used = {};
  const pool = (k) => [...(LINES[k] ?? []), ...(kept[k] ?? [])];
  return {
    lineFor(ball) {
      const k = kindOf(ball), all = pool(k); if (!all.length) return `${ball.batter} takes ${ball.runs} runs off ${ball.bowler}.`;
      const recent = used[k] ??= [], free = all.filter((l) => !recent.includes(l)), l = free[Math.floor(Math.random() * free.length)];
      recent.push(l); while (recent.length > Math.floor(all.length / 2)) recent.shift();
      return l.replaceAll('{batter}', ball.batter).replaceAll('{bowler}', ball.bowler).replaceAll('{runs}', ball.runs);
    },
    learn(ball, text) {
      const p = asPattern(text, ball), k = kindOf(ball); if (!p || pool(k).some((l) => l.toLowerCase() === p.toLowerCase())) return false;
      kept[k] = [...(kept[k] ?? []), p].slice(-cap); save(JSON.stringify(kept)); return true;
    },
    size: () => ({ written: Object.values(LINES).flat().length, fresh: Object.values(kept).flat().length }),
  };
}
