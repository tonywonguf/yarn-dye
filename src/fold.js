// Fold motion (FEEL.md section 12). A fold is a part of a screen that opens in place
// (color data, the yarn color picker). Its height changes in one frame, because layout does not animate
// (FEEL.md C6). So the motion is made with transform and opacity only:
//   open:  the fold shows at once at opacity 0, the content under it starts at its old place (FLIP) and moves
//          down on the soft spring, and the fold fades in.
//   close: the fold fades out first, then it goes, and the content under it moves up on the soft spring.
// With reduced motion, the fold opens and closes at once.

import { springValue, SPRING_CRIT } from './spring.js';

export const FADE_IN_MS = 180; // --dur
export const FADE_OUT_MS = 120; // --dur-press
export const MOVE_MS = 460; // --dur-crit: the time of the move of the content under the fold
export const BACKUP_MS = 100; // added to the duration for the backup timer
// Start opacity of an open. Not 0: WebKit does not paint content at opacity 0, so the first frame of the fade had
// to paint the whole fold (the yarn picker: about 70 ms) and the motion jumped. At 0.01 the paint happens in the
// hold frame, and the fold is still clear to the eye.
export const OPEN_FROM = '0.01';

// For each element: the move to give it so that it shows at its old place. Elements that did not move by
// at least 0.5 px get null (no style is written).
export function flipDeltas(before, after) {
  return after.map((top, i) => {
    const d = before[i] - top;
    return Math.abs(d) >= 0.5 ? d : null;
  });
}

// From raw moves (in the order of `els`) to the moves to write: an element inside another moved element
// already moves with it, so its own move is the rest. `parentOf[i]` is the index of the nearest one that holds it, or -1.
export function nestedDeltas(raw, parentOf) {
  return raw.map((d, i) => {
    const rest = d - (raw[parentOf[i]] || 0); // null counts as 0: it stays, also when what holds it moves
    return Math.abs(rest) >= 0.5 ? rest : null;
  });
}

// The elements that can move when `el` opens or closes: each child of its screen (they all move when the browser
// clamps the scroll at the end of the page; the one that holds `el` is in the list too) and the elements after
// `el` inside that child. Parents come before their children. A wrapper with display: contents (the columns of
// the recipe card on a phone) has no box and cannot move, so its children stand in for it.
const boxes = (p) =>
  [...p.children].flatMap((c) => (typeof getComputedStyle === 'function' && getComputedStyle(c).display === 'contents' ? boxes(c) : [c]));

export function followers(el, stop = '.screen') {
  let screen = el;
  while (screen && !screen.matches(stop)) screen = screen.parentElement;
  const out = screen ? boxes(screen) : [];
  for (let n = el; n.parentElement && n.parentElement !== screen; n = n.parentElement) {
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) if (!out.includes(s)) out.push(s);
  }
  return out.filter((x) => x !== el);
}

// Run `after` when the open move has ended, unless the user touches the screen first: a scroll that starts under their
// finger moves what the user is about to tap.
function later(after) {
  const doc = typeof document === 'object' ? document : null;
  const cancel = () => clearTimeout(t);
  const t = setTimeout(() => {
    doc?.removeEventListener('pointerdown', cancel, true);
    after();
  }, MOVE_MS);
  doc?.addEventListener('pointerdown', cancel, { capture: true, once: true });
}

// Folds whose close is in its fade-out: fold -> timer.
const closing = new WeakMap();

// Call done when the fade-out of `fold` that starts now has ended. The time of the fade starts at its first frame, and
// a busy phone paints that frame late: the fold then went while the user still saw it. So a fade that has more than one
// frame left gets that time, and at most BACKUP_MS more in all (the clock of a hidden page stops).
const ONE_FRAME = 20;
function whenFaded(fold, done) {
  const fade = fold.getAnimations?.().find((a) => a.transitionProperty === 'opacity');
  let more = BACKUP_MS;
  const wait = (ms) => closing.set(fold, setTimeout(look, ms));
  const look = () => {
    const rest = fade?.playState === 'running' ? Math.min(FADE_OUT_MS - fade.currentTime, more) : 0;
    if (rest > ONE_FRAME) {
      more -= rest;
      return wait(rest);
    }
    closing.delete(fold);
    done();
  };
  wait(FADE_OUT_MS);
}

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const raf = (f) => requestAnimationFrame(f);

// The move that runs on each element: element -> its group (the elements of one release).
const moving = new WeakMap();

// The longest step of the curve in one frame. A slow frame (WebKit needed about 60 ms for the first frame of the
// yarn picker) then moves the content by at most two frames of the curve, not by 40% of its way; the move takes
// that much longer.
export const MAX_STEP_MS = 34;

// The place on the soft spring (0 to 1) after `ms` of the move: the exact spring of FEEL.md C2, and 1 at the end.
export function moveAt(ms) {
  return ms >= MOVE_MS ? 1 : springValue(ms, SPRING_CRIT);
}

// The time of the move after a frame at `now`, when the frame before was at `last`.
export function stepMs(elapsed, last, now) {
  return elapsed + Math.min(Math.max(now - last, 0), MAX_STEP_MS);
}

// Stop the moves that run on `els`: each one is at its place in the layout then.
export function stop(els) {
  els.forEach((e) => {
    const g = moving.get(e);
    if (!g) return;
    rest(e);
    g.items = g.items.filter((x) => x[0] !== e);
    if (!g.items.length) g.end();
  });
}
function rest(e) {
  moving.delete(e);
  e.style.transform = '';
  e.style.transition = '';
  e.style.willChange = '';
}
const away = (y, x) => (x ? `translate(${x}px, ${y}px)` : `translateY(${y}px)`);

// Put each element at its old place with a transform and no transition. Returns [element, down, right] lists.
// before: the tops that the user saw. cards: { left, width } lists too, for cards that go to another column. A part that has
// another width now is not a card that went there: it gets no move to the side, which could make the page wider.
// A move that still runs on an element stops there first, so the new move starts from what the user saw.
function hold(els, before, cards = null) {
  stop(els);
  const now = els.map((e) => e.getBoundingClientRect());
  const parentOf = els.map((e) => {
    let best = -1;
    els.forEach((a, j) => {
      if (a !== e && a.contains(e) && (best < 0 || els[best].contains(a))) best = j;
    });
    return best;
  });
  const down = nestedDeltas(flipDeltas(before, now.map((b) => b.top)), parentOf);
  const right = cards ? nestedDeltas(flipDeltas(cards.map((c, i) => (Math.abs(c.width - now[i].width) < 1 ? c.left : now[i].left)), now.map((b) => b.left)), parentOf) : [];
  const held = [];
  els.forEach((e, i) => {
    const [y, x] = [down[i] || 0, right[i] || 0];
    if (!y && !x) return;
    e.style.transition = 'none';
    e.style.transform = away(y, x);
    // A layer for the move is made and painted in the held frame, not in the first frame of the move (WebKit
    // needed about 80 ms there for the yarn picker). FEEL.md N7: only while the element moves.
    e.style.willChange = 'transform';
    held.push([e, y, x]);
  });
  return held;
}

// Let the held elements move to their new place on the soft spring: the frame callbacks write the transform of
// each frame (as the sheet drag does). Not a CSS transition and not a Web Animation: in WebKit both sometimes
// painted the last frame of the move at its start place (the animation was "running" at 459 of 460 ms with the
// start transform, and the content under the yarn picker jumped 588 px and came back), with linear(), keyframes and
// cubic-bezier() curves. `now` is the time of the frame that calls release. `done` (optional) runs once when the
// move ends or stops, or at once when nothing moves.
function release(held, now, done = null) {
  const g = { items: held.slice(), elapsed: 0, last: now, end: () => {} };
  g.end = () => {
    g.items = [];
    const f = done;
    done = null;
    if (f) f();
  };
  if (!g.items.length) return g.end();
  g.items.forEach(([e]) => moving.set(e, g));
  const tick = (t) => {
    if (!g.items.length) return;
    g.elapsed = stepMs(g.elapsed, g.last, t);
    g.last = t;
    const v = moveAt(g.elapsed);
    if (v < 1) {
      g.items.forEach(([e, y, x]) => (e.style.transform = away(y * (1 - v), x * (1 - v))));
      return raf(tick);
    }
    g.items.forEach(([e]) => rest(e));
    g.end();
  };
  raf(tick);
}

// Move `els` from the places in `before` (tops, read before a layout change) to their new places on the soft spring,
// starting in the next frame. For a layout change that is not a fold, for example the lift of a sheet over the
// keyboard (src/viewport.js). With reduced motion, nothing moves.
export function flip(els, before) {
  if (reduced()) return;
  const held = hold(els, before);
  if (held.length) raf((now) => release(held, now));
}

// The same for the parts of a list (src/soft.js), which can go to another column. fresh: the new parts. They fade in,
// as a fold does. One that has something over it, which still makes room, waits until about two thirds of that move is
// done: before that, two texts are at one place.
export function glide(els, places, fresh) {
  const held = hold(els, places.map((p) => p.top), places);
  const was = held.map(([e]) => places[els.indexOf(e)]);
  const waits = fresh.map((e) => {
    const b = e.getBoundingClientRect();
    return was.some((p) => p.top < b.top + b.height && p.top + p.height > b.top && p.left < b.left + b.width && p.left + p.width > b.left) ? FADE_OUT_MS : 0;
  });
  fresh.forEach((e) => {
    e.style.transition = 'none';
    e.style.opacity = OPEN_FROM;
  });
  raf((now) => {
    release(held, now);
    fresh.forEach((e, i) => {
      e.style.transition = `opacity ${FADE_IN_MS}ms var(--ease-out) ${waits[i]}ms`;
      e.style.opacity = '';
      setTimeout(() => (e.style.transition = ''), FADE_IN_MS + waits[i] + BACKUP_MS);
    });
  });
}

// A motion ends this long before its last frame. WebKit sometimes draws the frame before the last one of a CSS
// transition at the start place (see release above), so a sheet that had closed came back for one
// frame. The curves go less than 2 percent of the way in this time.
export const EARLY_MS = 40;
// Call done once, when the transform transition of `el` that starts now has ended: EARLY_MS before its end, on
// transitionend or on the backup timer. `el` is at its last place then. Returns the function that cancels it.
export function atEnd(el, duration, done) {
  let over = false;
  let timer = 0;
  const onEnd = (e) => e.target === el && e.propertyName === 'transform' && finish();
  const cancel = () => {
    over = true;
    clearTimeout(timer);
    el.removeEventListener('transitionend', onEnd);
  };
  const finish = () => {
    if (over) return;
    cancel();
    el.style.transition = 'none';
    done();
  };
  if (!duration) return finish();
  el.addEventListener('transitionend', onEnd);
  timer = setTimeout(finish, duration + BACKUP_MS);
  const move = el.getAnimations?.().find((a) => a.transitionProperty === 'transform');
  const look = () => {
    if (over) return;
    if (move.currentTime > duration - EARLY_MS) finish();
    else requestAnimationFrame(look);
  };
  if (move) requestAnimationFrame(look);
  return cancel;
}

// Open or close `fold` (the element with the id of aria-controls). `apply(open)` changes the state; the screen
// renders before the next frame, so the move is set up in that frame. `after` (optional) runs when an open has
// ended, for example a scroll that brings the fold into view: a scroll during the move paints new content in the
// middle of the motion, and WebKit then drops frames.
export function toggleFold(fold, open, apply, after = null) {
  const pending = fold && closing.get(fold);
  if (pending) {
    // A close is in its fade-out and the state is still open. A second close does nothing; an open stops the close.
    if (!open) return;
    clearTimeout(pending);
    closing.delete(fold);
    fold.style.transition = `opacity ${FADE_IN_MS}ms var(--ease-out)`;
    fold.style.opacity = '';
    return;
  }
  if (!fold || reduced()) {
    apply(open);
    if (open && after) after();
    return;
  }
  const els = followers(fold);
  if (open) {
    const before = els.map((e) => e.getBoundingClientRect().top);
    fold.style.transition = 'none';
    fold.style.opacity = OPEN_FROM;
    // The layer for the fade is made and painted in the held frame. Without it, WebKit made the layer in the first
    // frame of the fade and painted the whole yarn picker again there (about 74 ms), and the content under it
    // jumped 40% of its move in that frame. FEEL.md N7: only until the move ends.
    fold.style.willChange = 'opacity';
    apply(true);
    // Frame 1: the new content is laid out and painted, clear, with the content under it held at its old place.
    // Frame 2: the motion starts. A slow first frame (WebKit needs about 70 ms for the yarn picker) then does not
    // eat the start of the curve.
    raf(() => {
      const held = hold(els, before);
      // The fade starts in the held frame (hold() has read the layout at the start opacity), so the first frame of
      // the move has only the move: WebKit took about 60 ms for that frame when the fade started in it too.
      fold.style.transition = `opacity ${FADE_IN_MS}ms var(--ease-out)`;
      fold.style.opacity = '';
      raf((now) => {
        release(held, now, () => (fold.style.willChange = ''));
        if (after) later(after);
      });
    });
    return;
  }
  fold.style.transition = `opacity ${FADE_OUT_MS}ms var(--ease-out)`;
  fold.style.opacity = '0';
  fold.style.willChange = '';
  whenFaded(fold, () => {
    const before = els.map((e) => e.getBoundingClientRect().top);
    apply(false);
    raf(() => {
      const held = hold(els, before);
      fold.style.transition = '';
      fold.style.opacity = '';
      raf((now) => release(held, now));
    });
  });
}

// The toggle of a control (a tap on the fold header): during the fade-out of a close the state is still open,
// and a tap then means "open again", not a second close.
export function flipFold(fold, isOpen, apply, after = null) {
  return toggleFold(fold, foldTarget(fold, isOpen), apply, after);
}

// The state that a toggle asks for: open during the fade-out of a close, else the other state. A caller that saves
// the choice saves this at the tap, not after the fade (a reload in the fade keeps their choice).
export function foldTarget(fold, isOpen) {
  return (!!fold && closing.has(fold)) || !isOpen;
}
