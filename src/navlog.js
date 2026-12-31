// One back path.
// The app marks each history entry that it makes itself with the screen it came from, in the
// entry's own history.state. The browser keeps that state for each entry across a reload and
// across back and forward, so the record always belongs to the right entry.
// The mark is made at the hashchange that the app started (a tap on an in-app link or go()),
// never in a render or a view transition callback, which can run out of order.

const KEY = 'navlog';

// The pending mark for the next hashchange: the screen that the user leaves and the address the user goes to.
// steps: how many entries the back link goes back. It is 1, but a jump inside the Guide makes an entry too, and
// the back link of the Guide goes to the screen that opened the Guide, past those jumps.
export function pendingFrom(fromHash, toHash, replace = false, state = null) {
  if (!isAppHash(toHash)) return null;
  const from = originOf(state);
  // A replace takes the place of the current entry, so it keeps the origin of that entry.
  if (replace) return from ? { from, to: toHash, steps: stepsOf(state) } : null;
  if (isGuide(fromHash) && isGuide(toHash)) return from ? { from, to: toHash, steps: stepsOf(state) + 1 } : null;
  return isAppHash(fromHash) ? { from: fromHash, to: toHash, steps: 1 } : null;
}

// The state to write on the new entry, or null when there is nothing to write. The mark goes only on the
// entry of the address that was tapped: when a second change came first, the entry is not the tapped one.
export function stamp(pending, state, toHash) {
  if (!pending || !pending.from || pending.to !== toHash || pending.from === toHash) return null;
  if (originOf(state)) return null; // an entry that already has its origin (back or forward to it) keeps it
  return { ...(state && typeof state === 'object' ? state : {}), [KEY]: pending.steps > 1 ? { from: pending.from, steps: pending.steps } : { from: pending.from } };
}

export function originOf(state) {
  const v = state && typeof state === 'object' ? state[KEY] : null;
  return v && isAppHash(v.from) ? v.from : null;
}

export function stepsOf(state) {
  const n = originOf(state) ? state[KEY].steps : 0;
  return Number.isInteger(n) && n > 0 ? n : 1;
}

const isGuide = (h) => /^#\/guide(\/|$)/.test(h);

export function isAppHash(h) {
  return typeof h === 'string' && h.startsWith('#/');
}

// Where the back link goes: back in history when the app made this entry, else a replace with the parent.
export function backTarget(state, parent) {
  const from = originOf(state);
  return from ? { href: from, history: true, steps: stepsOf(state) } : { href: parent, history: false };
}

// The parent of a recipe card when there is no record (a bookmark or a shared link): the bin of its
// journal entry, the journal for a saved color, else the camera.
export function recipeParent(params, journal = [], folders = []) {
  const id = params && params.get ? params.get('j') : null;
  if (!id) return '#/';
  const e = journal.find((x) => x.id === id);
  if (e && e.folderId && folders.some((f) => f.id === e.folderId)) return `#/journal?f=${encodeURIComponent(e.folderId)}`;
  return '#/journal';
}

// The words of the back link for the screen that it goes to.
export function backLabel(hash, folders = []) {
  const h = String(hash || '');
  const [path, query] = h.replace(/^#\/?/, '').split('?');
  const [name, arg] = path.split('/');
  if (!name) return 'Back to camera';
  if (name === 'journal' && arg === 'colors') return 'Back to my colors';
  if (name === 'journal') {
    const f = new URLSearchParams(query || '').get('f');
    const bin = f && folders.find((x) => x.id === f);
    return bin ? `Back to ${bin.name}` : f ? 'Back to bin' : 'Back to journal';
  }
  if (name === 'shelf') return arg === 'yarn' ? 'Back to yarn shelf' : 'Back to shelf';
  if (name === 'color') return 'Back to your color';
  if (name === 'recipe') return 'Back to recipe card';
  if (name === 'profile') return 'Back to profile';
  if (name === 'guide') return 'Back to guide';
  if (name === 'yarn') return 'Back to yarn';
  return 'Back';
}

// Browser wiring. win is window in the app and a fake in tests.
export function installNavlog(win) {
  let pending = null;
  // The address that the app opens now. Any other change of the address is a move in history.
  let opens = null;
  let moved = false;
  const onClick = (e) => {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
    if (!a || a.target === '_blank') return;
    pending = pendingFrom(win.location.hash || '#/', a.hash, false, win.history.state);
    opens = a.hash;
  };
  const onHash = () => {
    const next = stamp(pending, win.history.state, win.location.hash);
    pending = null;
    moved = opens !== win.location.hash;
    opens = null;
    if (next) win.history.replaceState(next, '');
  };
  win.addEventListener('click', onClick);
  win.addEventListener('hashchange', onHash);
  return {
    // True when the last change of the address was a way back or forward: the back link, the edge swipe, the browser.
    moved: () => moved,
    // go() in main.jsx: the same mark for a change that code makes.
    go(hash, replace = false) {
      pending = pendingFrom(win.location.hash || '#/', hash, replace, win.history.state);
      opens = hash;
      if (replace) win.location.replace(hash);
      else win.location.hash = hash;
    },
    // The back link: history back for an app entry, else a replace with the parent (no back loop).
    back(e, parent) {
      const t = backTarget(win.history.state, parent);
      if (e && e.preventDefault) e.preventDefault();
      if (t.history) win.history.go(-t.steps);
      else win.location.replace(t.href);
    },
    // A form or a camera mode is finished (saved, removed): return to its list. When the list opened it, go back in
    // history, else take its place, so the back gesture never opens the finished form again.
    // top: the list starts at its top, without their search (it has a new item).
    done(hash, { top = false } = {}) {
      const t = backTarget(win.history.state, hash);
      if (t.history && t.href === hash) {
        if (top) opens = hash;
        win.history.go(-t.steps);
      } else this.go(hash, true);
    },
    stop() {
      win.removeEventListener('click', onClick);
      win.removeEventListener('hashchange', onHash);
    },
  };
}
