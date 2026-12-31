// Direct manipulation: swipe a row to remove it, and lift a journal color onto a bin.
// The rules (slop, hold time, thresholds) live in src/gesture.js and are unit tested.
// Moves write transforms straight to the DOM in animation frames: no Preact render while a finger moves.
import { useEffect, useRef } from "preact/hooks";
import {
  intent,
  edgeSpeed,
  edgeFree,
  swipeOffset,
  swipeRemoves,
  velocity,
  LONG_MS,
} from "../gesture.js";
import { DROP } from "../soft.js";

const reduced = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
const after = (el, ms, fn) => {
  if (reduced()) return fn();
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    el.removeEventListener("transitionend", end);
    fn();
  };
  el.addEventListener("transitionend", end);
  setTimeout(end, ms + 60); // transitionend does not always fire (hidden tab, no change)
};

// A row that can be swiped left to remove. Short or vertical swipes snap back with a spring.
// Clicks inside still work; a click that ends a swipe is swallowed.
export function SwipeRow({ onRemove, class: cls = "", children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const row = ref.current;
    const body = row.querySelector(".swipe-body");
    let s = null;
    let swallow = false;
    const set = (x, anim) => {
      body.style.transition = anim ? "" : "none";
      body.style.transform = x ? `translate3d(${x}px,0,0)` : "";
      row.style.setProperty(
        "--reveal",
        String(Math.min(1, Math.max(0, -x / 80))),
      );
    };
    const down = (e) => {
      if (e.button > 0 || e.target.closest("select,input,textarea")) return;
      s = {
        x0: e.clientX,
        y0: e.clientY,
        t0: performance.now(),
        id: e.pointerId,
        on: false,
        last: { x: e.clientX, t: e.timeStamp },
        prev: null,
        dx: 0,
      };
    };
    const move = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x0;
      if (!s.on) {
        const it = intent({
          dx,
          dy: e.clientY - s.y0,
          ms: performance.now() - s.t0,
          touch: e.pointerType !== "mouse",
          swipe: true,
          lift: false,
        });
        if (it === "scroll") return (s = null);
        if (it !== "swipe") return;
        s.on = true;
        s.x0 = e.clientX; // start from here, so the row does not jump by the slop
        row.setPointerCapture?.(e.pointerId);
        row.classList.add("swiping");
      }
      s.prev = s.last;
      s.last = { x: e.clientX, t: e.timeStamp };
      s.dx = swipeOffset(e.clientX - s.x0);
      set(s.dx, false);
    };
    const up = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const g = s;
      s = null;
      if (!g.on) return;
      swallow = true;
      setTimeout(() => (swallow = false), 0);
      row.classList.remove("swiping");
      const vx = g.prev ? velocity(g.prev, g.last) : 0;
      if (e.type === "pointerup" && swipeRemoves(g.dx, vx, row.offsetWidth)) {
        row.classList.add("removing");
        set(-row.offsetWidth, true);
        after(body, 200, () => {
          onRemoveRef.current();
          row.classList.remove("removing");
          set(0, false);
        });
      } else set(0, true);
    };
    const click = (e) => {
      if (swallow) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    row.addEventListener("pointerdown", down);
    row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", up);
    row.addEventListener("pointercancel", up);
    row.addEventListener("click", click, true);
    return () => {
      row.removeEventListener("pointerdown", down);
      row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", up);
      row.removeEventListener("pointercancel", up);
      row.removeEventListener("click", click, true);
    };
  }, []);
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;
  return (
    <div ref={ref} class={`swipe ${cls}`} {...rest}>
      <div class="swipe-under" aria-hidden="true">
        remove
      </div>
      <div class="swipe-body">{children}</div>
    </div>
  );
}

// Lift a card ([data-entry-id]) inside root and drop it on a bin ([data-bin-id]).
// Touch: hold still for LONG_MS to lift; moving first scrolls as usual (a fling never drags).
// Mouse: drag with the button down. A hold that is released without a move opens the menu.
export function useBinDrag(root, { onDrop, onMenu }) {
  const cb = useRef({ onDrop, onMenu });
  cb.current = { onDrop, onMenu };
  useEffect(() => (root.current ? binDrag(root.current, cb) : undefined), []);
}

// The same without Preact: cb.current has onDrop and onMenu. Returns the function that ends it.
export function binDrag(el, cb) {
  let s = null;
  let swallow = false;
  const navH = () => document.querySelector(".nav")?.offsetHeight || 0;
  const clear = () => {
    if (!s) return;
    clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    s.over?.classList.remove("drop-target");
    s = null;
  };
  const lift = () => {
    const r = s.card.getBoundingClientRect();
    const g = s.card.cloneNode(true);
    g.removeAttribute("data-entry-id");
    g.removeAttribute("href");
    g.classList.add("drag-ghost");
    g.setAttribute("aria-hidden", "true");
    Object.assign(g.style, {
      left: r.left + "px",
      top: r.top + "px",
      width: r.width + "px",
      height: r.height + "px",
    });
    document.body.append(g);
    s.ghost = g;
    s.rect = r;
    s.lifted = true;
    s.card.classList.add("lifting");
    document.documentElement.classList.add("dragging-card");
    navigator.vibrate?.(8);
    // Next frame: grow a little, so the lift is seen (CSS transition on transform).
    requestAnimationFrame(() => s && s.ghost === g && g.classList.add("up"));
    loop();
  };
  const place = () => {
    const dx = s.x - s.x0;
    const dy = s.y - s.y0;
    s.ghost.style.transform = `translate3d(${dx}px,${dy}px,0)`;
    const hit =
      document.elementFromPoint(s.x, s.y)?.closest("[data-bin-id]") || null;
    if (hit !== s.over) {
      s.over?.classList.remove("drop-target");
      hit?.classList.add("drop-target");
      s.over = hit;
    }
  };
  const loop = () => {
    if (!s || !s.lifted) return;
    const v = edgeSpeed(s.y, innerHeight, navH());
    s.free = edgeFree(s.free, v, s.y - s.y0);
    if (v && s.free) scrollBy(0, v);
    place();
    s.raf = requestAnimationFrame(loop);
  };
  const down = (e) => {
    if (e.button > 0 || s) return;
    const card = e.target.closest("[data-entry-id]");
    if (!card || !el.contains(card)) return;
    s = {
      card,
      id: card.dataset.entryId,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      t0: performance.now(),
      touch: e.pointerType !== "mouse",
      pid: e.pointerId,
      lifted: false,
      free: false,
    };
    if (s.touch && el.querySelector("[data-bin-id]"))
      s.timer = setTimeout(() => s && !s.lifted && lift(), LONG_MS);
    else if (s.touch)
      s.timer = setTimeout(() => s && (s.held = true), LONG_MS);
  };
  const move = (e) => {
    if (!s || e.pointerId !== s.pid) return;
    s.x = e.clientX;
    s.y = e.clientY;
    if (s.lifted) return;
    const it = intent({
      dx: s.x - s.x0,
      dy: s.y - s.y0,
      ms: performance.now() - s.t0,
      touch: s.touch,
      lift: !!el.querySelector("[data-bin-id]"),
    });
    if (it === "scroll") return clear();
    if (it === "lift" && !s.touch) lift();
  };
  const finish = (e) => {
    if (!s || e.pointerId !== s.pid) return;
    const g = s;
    if (!g.lifted) {
      if (g.held && e.type === "pointerup" && g.touch) {
        swallow = true;
        setTimeout(() => (swallow = false), 0);
        cb.current.onMenu?.(g.id);
      }
      return clear();
    }
    // On a slow phone the user can lift the finger before the next frame, so the bin of the last frame is not where the user is.
    if (e.type === "pointerup") {
      g.x = e.clientX;
      g.y = e.clientY;
      place();
    }
    swallow = true;
    setTimeout(() => (swallow = false), 0);
    const bin = e.type === "pointerup" ? g.over : null;
    const ghost = g.ghost;
    clear();
    document.documentElement.classList.remove("dragging-card");
    const stillHeld = performance.now() - g.t0;
    if (bin) {
      const b = bin.getBoundingClientRect();
      const dx = b.left + b.width / 2 - (g.rect.left + g.rect.width / 2);
      const dy = b.top + b.height / 2 - (g.rect.top + g.rect.height / 2);
      ghost.classList.add("dropping");
      ghost.style.transform = `translate3d(${dx}px,${dy}px,0) scale(0.2)`;
      bin.classList.add("got-drop");
      after(ghost, 240, () => {
        ghost.remove();
        g.card.classList.remove("lifting");
        setTimeout(() => bin.classList.remove("got-drop"), 360);
        g.card.dispatchEvent(new Event(DROP));
        cb.current.onDrop(g.id, bin.dataset.binId);
      });
    } else {
      // Not on a bin: fly back with a spring. A touch hold that never moved opens the menu.
      ghost.classList.add("returning");
      ghost.style.transform = "";
      after(ghost, 320, () => {
        ghost.remove();
        g.card.classList.remove("lifting");
      });
      if (
        g.touch &&
        Math.hypot(g.x - g.x0, g.y - g.y0) < 10 &&
        e.type === "pointerup" &&
        stillHeld >= LONG_MS
      )
        cb.current.onMenu?.(g.id);
    }
  };
  // Once a card is up, the finger moves the card, not the page.
  const touchmove = (e) =>
    s && s.lifted && e.cancelable && e.preventDefault();
  const click = (e) => {
    if (swallow || (s && s.lifted)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const menu = (e) =>
    e.target.closest("[data-entry-id]") && e.preventDefault();
  const key = (e) =>
    e.key === "Escape" &&
    s &&
    s.lifted &&
    finish({ pointerId: s.pid, type: "pointercancel" });
  el.addEventListener("pointerdown", down);
  addEventListener("pointermove", move);
  addEventListener("pointerup", finish);
  addEventListener("pointercancel", finish);
  el.addEventListener("touchmove", touchmove, { passive: false });
  el.addEventListener("click", click, true);
  el.addEventListener("contextmenu", menu);
  el.addEventListener("dragstart", menu);
  addEventListener("keydown", key);
  return () => {
    clear();
    el.removeEventListener("pointerdown", down);
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", finish);
    removeEventListener("pointercancel", finish);
    el.removeEventListener("touchmove", touchmove);
    el.removeEventListener("click", click, true);
    el.removeEventListener("contextmenu", menu);
    el.removeEventListener("dragstart", menu);
    removeEventListener("keydown", key);
  };
}
