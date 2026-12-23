import { registerSeasons, seasonFixtures, seriesOn } from './game.js';

const KEY = 'seasons', AHEAD = 21; // tickets can be booked up to 20 matches ahead, and those must keep their teams

/** Keeps the live schedule in step with the calendar, and remembers which matches were played in which season so old results keep their teams. */
export function syncSeasons(store, now = Date.now()) {
  const slugs = seriesOn(now).map((x) => x.slug).sort(), cur = Math.ceil((store.getState('demo')?.innings ?? 1) / 2);
  let list = JSON.parse(store.getMeta(KEY) ?? 'null');
  const save = (next) => { list = next; store.setMeta(KEY, JSON.stringify(list)); };
  if (!list) save(store.lastSeq('demo') === 0
    ? [{ from: 1, slugs: 'all' }, { from: seasonFixtures('all').length + 1, slugs }] // a new install: every series gets some history first
    : [{ from: 1, slugs: null }, { from: Math.max(cur, store.lastBooked('demo')) + 1, slugs }]);
  else {
    const last = list.findLast((x) => x.from);
    if (String(last.slugs) !== String(slugs)) save([...list, { from: Math.max(cur + AHEAD, last.from + 1, store.lastBooked('demo') + 1), slugs }]);
  }
  registerSeasons(list);
  return list;
}

const append = (store, entry) => { const list = [...JSON.parse(store.getMeta(KEY) ?? '[{"from":1,"slugs":null}]'), entry]; store.setMeta(KEY, JSON.stringify(list)); store.touch(); registerSeasons(list); return list; };
/** Puts a match in at a number. Later matches, and the tickets for them, move along by one. */
export const addMatch = (store, { at, home, away, venue, series }) => store.tx(() => { store.shiftTickets('demo', at, 1); return append(store, { add: at, home, away, venue, ...(series ? { series } : {}) }); });
/** Takes a match out. Its tickets are cancelled and everything after it moves up by one. */
export const cutMatch = (store, at) => store.tx(() => { const cancelled = store.cancelTickets('demo', at); store.shiftTickets('demo', at + 1, -1); return { cancelled, list: append(store, { cut: at }) }; });
/** Puts another match in the place of this one. The others keep their numbers; tickets for the old match are cancelled. */
export const swapMatch = (store, at, { home, away, venue }) => store.tx(() => { const cancelled = store.cancelTickets('demo', at); append(store, { cut: at }); append(store, { add: at, home, away, venue }); return { cancelled }; });
/** Another instance may have changed the schedule: use the stored one if it differs from what this process last saw. */
export function refreshSeasons(store, seen) { const raw = store.getMeta(KEY); if (raw && raw !== seen) registerSeasons(JSON.parse(raw)); return raw; }
