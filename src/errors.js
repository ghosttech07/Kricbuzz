// Things that went wrong, in the app or on the server, for the admin to see. The same fault is one line with a count.
// Whatever could belong to a person is taken out first, and it is kept encrypted. No name and no address is saved with it.
import { createHash } from 'node:crypto';

export const scrub = (v, max = 300) => String(v ?? '').slice(0, 4000).replace(/\?[^\s"')]*/g, '').replace(/[^\s@<>"',:;()]+@[^\s@<>"',:;()]+\.[^\s@<>"',:;()]+/g, '[email]').replace(/\b(?=[\w.-]*\d)(?=[\w.-]*[A-Za-z])[\w.-]{24,}/g, '[secret]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]').slice(0, max);

export function createErrors({ store, now = Date.now, most = 100 }) {
  const read = () => { try { const v = store.getMeta('errors'); return v ? JSON.parse(store.privacy.open(v)) : []; } catch { return []; } }, save = (l) => store.setMeta('errors', store.privacy.seal(JSON.stringify(l)));
  let minute = 0, n = 0, inside = false;
  const add = ({ where, message, stack = '', page = null }) => {
    const m = Math.floor(now() / 60_000); if (m !== minute) { minute = m; n = 0; } if (inside || ++n > 120) return; inside = true; // a fault that repeats without end must not fill the disk
    try {
      const text = scrub(message), at = scrub(String(stack).split('\n').filter((l) => /\bat\b|@/.test(l)).slice(0, 4).map((l) => l.trim().replace(/\(?(?:file|https?):\/\/[^/]*\S*\/(?=[^/]+$)/, '(')).join('\n'), 600);
      const id = createHash('sha256').update(`${where}|${text}|${at.split('\n')[0]}`).digest('hex').slice(0, 12), all = read(), old = all.find((e) => e.id === id), t = now();
      save([{ id, where, message: text, stack: at, page: page ? scrub(page, 100) : null, first: old?.first ?? t, last: t, count: (old?.count ?? 0) + 1 }, ...all.filter((e) => e.id !== id)].slice(0, most));
    } catch { /* the tracker itself must never break anything */ } finally { inside = false; }
  };
  return { add, list: read, remove: (id) => { const all = read(), left = all.filter((e) => e.id !== id); if (left.length === all.length) return false; save(left); return true; }, clear: () => save([]) };
}
