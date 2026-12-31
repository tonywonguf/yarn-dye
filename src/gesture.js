// Gesture rules shared by the drag-to-bin lift, swipe to remove and the draggable sampler.
// Pure functions, so the thresholds are tested and mutation-checked away from the DOM.

export const SLOP = 8; // px a finger may wander before a long-press is a scroll instead
export const LONG_MS = 380; // hold time that lifts a card on touch
export const MOUSE_LIFT = 6; // px a mouse must move with the button down to start a drag
export const EDGE = 72; // px band at the top and bottom that scrolls the page during a drag
export const EDGE_MAX = 16; // px per frame at the very edge
const SWIPE_FRACTION = 0.4; // of the row width: past this a release removes
const SWIPE_FLICK = 0.5; // px per ms: a fast flick removes even when short
export const SWIPE_MIN = 40; // px: a flick must still travel this far

// What a pointer that went down and moved (dx, dy) after ms means, before anything lifted.
// 'wait': too early to say. 'scroll': the page should scroll, give up. 'lift': start a drag.
// 'swipe': horizontal swipe on a row.
export function intent({ dx, dy, ms, touch, swipe = false, lift = true }) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const moved = Math.hypot(dx, dy);
  if (swipe && ax > SLOP && ax > ay * 1.5) return "swipe";
  if (touch) {
    if (moved > SLOP) return "scroll";
    if (lift && ms >= LONG_MS) return "lift";
    return "wait";
  }
  if (lift && moved >= MOUSE_LIFT) return "lift";
  return "wait";
}

// Speed of the page scroll while a lifted card is near an edge (negative scrolls up).
// bottomInset is the height of the bottom bar, which counts as the edge.
export function edgeSpeed(y, vh, bottomInset = 0) {
  const top = y - 0;
  const bottom = vh - bottomInset - y;
  if (top < EDGE)
    return -Math.ceil(EDGE_MAX * Math.min(1, (EDGE - top) / EDGE));
  if (bottom < EDGE)
    return Math.ceil(EDGE_MAX * Math.min(1, (EDGE - bottom) / EDGE));
  return 0;
}

// A card that the user lifts inside an edge zone must not scroll the page away under their finger. The edge scrolls
// after the finger left the zones one time, or when it moved toward that edge. v: edgeSpeed, dy: move since the lift.
export const edgeFree = (free, v, dy) =>
  free || v === 0 || (Math.sign(dy) === Math.sign(v) && Math.abs(dy) > SLOP);

// The place of a photo at zoom z, so that the point (dx, dy) from its middle stays under the finger.
export const zoomAt = (z, dx, dy) => ({ z, x: dx * (1 - z), y: dy * (1 - z) });

// The same place, moved so that a zoomed photo shows no empty space at its sides. photo and frame: { w, h } at zoom 1.
// A side of the photo that is shorter than the frame stays in the middle.
export function keepIn(t, photo, frame) {
  if (t.z <= 1) return { z: 1, x: 0, y: 0 };
  const keep = (v, side) => {
    const max = Math.max(0, (photo[side] * t.z - frame[side]) / 2);
    return Math.min(max, Math.max(-max, v));
  };
  return { z: t.z, x: keep(t.x, 'w'), y: keep(t.y, 'h') };
}

// Row offset while swiping: left follows the finger, right resists (rubber band).
export function swipeOffset(dx) {
  return dx <= 0 ? dx : Math.sqrt(dx) * 3;
}

// Release of a swipe: remove when far enough left, or a fast flick left of at least SWIPE_MIN.
export function swipeRemoves(dx, vx, width) {
  if (dx >= 0) return false;
  if (-dx > width * SWIPE_FRACTION) return true;
  return -dx >= SWIPE_MIN && -vx > SWIPE_FLICK;
}

// Velocity from the last two pointer samples, in px per ms (0 when they share a time).
export function velocity(a, b) {
  const dt = b.t - a.t;
  return dt > 0 ? (b.x - a.x) / dt : 0;
}

// Where the loupe sits: above the finger, or below it when the finger is near the top.
export function loupeAt(x, y, size, width, gap = 28) {
  const half = size / 2;
  const lx = Math.min(width - half, Math.max(half, x));
  const above = y - gap - half;
  const ly = above - half < 0 ? y + gap + half : above;
  return { x: lx, y: ly };
}

// Keyboard nudge for a point in image pixels: arrows move 1% of the short side (Shift: 5%).
export function nudge(p, key, shift, w, h) {
  const step = Math.max(1, Math.round(Math.min(w, h) * (shift ? 0.05 : 0.01)));
  const d = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }[key];
  if (!d) return null;
  return {
    x: Math.min(w - 1, Math.max(0, p.x + d[0] * step)),
    y: Math.min(h - 1, Math.max(0, p.y + d[1] * step)),
  };
}

// ---- Sheet release (FEEL.md S2, S6, S7) ----

const SHEET_FAR_MIN = 90; // px: the least a drag must travel to close by distance
const SHEET_FAR_FRACTION = 0.25; // of the sheet height
const SHEET_PUSHBACK = -0.2; // px per ms: pushing back up faster than this keeps it open
const SHEET_FLICK = 0.4; // px per ms down: a flick closes
const SHEET_FLICK_MIN = 12; // px: a flick must still travel this far
const VELOCITY_WINDOW = 100; // ms of history that a release speed looks at
export const RUBBER_MAX = 40; // px: the most that a drag up can lift the sheet
const RELEASE_MIN_MS = 120;
const RELEASE_MAX_MS = 260;
const RELEASE_MAX_SLOPE = 3;

// Offset of the sheet for a finger offset (px, down is positive): 1:1 down, resisted and capped up.
export function rubberUp(dy) {
  return dy >= 0 ? dy : -Math.min(RUBBER_MAX, 2 * Math.sqrt(-dy));
}

// Release of a sheet drag: dy px down, v px per ms down, h sheet height.
export function sheetCloses(dy, v, h) {
  if (dy >= Math.max(SHEET_FAR_MIN, SHEET_FAR_FRACTION * h) && v > SHEET_PUSHBACK) return true;
  return v >= SHEET_FLICK && dy >= SHEET_FLICK_MIN;
}

// Speed (px per ms, down positive) over the last 100 ms before the finger lifts.
// samples: [{ t, y }] in time order, t from the event time stamps; endT: time stamp of the lift.
export function releaseVelocity(samples, endT) {
  const from = endT - VELOCITY_WINDOW;
  const win = samples.filter((s) => s.t >= from && s.t <= endT);
  if (win.length < 2) return 0;
  const a = win[0];
  const b = win[win.length - 1];
  const dt = b.t - a.t;
  return dt > 0 ? (b.y - a.y) / dt : 0;
}

// Motion after the release: remaining px to the target, v px per ms toward it (away counts as 0).
// The sheet starts at the finger speed or slower, never faster, and never passes the target.
// Returns { duration (ms), easing, slope } where slope is the start slope of the curve (progress per unit of time).
export function releaseCurve(remaining, v) {
  if (!(remaining > 0.5)) return { duration: 0, easing: 'linear', slope: 0 };
  const speed = v > 0 ? v : 0;
  const duration = speed > 0 ? Math.min(RELEASE_MAX_MS, Math.max(RELEASE_MIN_MS, (2 * remaining) / speed)) : RELEASE_MAX_MS;
  const slope = Math.min(RELEASE_MAX_SLOPE, (speed * duration) / remaining);
  const y1 = Math.floor((slope / 3) * 10000) / 10000; // round down: never faster than the finger
  return { duration, easing: `cubic-bezier(0.3334, ${y1}, 0.6667, 1)`, slope };
}
