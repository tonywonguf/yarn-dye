// Fingers on the item. One finger on the item turns and tilts it from its first pixel, and the stitch under it stays under
// it. Two fingers zoom and move it, two taps go back. Next to the item, a finger that starts up or down belongs to the page: it
// scrolls (FEEL.md, K rules), and one that starts to the side turns the item.
const SURE = 5; // pixels until it is clear what a finger next to the item wants
const TAP = { move: 9, time: 260, again: 330, near: 32 };
const SLOW = 70; // ms without a move before the finger goes up: the user stopped

// on: { orbit, point(x, y) (the place on the item under a point of the canvas, or null), moved() }.
// Returns { off() (lets go of the canvas), busy() (a finger is on it) }.
export function attachHands(canvas, { orbit, point, moved }) {
  const fingers = new Map();
  let what = null; // null (not sure), 'turn', 'pinch' or 'page'
  let tapped = null;
  let box = null; // the place of the canvas, read one time for each touch: to read it in each move costs time
  const size = () => [canvas.clientWidth, canvas.clientHeight];
  const spot = (e) => {
    if (!box || !fingers.size) box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  function turn(e, f, p) {
    what = 'turn';
    canvas.setPointerCapture?.(e.pointerId);
    orbit.grab(p, f.x, f.y, ...size(), f.t / 1000);
  }

  function down(e) {
    if (e.button > 0) return;
    const [x, y] = spot(e);
    const f = { x, y, sx: x, sy: y, t: e.timeStamp, at: e.timeStamp };
    fingers.set(e.pointerId, f);
    orbit.rest();
    if (fingers.size === 2) {
      what = 'pinch';
      canvas.setPointerCapture?.(e.pointerId);
    } else if (fingers.size === 1) {
      const p = point(x, y);
      what = null;
      if (p || e.pointerType === 'mouse') turn(e, f, p);
    }
  }
  function move(e) {
    const f = fingers.get(e.pointerId);
    if (!f || what === 'page') return;
    const [x, y] = spot(e);
    if (!what) {
      const [dx, dy] = [Math.abs(x - f.sx), Math.abs(y - f.sy)];
      if (Math.max(dx, dy) < SURE) return;
      if (dx <= dy) return void (what = 'page');
      turn(e, f, null);
    }
    const [w, h] = size();
    if (what === 'turn') orbit.follow(x, y, w, h, e.timeStamp / 1000);
    else {
      const o = [...fingers.values()].find((k) => k !== f);
      if (o) orbit.pinch(Math.hypot(x - o.x, y - o.y) / Math.max(1, Math.hypot(f.x - o.x, f.y - o.y)), (f.x + o.x) / 2 - w / 2, h / 2 - (f.y + o.y) / 2, (x - f.x) / 2, (y - f.y) / 2, w, h);
    }
    Object.assign(f, { x, y, t: e.timeStamp });
    moved();
  }
  function up(e) {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    const tap = e.type === 'pointerup' && what !== 'pinch' && Math.hypot(f.x - f.sx, f.y - f.sy) < TAP.move && e.timeStamp - f.at < TAP.time;
    if (tap && tapped && e.timeStamp - tapped.t < TAP.again && Math.hypot(f.x - tapped.x, f.y - tapped.y) < TAP.near) {
      orbit.reset();
      tapped = null;
    } else {
      tapped = tap ? { t: e.timeStamp, x: f.x, y: f.y } : null;
      if (!fingers.size) orbit.drop(what !== 'turn' || tap || e.timeStamp - f.t > SLOW);
    }
    // The finger that stays after a pinch turns the item from where it is, so nothing jumps.
    if (fingers.size === 1) {
      orbit.drop(true);
      const [id, rest] = [...fingers][0];
      Object.assign(rest, { sx: -99, t: e.timeStamp }); // it is no tap any more
      turn({ pointerId: id }, rest, point(rest.x, rest.y));
    } else what = fingers.size ? what : null;
    moved();
  }
  // A turn must not become a scroll, and two fingers must not zoom the page. Safari asks this at the first touch: the pointer
  // event comes before it, so it is known if their finger is on the item.
  const keep = (e) => {
    if ((what === 'turn' || e.touches.length > 1) && e.cancelable) e.preventDefault();
  };
  // A pinch on a trackpad comes as a wheel with the control key. The plain wheel scrolls the page.
  function wheel(e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const [x, y] = spot(e);
    const [w, h] = size();
    orbit.pinch(Math.exp(-e.deltaY * 0.01), x - w / 2, h / 2 - y, 0, 0, w, h);
    orbit.drop(true);
    moved();
  }
  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !orbit.key(e.key)) return;
    e.preventDefault();
    moved();
  }
  const events = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['touchmove', keep], ['touchstart', keep], ['wheel', wheel], ['keydown', key]];
  for (const [n, f] of events) canvas.addEventListener(n, f, { passive: false });
  canvas.style.touchAction = 'pan-y';
  return { off: () => events.forEach(([n, f]) => canvas.removeEventListener(n, f)), busy: () => fingers.size > 0 };
}
