// Where the user was on each screen ("Back keeps their place"): the scroll place and the small
// view state (drawn cards, search text) for each address. Only a move in history gives them back.
const MAX = 40; // addresses to remember

export function createPlaces(max = MAX) {
  const all = new Map(); // address -> { y, view }
  const of = (at) => {
    if (!all.has(at)) all.set(at, { y: 0, view: {} });
    if (all.size > max) all.delete(all.keys().next().value);
    return all.get(at);
  };
  return {
    at: '', // the address of the screen that shows
    want: 0, // the scroll place that the next drawing goes to, or 0
    // The user leaves the screen that shows, scrolled to y.
    leave(y) {
      of(this.at).y = y;
    },
    // The screen of address `to` shows now. back: a move in history, else a new visit that starts at the top.
    // Gives the scroll place.
    enter(to, back) {
      if (!back && to !== this.at) all.delete(to);
      this.at = to;
      this.want = all.has(to) ? all.get(to).y : 0;
      return this.want;
    },
    get(key, initial) {
      const p = all.get(this.at);
      return p && key in p.view ? p.view[key] : initial;
    },
    set(key, v) {
      of(this.at).view[key] = v;
    },
    // Every place as text, and back. The page of a new version starts with them (src/update.js).
    dump() {
      return JSON.stringify({ at: this.at, all: [...all] });
    },
    // Gives true when the text has the place of the address `at`: the screen then opens there. Damaged text changes nothing.
    load(text, at) {
      try {
        const o = JSON.parse(text);
        if (!o || o.at !== at) return false;
        for (const [to, p] of o.all) if (typeof to === 'string' && p && Number.isFinite(p.y) && p.view && typeof p.view === 'object') all.set(to, { y: p.y, view: p.view });
      } catch {
        return false;
      }
      this.enter(at, true);
      return true;
    },
  };
}

// Scroll to y. A long list can grow for some frames after the first drawing, so try again until the page is there,
// for `frames` frames at most. A finger, the wheel or a key ends it: the user scrolls now. Gives the function that stops it.
const HANDS = ['pointerdown', 'wheel', 'keydown'];
export function holdPlace(win, y, frames = 30) {
  let left = frames;
  const stop = () => {
    left = 0;
    HANDS.forEach((t) => win.removeEventListener(t, stop));
  };
  const step = () => {
    if (left <= 0) return;
    if (Math.abs(win.scrollY - y) <= 1) return stop();
    left--;
    win.scrollTo(0, y);
    win.requestAnimationFrame(step);
  };
  HANDS.forEach((t) => win.addEventListener(t, stop, { passive: true }));
  step();
  return stop;
}
