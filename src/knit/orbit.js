// How the user turns and zooms the item. It knows angles and points, no screen events (src/knit/hands.js) and no WebGL.
// The camera goes around the item, and the light goes with the camera, so for them the item turns in the light of a room.
import { cameraView } from './engine/camera.js';
import { add, clamp, dot, lerp, mul, project, sub } from './engine/vec.js';
import { around, between, frameOf, lift, roll, spin, viewOf } from './grip.js';

const FRICTION = 3.4; // how fast a turn comes to rest, for one second
const FAST = 14; // radians in one second: a harder fling does not spin it more
const JUST = 0.09; // seconds before the finger goes up that give the speed of a fling
const STILL = 0.03; // radians in one second: slower than this is rest
const TILT = [-0.12, 1.45]; // an item that stands: from a little below to almost straight above
const LOW = 0.3; // an item that lies: never lower than this over the paper
const CLOSE = 4; // cm: the least height of fabric in the picture
const FAR = 1.06; // the most distance, as a part of the first one
const GIVE = 0.35; // how much a zoom goes on over its end
const MIDDLE = 0.45; // nearer to the axis than this part of the item, a finger turns it as if it was here
const SOFT = 0.35; // of that: a way that hardly moves the point under the finger is not used to follow it
const SLIP = 3; // pixels: when what the user holds is so far from their finger, the finger slid off
const BALL = 0.8; // of the item: the ball in their hand
const DRAW = 0.22; // of the width of the picture: so far an item that lies moves with their finger, where its turn is not enough
const BACK = 12; // how fast it goes back to its place then, for one second
const LAND = 14; // how fast it lands on its lowest view after a fling, for one second
const KEYS = { ArrowLeft: ['az', -0.26], ArrowRight: ['az', 0.26], ArrowUp: ['el', -0.18], ArrowDown: ['el', 0.18], '+': ['zoom', 1.35], '=': ['zoom', 1.35], '-': ['zoom', 1 / 1.35], 0: ['home'], Home: ['home'] };

// reduced: the user wants less motion, so nothing goes on by itself.
export function createOrbit({ reduced = () => false } = {}) {
  const cam = { at: [0, 0, 0], dist: 60, az: 0, el: 0.3, roll: 0, fov: 0.42, shiftX: 0, shiftY: 0 };
  let home = { ...cam };
  let size = 10; // cm from the middle of the item to its side
  let lies = false;
  let v = [0, 0, 0]; // the speed: { around, up } of an item that stands, a turn as spin() takes it of one that lies
  let going = null; // a way to another view: { from, to, turn, t, time }
  let raw = 60; // the distance that their fingers ask for
  let hand = null; // what their finger holds
  let trail = []; // where it was in the last moments: { t (seconds), az, el, frame }

  const low = () => (lies ? LOW : TILT[0]);
  const near = () => Math.min(home.dist, CLOSE / 2 / Math.tan(cam.fov / 2));
  const soft = (d) => (d < near() ? near() * (d / near()) ** GIVE : d > home.dist * FAR ? home.dist * FAR * (d / (home.dist * FAR)) ** GIVE : d);
  const stop = () => (v = [0, 0, 0]);
  function rest() {
    stop();
    going = hand = null;
    raw = cam.dist;
  }
  // view: the first camera (engine/camera.js, fitCamera). radius: of the item. keep: stay near what the user looks at now. flat: it
  // lies on the paper.
  function start(view, radius, keep = false, flat = false) {
    const old = keep && { az: cam.az - home.az, el: cam.el - home.el, roll: cam.roll, zoom: home.dist / cam.dist, at: cam.at };
    home = { ...cam, roll: 0, shiftX: 0, shiftY: 0, ...view, at: [...view.at] };
    size = radius;
    lies = flat;
    Object.assign(cam, home, { at: [...home.at] });
    if (old) Object.assign(cam, { az: home.az + old.az, el: home.el + old.el, roll: old.roll, dist: home.dist / old.zoom }, old.zoom > 1.05 ? { at: old.at } : {});
    rest();
  }
  const fly = (to, time) => {
    stop();
    const end = { ...cam, ...to };
    // With a turn of the picture in it, the way is one turn around one axis. Else it is a way around and a way up.
    const turn = cam.roll || end.roll ? { from: frameOf(cam), by: between(frameOf(cam), frameOf(end)) } : null;
    going = { from: { ...cam, at: [...cam.at] }, to: end, turn, t: reduced() ? 1 : 0, time };
  };
  // The nearest full turn, so a way back is never longer than half a round.
  const nearest = (az) => cam.az + ((((az - cam.az + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const reset = () => fly({ ...home, at: [...home.at], az: nearest(home.az) }, 0.5);

  const spot = (p, w, h, view = cam) => {
    const [x, y] = project(cameraView(view, w, h).m, p);
    return [((x + 1) * w) / 2, ((1 - y) * h) / 2];
  };
  // How a point of the item moves on the screen (pixels) when the camera goes around (az) or up (el) by one radian.
  const swing = (p, w, h, way) => {
    const [a, b] = [-0.005, 0.005].map((d) => spot(p, w, h, { ...cam, [way]: cam[way] + d }));
    return [(b[0] - a[0]) * 100, (b[1] - a[1]) * 100];
  };
  const seen = (p, w, h) => dot(sub(p, cam.at), cameraView(cam, w, h).dir) > 0;
  const reach = (h) => Math.min(size, Math.tan(cam.fov / 2) * cam.dist); // cm: what the user sees of the item, when the user is close

  // An item that stands: one step to where a point has moved by dx, dy on the screen. It gives false when the point is too near
  // to the axis to lead, or went behind the item.
  function turn(dx, dy, p, w, h) {
    const px = h / 2 / Math.tan(cam.fov / 2) / cam.dist; // pixels for one cm
    const least = MIDDLE * reach(h) * px;
    let a = swing(p, w, h, 'az');
    let e = swing(p, w, h, 'el');
    const [l, k] = seen(p, w, h) ? [Math.hypot(...a), e[1]] : [0, 0];
    const leads = l >= least && k >= least;
    if (l < least) {
      const front = swing(add(cam.at, mul([Math.sin(cam.az), 0, Math.cos(cam.az)], MIDDLE * reach(h))), w, h, 'az');
      a = a.map((x, i) => lerp(front[i], x, l / least));
    }
    if (k < least) e = [0, reach(h) * px];
    // The best turn and tilt for this way of the finger. calm keeps them small where both move the point in the same line.
    const calm = (SOFT * least) ** 2;
    const [aa, ae, ee] = [a[0] ** 2 + a[1] ** 2 + calm, a[0] * e[0] + a[1] * e[1], e[0] ** 2 + e[1] ** 2 + calm];
    const [ad, ed] = [a[0] * dx + a[1] * dy, e[0] * dx + e[1] * dy];
    const all = aa * ee - ae * ae;
    cam.az += (ad * ee - ed * ae) / all;
    cam.el = clamp(cam.el + (ed * aa - ad * ae) / all, ...TILT);
    return leads;
  }
  // What the user holds goes to their finger, to a part of a pixel. Where the item cannot follow (at the end of the tilt, or at its
  // side), the finger slides off: from there on it holds the front, so the item goes on to turn, and a way back starts at once.
  function table(x, y, w, h) {
    let off = 0; // how far the finger is from it
    for (let k = 0, leads = true, before = Infinity; k < 4; k++, before = off) {
      const [sx, sy] = spot(hand.p, w, h);
      const [dx, dy] = [x - hand.dx - sx, y - hand.dy - sy];
      off = Math.hypot(dx, dy);
      if (!leads || k === 3 || off < 0.1 || off > before / 2) break; // more steps would only spin it
      leads = turn(dx, dy, hand.p, w, h);
    }
    if (off > SLIP) hold(null, x, y, w, h);
  }
  // Without p, and for a place that is behind the item, their finger holds the front of the item.
  function hold(p, x, y, w, h) {
    const at = p && seen(p, w, h) ? p : add(cam.at, mul(cameraView(cam, w, h).dir, size * 0.8));
    const [sx, sy] = spot(at, w, h);
    hand = { p: at, dx: x - sx, dy: y - sy };
  }

  // An item that lies: a ball in their hand. It is a way from where the finger came down, so the same way back gives the same view.
  // mid: the middle of the item on the screen. It is not the middle of the picture while the item goes back to its place.
  const onItem = (x, y, [mx, my], { cm }) => [(x - mx) / cm, (my - y) / cm];
  function take(p, x, y, w, h) {
    const [sx, sy] = p ? spot(p, w, h) : [x, y];
    const mid = [((1 - cam.shiftX) * w) / 2, ((1 + cam.shiftY) * h) / 2];
    const wide = Math.max(BALL * reach(h), p ? Math.hypot(...sub(p, cam.at)) : 0);
    hand = { p, dx: x - sx, dy: y - sy, mid, wide, frame: frameOf(cam), from: onItem(x, y, mid, cameraView(cam, w, h)) };
  }
  function ball(x, y, w, h) {
    Object.assign(cam, viewOf(roll(hand.frame, hand.from, onItem(x, y, hand.mid, cameraView(cam, w, h)), hand.wide, LOW)));
    if (!hand.p) return;
    // A stitch near the middle of a flat item moves less than their finger when the item turns. The item goes the rest of the way.
    Object.assign(cam, { shiftX: 0, shiftY: 0 });
    const [sx, sy] = spot(hand.p, w, h);
    const [dx, dy] = [x - hand.dx - sx, y - hand.dy - sy];
    const [l, most] = [Math.hypot(dx, dy), DRAW * w];
    const k = l > most ? (most + (l - most) / (1 + (2 * (l - most)) / most)) / l : 1;
    Object.assign(cam, { shiftX: (-2 * dx * k) / w, shiftY: (2 * dy * k) / h });
  }

  // Finger comes down on a picture of w x h. p: the place on the item under it, or null next to the item. t: the time in seconds.
  function grab(p, x, y, w, h, t) {
    rest();
    (lies ? take : hold)(p, x, y, w, h);
    trail = [];
    note(t);
  }
  const note = (t) => {
    trail.push({ t, az: cam.az, el: cam.el, frame: lies && frameOf(cam) });
    while (trail.length > 2 && t - trail[1].t > JUST) trail.shift();
  };
  function follow(x, y, w, h, t) {
    if (!hand) return;
    going = null;
    (lies ? ball : table)(x, y, w, h);
    note(t);
  }
  // Two fingers: scale since the last event, mx, my: the point between them from the middle of the picture (y up), dx, dy: how it
  // moved. That point of the item stays between the fingers.
  function pinch(scale, mx, my, dx, dy, w, h) {
    going = hand = null;
    stop();
    const view = cameraView(cam, w, h);
    const old = cam.dist;
    raw /= scale;
    cam.dist = soft(raw);
    const cm = old / view.px;
    const k = 1 - cam.dist / old;
    const cm2 = cam.dist / view.px;
    cam.at = add(cam.at, add(mul(view.right, mx * cm * k - dx * cm2), mul(view.up, my * cm * k + dy * cm2)));
    inside();
  }
  // The middle of the picture stays on the item.
  function inside() {
    const free = clamp(1 - cam.dist / home.dist, 0, 1) * size;
    const d = cam.at.map((x, i) => x - home.at[i]);
    const l = Math.hypot(...d);
    if (l > free) cam.at = d.map((x, i) => home.at[i] + (x * free) / (l || 1));
  }
  // The last finger is up. slow: the user stopped before that, so nothing goes on. Else it goes on with the speed of the last moments.
  function drop(slow) {
    const [a, b] = [trail[0], trail.at(-1)];
    const time = hand && !slow && !reduced() ? b.t - a.t : 0;
    stop();
    if (time > 0) {
      v = mul(lies ? between(a.frame, b.frame) : [b.az - a.az, b.el - a.el, 0], 1 / Math.max(time, 0.008));
      v = mul(v, Math.min(1, FAST / (Math.hypot(...v) || 1)));
    }
    if (reduced()) Object.assign(cam, { shiftX: 0, shiftY: 0 });
    hand = null;
    trail = [];
    const end = clamp(raw, near(), home.dist * FAR);
    if (Math.abs(end - cam.dist) > 1e-3) fly({ dist: end }, 0.28);
    raw = end;
  }
  // The same ways for keys and buttons. It gives false for a key that is not ours.
  function key(name) {
    const [what, much] = KEYS[name] || [];
    if (!what) return false;
    const to = going ? going.to : cam;
    if (what === 'home') reset();
    else if (what === 'zoom') fly({ dist: clamp(to.dist / much, near(), home.dist) }, 0.25);
    else fly({ [what]: what === 'el' ? clamp(to.el + much, low(), TILT[1]) : to.az + much }, 0.25);
    return true;
  }
  // One step of time in seconds. It gives true while something moves.
  function step(dt) {
    const back = settle(dt);
    if (going) return fliesOn(dt);
    if (Math.hypot(...v) < STILL) return back;
    const f = Math.exp(-FRICTION * dt);
    // The way for this step is exact, so a slow phone coasts as far as a fast one.
    const way = mul(v, (1 - f) / FRICTION);
    v = mul(v, f);
    if (!lies) {
      cam.az += way[0];
      cam.el = clamp(cam.el + way[1], ...TILT);
      return true;
    }
    const next = spin(frameOf(cam), way);
    const g = Math.exp(-LAND * dt);
    const over = lift(next, LOW + (cam.el - LOW) * g);
    if (over !== next) v = [v[0] * g, v[1], v[2] * g]; // near its lowest view only the way around goes on
    Object.assign(cam, viewOf(over));
    return true;
  }
  // An item that went away with their finger goes back to its place.
  function settle(dt) {
    if (hand || !(cam.shiftX || cam.shiftY)) return false;
    const f = Math.exp(-BACK * dt);
    const done = Math.hypot(cam.shiftX, cam.shiftY) * f < 1e-3;
    Object.assign(cam, done ? { shiftX: 0, shiftY: 0 } : { shiftX: cam.shiftX * f, shiftY: cam.shiftY * f });
    return true;
  }
  function fliesOn(dt) {
    const { from, to, turn: by, time } = going;
    going.t = Math.min(1, going.t + dt / time);
    const e = 1 - (1 - going.t) ** 3;
    cam.dist = from.dist * (to.dist / from.dist) ** e;
    Object.assign(cam, by ? viewOf(spin(by.from, mul(by.by, e))) : { az: lerp(from.az, to.az, e), el: lerp(from.el, to.el, e) });
    cam.at = from.at.map((x, i) => lerp(x, to.at[i], e));
    raw = cam.dist;
    if (going.t >= 1) {
      Object.assign(cam, { az: to.az, el: to.el, roll: to.roll });
      going = null;
    }
    return true;
  }
  const away = () => Math.hypot(...between(frameOf(home), frameOf(cam))) > 0.015 || Math.abs(1 - cam.dist / home.dist) > 0.02;
  // How far it is turned around: the light goes with it.
  const turned = () => (cam.roll ? around(frameOf(home), frameOf(cam)) : cam.az - home.az);
  return { cam, start, rest, grab, follow, pinch, drop, reset, key, step, away, zoom: () => home.dist / cam.dist, turned };
}
