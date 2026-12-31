// The room that a sheet keeps for the phone keyboard.
// iPhone Safari does not shrink the layout viewport when the keyboard opens, and it tells the new size only near the
// end of the keyboard motion. A sheet that waited for it came to rest at the bottom, went under the keyboard and then
// jumped up from behind it. So the sheet keeps the room before the keyboard comes. The visual viewport, the part of the
// page that the user sees, gives the size.

// Pinch zoom also makes the visual viewport small. Then the sheet stays where it is.
export const ZOOM_EPS = 0.01;
// The visual viewport loses at least this many px: something is open at the bottom. At least KB_REAL px: it is a
// keyboard, and not only the bar that an iPhone shows with a hardware keyboard.
export const KB_SHIFT = 40;
export const KB_REAL = 120;
export const KB_KEY = 'yd.v1.kb';
// With less than this in view (a phone on its side: 48 px in Safari), no sheet fits over the keyboard. The sheet stays
// where it is, and Safari moves the page to the field while the user types.
export const SEEN_MIN = 160;
// The part of the screen of an iPhone that the user sees with the keyboard open in Safari: 411 of 874 px (iPhone 17,
// iOS 27.2). The guess for the first time.
export const IPHONE_SEEN = 0.47;

// How the visual viewport is in the layout: [the height that the keyboard takes, the move of the visible part down].
export function keyboardState(innerHeight, vv) {
  if (!vv || !(vv.height >= SEEN_MIN) || Math.abs((vv.scale || 1) - 1) > ZOOM_EPS) return [0, 0];
  return [Math.max(0, Math.round(innerHeight - vv.height)), Math.round(vv.offsetTop || 0)];
}

// The height of the visible part with the keyboard open, on this phone only: one number for each width (portrait and
// landscape) and for each mode (a Safari tab and the home-screen app have other bars).
const slot = (win) => `${win.navigator?.standalone ? 'app' : 'tab'} ${win.innerWidth}`;
const kept = (win) => {
  try {
    return JSON.parse(win.localStorage.getItem(KB_KEY)) || {};
  } catch {
    return {};
  }
};
function keep(win) {
  const all = kept(win);
  const h = Math.round(win.visualViewport.height);
  if (all[slot(win)] === h) return;
  try {
    win.localStorage.setItem(KB_KEY, JSON.stringify({ ...all, [slot(win)]: h }));
  } catch {
    /* no place in the storage: the next sheet uses the guess */
  }
}

// The height that the keyboard will take, or 0 when this phone did not show one yet and it is not an iPhone in portrait
// (only Safari on iOS has navigator.standalone).
export function expectedKeyboard(win) {
  const guess = win.navigator?.standalone !== undefined && win.innerWidth < Math.min(500, win.innerHeight) ? win.screen.height * IPHONE_SEEN : 0;
  const seen = kept(win)[slot(win)] || guess;
  const kb = Math.round(win.innerHeight - seen);
  return seen > 0 && kb >= KB_REAL ? kb : 0;
}

// Write the room to one CSS variable (--kb) on `root` and keep it current. Returns the function that stops it.
//   typing: a field in the sheet gets the focus when it opens, so the room is there from its first frame, and it stays
//   for as long as the sheet is open.
//   busy(): true while the sheet closes. Nothing changes then.
//   onShift(root, top): the room changed after the first frame. `top` is the top in the layout that shows `root` at its
//   old place on the glass, so the caller can move it from there.
// The room only grows while the keyboard is open, so another keyboard moves the sheet at most one time. In a sheet with
// no typing (a list with a search field) it goes with the keyboard. Safari can also move the visible part over the page (only offsetTop changes): the sheet moves with it
// in the same frame and with no motion, so it stays still on the glass.
// stop() leaves the room, so a sheet that closes over the open keyboard slides out from where it is. clearKeyboard
// takes it away when the sheet is gone.
export function watchKeyboard(win, root, { onShift = null, typing = false, busy = () => false } = {}) {
  const vv = win && win.visualViewport;
  if (!vv || !root) return () => {};
  let room = typing ? expectedKeyboard(win) : 0;
  let keys = 0;
  let pan = 0;
  let last = null;
  // Give the sheet `next` px of room, with the visible part moved down by `p`.
  const place = (next, p) => {
    const kb = next - p;
    const shift = onShift && last !== null && next !== room;
    const top = shift ? root.getBoundingClientRect().top - pan + p : 0;
    [room, pan] = [next, p];
    if (kb === last) return;
    last = kb;
    if (kb) root.style.setProperty('--kb', kb + 'px');
    else clearKeyboard(root);
    if (shift) onShift(root, top);
  };
  const write = () => {
    if (busy()) return;
    const was = keys;
    const [k, p] = keyboardState(win.innerHeight, vv);
    keys = k;
    if (k >= KB_REAL) keep(win);
    const shut = !typing && k < KB_SHIFT && (was >= KB_SHIFT || room < KB_SHIFT);
    place(shut ? k : Math.max(room, k), p);
  };
  // The user taps a field: the keyboard is on its way.
  const focus = (e) => !busy() && keys < KB_SHIFT && e.target.matches(TEXT_FIELD) && place(Math.max(room, expectedKeyboard(win)), pan);
  // The field is still where the keyboard comes, so Safari would scroll the page behind the sheet to show it, and leave
  // it there. The sheet moves the field, so the field takes the focus with no scroll.
  const tap = (e) => {
    if (keys >= KB_SHIFT || !e.target.matches(TEXT_FIELD) || !expectedKeyboard(win)) return;
    e.preventDefault();
    e.target.focus({ preventScroll: true });
  };
  write();
  vv.addEventListener('resize', write);
  vv.addEventListener('scroll', write);
  root.addEventListener('focusin', focus);
  root.addEventListener('mousedown', tap);
  return () => {
    vv.removeEventListener('resize', write);
    vv.removeEventListener('scroll', write);
    root.removeEventListener('focusin', focus);
    root.removeEventListener('mousedown', tap);
  };
}
export const TEXT_FIELD = 'textarea, input:not([type=file], [type=range], [type=checkbox], [type=radio], [type=color], [type=button])';
export const clearKeyboard = (root) => root.style.removeProperty('--kb');

// Body scroll lock while a sheet is open. A count, so two open sheets need two unlocks.
const locks = new WeakMap();
export function lockScroll(doc) {
  const el = doc && doc.documentElement;
  if (!el) return () => {};
  const n = locks.get(el) || 0;
  locks.set(el, n + 1);
  if (n === 0) el.classList.add('sheet-lock');
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const m = (locks.get(el) || 1) - 1;
    locks.set(el, m);
    if (m === 0) el.classList.remove('sheet-lock');
  };
}
