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
  else if (String(list.at(-1).slugs) !== String(slugs)) save([...list, { from: Math.max(cur + AHEAD, list.at(-1).from + 1), slugs }]);
  registerSeasons(list);
  return list;
}
