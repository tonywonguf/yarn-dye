// The one navlog of the page (src/navlog.js). main.jsx imports this first, so its hashchange
// listener runs before the app's own and the mark is on the entry before the new screen draws.
import { installNavlog, backTarget, backLabel } from '../navlog.js';

export const nav = typeof window !== 'undefined' ? installNavlog(window) : null;

// Props for the ScreenHeader back link: where it goes, its words, and the tap.
export function backTo(parent, { folders = [], seed } = {}) {
  const t = backTarget(typeof history !== 'undefined' ? history.state : null, parent);
  return { href: t.href, label: backLabel(t.href, folders), seed, onClick: (e) => nav && nav.back(e, parent) };
}
