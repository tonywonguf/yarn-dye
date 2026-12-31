// Lists that make room softly (FEEL.md F10). When their tap puts a part in a list or takes one away,
// what is under it goes to its new place on the soft spring, as under a fold (src/fold.js), and a new part fades in.
//
// Only the lists that have the attribute data-soft. The places are read at the tap and one time more after the change.
// It does nothing with reduced motion, for typing, for a scroll, for another screen, for a list that shows other things
// (MANY), and for a change that is not from their tap.

import { glide, reduced, stop } from './fold.js';

const AFTER_MS = 1000; // a change later than this does not belong to their tap
const MANY = 6; // more new or lost parts than this: the list shows other things
const NEAR = 0.5; // px
export const DROP = 'soft-drop'; // src/ui/gestures.jsx sends it from the card, right before the card leaves its list

// The parts that can move when something comes or goes in `lists`: what is in them, what is after them in all that
// holds them, and each part of the screen (they all move when the page gets shorter at its end).
export function partsOf(screen, lists) {
  const out = new Set(screen.children);
  for (const l of lists) {
    for (const c of l.children) out.add(c);
    for (let n = l; n !== screen; n = n.parentElement) for (let s = n.nextElementSibling; s; s = s.nextElementSibling) out.add(s);
  }
  return out;
}

// The box of `e` as the user sees it, or null when it has no box or is more than one screen away from what the user sees.
function placeOf(e, high) {
  const b = e.getBoundingClientRect();
  return (b.width || b.height) && b.bottom > -high && b.top < 2 * high ? b : null;
}

// Watches the page of `win`. Returns the function that ends it.
export function watchSoft(win = window) {
  const doc = win.document;
  let look = null; // { lists, places, control, top, hash }: the page at their last tap
  let timer = 0;
  const forget = () => {
    if (!look) return;
    look = null;
    clearTimeout(timer);
    eye.disconnect();
  };
  const tap = (e) => {
    if (e.type === 'change' && !e.target.matches('select')) return; // a field says it when the user leaves it
    forget();
    const screen = doc.querySelector('main.screen');
    const lists = !screen || reduced() ? [] : [...screen.querySelectorAll('[data-soft]')].concat(screen.matches('[data-soft]') ? screen : []);
    if (!lists.length) return;
    const control = e.target.closest('main button, main a, main label, main select');
    look = { lists, control, top: control && control.getBoundingClientRect().top, hash: win.location.hash, places: new Map([...partsOf(screen, lists)].map((p) => [p, placeOf(p, win.innerHeight)])) };
    lists.forEach((l) => eye.observe(l, { childList: true, subtree: true }));
    timer = setTimeout(forget, AFTER_MS);
  };
  const changed = () => {
    if (!look) return;
    const { lists, places, control, top, hash } = look;
    forget();
    if (win.location.hash !== hash) return;
    // A list can go away with its last row: its card then shows what an empty one shows.
    const fresh = lists.filter((l) => l.isConnected).flatMap((l) => [...l.children]).filter((p) => !places.has(p));
    // What went away inside a lost part is one with it: that one has no parent now.
    const lost = [...places.keys()].filter((p) => !p.isConnected && !p.parentElement);
    if (fresh.length > MANY || lost.length > MANY) return;
    const stay = [...places.keys()].filter((p) => places.get(p) && p.isConnected);
    stop(stay);
    // Something came or went over the control: the page scrolls by that much, so the control stays under their finger.
    const by = control && control.isConnected ? control.getBoundingClientRect().top - top : 0;
    const over = (p, y) => p && p.top < y;
    if (Math.abs(by) > NEAR && (fresh.some((p) => over(placeOf(p, win.innerHeight), top + by)) || lost.some((p) => over(places.get(p), top)))) win.scrollBy({ top: by, behavior: 'instant' });
    glide(stay, stay.map((p) => places.get(p)), fresh);
  };
  const eye = new win.MutationObserver(changed);
  const LOSE = ['pointerdown', 'keydown', 'input', 'scroll', 'resize'];
  const START = ['click', 'change', DROP]; // the user picks from a list of the phone, or drops a card in a bin: as a tap
  START.forEach((t) => win.addEventListener(t, tap, true));
  LOSE.forEach((t) => win.addEventListener(t, forget, true));
  return () => {
    forget();
    START.forEach((t) => win.removeEventListener(t, tap, true));
    LOSE.forEach((t) => win.removeEventListener(t, forget, true));
  };
}
