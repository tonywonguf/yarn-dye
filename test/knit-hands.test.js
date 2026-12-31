// How the user turns and zooms the item: the camera, their fingers, and how sharp the picture is while it moves.
import { describe, expect, test } from 'bun:test';
import { cameraView } from '../src/knit/engine/camera.js';
import { project } from '../src/knit/engine/vec.js';
import { attachHands } from '../src/knit/hands.js';
import { createOrbit } from '../src/knit/orbit.js';
import { LEVELS, createPace } from '../src/knit/pace.js';

const [W, H] = [390, 520];
const HOME = { at: [0, 0, 0], dist: 50, az: 0.2, el: 0.3, fov: 0.42 };
const NEAR = 2 / Math.tan(0.21); // 4 cm of fabric in the height of the picture
const orbitAt = (view = {}, more = {}) => {
  const o = createOrbit(more);
  o.start({ ...HOME, ...view }, 8);
  return o;
};
// Where a point of the item is on the screen, in pixels from the middle, y down.
const screen = ({ cam }, p) => {
  const [x, y] = project(cameraView(cam, W, H).m, p);
  return [(x * W) / 2, (-y * H) / 2];
};
const run = (o, dt = 1 / 60, most = 20) => {
  let t = 0;
  while (o.step(dt)) {
    t += dt;
    if (t > most) throw new Error('it does not stop');
  }
  return t;
};

// A finger comes down on the place p of the item (null: next to it, at x, y) and goes by dx, dy in n steps. It gives how far the
// place was from the finger after each step.
let clock = 5;
function pull(o, p, dx, dy, n = 20, dt = 1 / 60, [x, y] = [W / 2, H / 2]) {
  const [sx, sy] = p ? screen(o, p).map((v, i) => v + [W, H][i] / 2) : [x, y];
  o.grab(p, sx, sy, W, H, (clock += 1));
  return Array.from({ length: n }, (_, i) => {
    const at = [sx + (dx * (i + 1)) / n, sy + (dy * (i + 1)) / n];
    o.follow(...at, W, H, (clock += dt));
    const now = p ? screen(o, p) : [0, 0];
    return Math.hypot(now[0] + W / 2 - at[0], now[1] + H / 2 - at[1]);
  });
}
const REACH = 0.45 * 8 * (H / 2 / Math.tan(0.21) / 50); // pixels: nearer to the axis than this, the item turns as if it was here

describe('one finger turns the item', () => {
  test.each([[0.1, 6, 1], [0.3, 7, -2], [0.9, 5, 3]])('from the height %p, the point under the finger stays under it in each direction', (el, z, y) => {
    for (const [dx, dy] of [[40, 0], [-40, 0], [0, 40], [30, 25], [-30, 25], [2, 0], [0, 1]]) {
      const o = orbitAt({ el, az: 0 });
      const p = [0, y, z];
      const from = screen(o, p);
      expect(Math.max(...pull(o, p, dx, dy))).toBeLessThan(1);
      if (Math.abs(dx) > 9) expect(Math.sign(o.turned())).toBe(-Math.sign(dx)); // the camera goes the other way
      if (dy > 9) expect(o.cam.el).toBeGreaterThan(el);
      pull(o, p, -dx, -dy); // and back: nothing is lost on the way
      expect(Math.hypot(...screen(o, p).map((v, i) => v - from[i]))).toBeLessThan(0.3);
    }
  });
  test('the first pixel counts', () => {
    const o = orbitAt({ az: 0 });
    pull(o, [0, 1, 7], 1, 0, 1);
    expect(o.turned()).toBeLessThan(-0.0045);
  });
  test('a point at the side of the item goes with a finger in each way, up and down too', () => {
    for (const [dx, dy] of [[40, 0], [-30, 20], [20, -20], [0, 30]]) expect(Math.max(...pull(orbitAt({ az: 0 }), [4, 2, 5], dx, dy))).toBeLessThan(1);
  });
  test('where the item cannot follow, the finger slides over it, and the way back starts at once', () => {
    const o = orbitAt({ az: 0, el: 1.3 });
    const p = [0, 3, 6];
    const [sx, sy] = screen(o, p).map((v, i) => v + [W, H][i] / 2);
    o.grab(p, sx, sy, W, H, 0);
    for (let i = 1; i <= 30; i++) o.follow(sx, sy + i * 9, W, H, i / 60);
    expect(o.cam.el).toBeCloseTo(1.45, 9); // the end of the tilt
    o.follow(sx, sy + 270 - 9, W, H, 31 / 60);
    expect(o.cam.el).toBeLessThan(1.44);
  });
  test('next to the item it turns too, like its front', () => {
    const on = orbitAt();
    pull(on, null, 10, 0, 1);
    expect(on.turned()).toBeLessThan(-0.01);
    expect(on.turned()).toBeGreaterThan(-10 / REACH);
    const off = orbitAt();
    pull(off, null, -10, 0, 1);
    expect(off.turned()).toBeCloseTo(-on.turned(), 2);
  });
  test('a stitch that goes behind the item does not turn it back', () => {
    for (const el of [0.1, 0.3, 0.9]) {
      const o = orbitAt({ az: 0, el });
      const p = [0, 1, 7];
      const [sx, sy] = screen(o, p).map((v, i) => v + [W, H][i] / 2);
      o.grab(p, sx, sy, W, H, 0);
      let last = 0;
      for (let i = 1; i <= 60; i++) {
        o.follow(sx - i * 12, sy, W, H, i / 60);
        expect(o.turned()).toBeGreaterThan(last);
        expect(o.turned() - last).toBeLessThan((12 / REACH) * 1.6);
        last = o.turned();
      }
      expect(last).toBeGreaterThan(4);
    }
    const o = orbitAt({ az: 0, el: 0.1 });
    pull(o, [2, 0, -6], 20, 0, 4); // a place that the user sees at the far side
    expect(o.turned()).toBeLessThan(-0.05);
  });
  test('near the axis, and at the edge, a finger does not spin it', () => {
    for (const p of [[0, 0, 0.01], [7.99, 0, 0.1]]) {
      const o = orbitAt({ az: 0 });
      pull(o, p, 10, 0, 1);
      expect(Math.abs(o.turned())).toBeGreaterThan(0.03);
      expect(Math.abs(o.turned())).toBeLessThan((10 / REACH) * 1.1);
    }
  });
  test('close to the stitches, the turn is as slow as what the user sees is small', () => {
    const o = orbitAt({ az: 0 });
    o.cam.dist = 12;
    o.cam.at = [0, 0, 4];
    expect(Math.max(...pull(o, [0.3, 0.2, 7.9], 50, 20))).toBeLessThan(1);
    expect(Math.abs(o.turned())).toBeLessThan(0.3);
  });
  test('up and down tilts it, from a little below to almost straight above', () => {
    const o = orbitAt();
    pull(o, null, 0, 10, 1);
    expect(o.cam.el).toBeGreaterThan(0.32);
    pull(o, null, 0, 3000, 99);
    expect(o.cam.el).toBeCloseTo(1.45, 9);
    pull(o, null, 0, -3000, 99);
    expect(o.cam.el).toBeCloseTo(-0.12, 9);
  });
  test('a move without a finger does nothing', () => {
    const o = orbitAt();
    o.follow(50, 50, W, H, 1);
    expect(o.away()).toBe(false);
  });
});

describe('it coasts after a fling', () => {
  const fling = (more, dt = 1 / 60, px = 8, view = {}) => {
    const o = orbitAt(view, more);
    pull(o, null, -12 * px, 0, 12);
    const az = o.cam.az;
    o.drop(false);
    const first = o.cam.az;
    o.step(1e-4);
    const speed = (o.cam.az - first) / 1e-4;
    const time = 1e-4 + run(o, dt);
    return { way: o.cam.az - az, time, speed };
  };
  test('in the way of the finger, and it comes to rest', () => {
    const { way, time, speed } = fling();
    expect(way).toBeGreaterThan(0.1);
    // The speed goes down by e in 1 / 3.4 of a second, so the way is the speed divided by 3.4.
    expect(way / (speed / 3.4)).toBeGreaterThan(0.95);
    expect(way / (speed / 3.4)).toBeLessThan(1.03);
    expect(time).toBeGreaterThan(1);
    expect(time).toBeLessThan(2.5);
  });
  test('it starts with the speed of the finger at the end, not with the mean of the whole way', () => {
    const o = orbitAt();
    o.grab(null, 300, 260, W, H, 0);
    for (let i = 1; i <= 40; i++) o.follow(300 - i * 0.2, 260, W, H, i / 60); // slow
    let az = 0;
    for (let i = 1; i <= 8; i++) {
      az = o.cam.az;
      o.follow(292 - i * 10, 260, W, H, (40 + i) / 60); // fast
    }
    const speed = (o.cam.az - az) * 60;
    o.drop(false);
    const from = o.cam.az;
    o.step(1e-4);
    expect((o.cam.az - from) / 1e-4 / speed).toBeGreaterThan(0.75);
    expect((o.cam.az - from) / 1e-4 / speed).toBeLessThan(1.05);
  });
  test('from 3000 to 6000 pixels in one second it goes on for 1 to 2.5 seconds, and not faster than the user can see', () => {
    for (const speed of [3000, 4500, 6000]) for (const el of [0.3, 0.9]) {
      const f = fling({}, 1 / 60, speed / 60, { el });
      expect(f.time).toBeGreaterThan(1);
      expect(f.time).toBeLessThan(2.5);
      expect(f.speed).toBeLessThanOrEqual(14);
      expect(f.speed).toBeGreaterThan(5);
    }
  });
  test('a slow phone coasts as far as a fast one', () => expect(fling({}, 1 / 15).way).toBeCloseTo(fling({}, 1 / 120).way, 1));
  test('not when the user stopped before, not when the user wants less motion, not after a new touch', () => {
    expect(fling({ reduced: () => true }).way).toBe(0);
    for (const stop of ['drop', 'rest']) {
      const o = orbitAt();
      pull(o, null, -20, 9, 1);
      o[stop](true);
      expect(o.step(1 / 60)).toBe(false);
    }
    const o = orbitAt();
    pull(o, null, -60, 0, 5);
    o.drop(false);
    expect(o.step(1 / 60)).toBe(true);
    o.grab(null, 100, 100, W, H, 99);
    expect(o.step(1 / 60)).toBe(false);
  });
  test('two moves in the same moment give no endless speed', () => {
    const o = orbitAt();
    o.grab(null, 100, 100, W, H, 1);
    o.follow(101, 100, W, H, 1);
    o.drop(false);
    expect(o.step(1 / 60)).toBe(false);
  });
  test('the tilt goes on in the way of the finger, up and down', () => {
    for (const dy of [-24, 24]) {
      const o = orbitAt({ el: 0.6 });
      pull(o, null, 0, dy, 4);
      const el = o.cam.el;
      o.drop(false);
      run(o);
      expect(Math.sign(o.cam.el - el)).toBe(Math.sign(dy));
      expect(Math.abs(o.cam.el - el)).toBeGreaterThan(0.1);
    }
  });
  test('the tilt coasts to its end and not over it', () => {
    const o = orbitAt({ el: 1.1 });
    pull(o, null, 0, 48, 4);
    const el = o.cam.el;
    o.drop(false);
    run(o);
    expect(o.cam.el).toBeGreaterThan(el + 0.01);
    expect(o.cam.el).toBeLessThanOrEqual(1.45);
  });
});

describe('two fingers zoom', () => {
  test('the point between the fingers stays there, and moves with them', () => {
    const o = orbitAt();
    const view = cameraView(o.cam, W, H);
    const cm = o.cam.dist / view.px;
    const [mx, my] = [40, 60]; // from the middle, y up
    const p = o.cam.at.map((x, i) => x + (view.right[i] * mx + view.up[i] * my) * cm);
    for (let i = 0; i < 6; i++) o.pinch(1.15, mx, my, 0, 0, W, H);
    expect(o.zoom()).toBeCloseTo(1.15 ** 6, 6);
    const at = screen(o, p);
    expect([at[0], -at[1]]).toEqual([expect.closeTo(mx, 3), expect.closeTo(my, 3)]);
    o.pinch(1, mx, my, 7, 5, W, H);
    const next = screen(o, p);
    expect([next[0] - at[0], next[1] - at[1]]).toEqual([expect.closeTo(7, 1), expect.closeTo(5, 1)]);
  });
  test('it goes a little over its limits under the fingers, and comes back when they go', () => {
    const o = orbitAt();
    for (let i = 0; i < 20; i++) o.pinch(1.2, 0, 0, 0, 0, W, H);
    expect(o.cam.dist).toBeLessThan(NEAR);
    expect(o.cam.dist).toBeGreaterThan(NEAR * 0.5);
    o.drop(true);
    run(o);
    expect(o.cam.dist).toBeCloseTo(NEAR, 6);
    const asked = o.cam.dist / 0.8 ** 20; // more than 800 cm
    for (let i = 0; i < 20; i++) o.pinch(0.8, 0, 0, 0, 0, W, H);
    expect(o.cam.dist).toBeCloseTo(53 * (asked / 53) ** 0.35, 6);
    o.drop(true);
    expect(run(o)).toBeCloseTo(0.28, 1);
    expect(o.cam.dist).toBeCloseTo(53, 6);
  });
  test('the item stays in the picture: at its full size it is in the middle, and near it moves as far as its side', () => {
    const o = orbitAt();
    o.pinch(1, 0, 0, 300, 0, W, H);
    o.cam.at.forEach((x) => expect(x).toBeCloseTo(0, 9));
    o.pinch(2, 0, 0, 0, 0, W, H);
    for (let i = 0; i < 9; i++) o.pinch(1, 0, 0, 200, 100, W, H);
    expect(Math.hypot(...o.cam.at)).toBeCloseTo(4, 6); // half of 8 cm at two times the size
  });
  test('it follows the finger, also when the middle of the item is not at zero', () => {
    const o = orbitAt({ at: [0, 6, 0], az: 0, el: 0 });
    o.pinch(1.02, 0, 0, 0, 0, W, H);
    expect(o.zoom()).toBeCloseTo(1.02, 9);
    o.pinch(2 / 1.02, 0, 0, 0, 0, W, H);
    for (let i = 0; i < 9; i++) o.pinch(1, 0, 0, 200, 0, W, H);
    expect(o.cam.at.map((x) => +x.toFixed(6) + 0)).toEqual([-4, 6, 0]);
  });
  test('an item that is smaller than the limit does not zoom', () => {
    const o = orbitAt({ dist: 7 });
    o.pinch(3, 0, 0, 0, 0, W, H);
    o.drop(true);
    run(o);
    expect(o.cam.dist).toBeCloseTo(7, 6);
  });
  test('a pinch stops a turn', () => {
    const o = orbitAt();
    pull(o, null, -180, 0, 9);
    o.pinch(1.1, 0, 0, 0, 0, W, H);
    o.drop(false);
    expect(o.step(1 / 60)).toBe(false);
  });
});

describe('the way back and the keys', () => {
  test('back to the first view, the short way around', () => {
    for (const rounds of [-2.2, -0.6, 0.4, 0.9, 3.7]) {
      const o = orbitAt();
      o.cam.az += rounds * Math.PI * 2;
      o.cam.dist = 20;
      o.cam.at = [1, 2, 3];
      const from = o.cam.az;
      expect(o.away()).toBe(true);
      o.reset();
      expect(run(o)).toBeCloseTo(0.5, 1);
      expect(Math.abs(o.cam.az - from)).toBeLessThanOrEqual(Math.PI + 1e-9);
      expect(o.turned() / (Math.PI * 2)).toBeCloseTo(Math.round(rounds), 9);
      expect([o.cam.dist, o.cam.el]).toEqual([expect.closeTo(50, 9), expect.closeTo(0.3, 9)]);
      o.cam.at.forEach((x) => expect(x).toBeCloseTo(0, 9));
    }
  });
  test('it starts fast and ends slowly, and with less motion it is there at once', () => {
    const o = orbitAt();
    o.cam.el = 1.3;
    o.reset();
    o.step(0.25);
    expect((1.3 - o.cam.el) / 1).toBeCloseTo(0.875, 6);
    const calm = orbitAt({}, { reduced: () => true });
    calm.cam.el = 1.3;
    calm.reset();
    expect(calm.step(1 / 60)).toBe(true);
    expect(calm.cam.el).toBeCloseTo(0.3, 9);
    expect(calm.step(1 / 60)).toBe(false);
  });
  test('arrows turn, plus and minus zoom, 0 and Home go back', () => {
    const after = (...keys) => { const o = orbitAt(); keys.forEach((k) => expect(o.key(k)).toBe(true)); run(o); return o; };
    expect(after('ArrowRight').turned()).toBeCloseTo(0.26, 9);
    expect(after('ArrowLeft').turned()).toBeCloseTo(-0.26, 9);
    expect(after('ArrowUp').cam.el).toBeCloseTo(0.12, 9);
    expect(after('ArrowDown').cam.el).toBeCloseTo(0.48, 9);
    expect(after(...Array(9).fill('ArrowDown')).cam.el).toBeCloseTo(1.45, 9);
    for (const k of ['+', '=']) expect(after(k).zoom()).toBeCloseTo(1.35, 9);
    expect(after('+', '+', '-').zoom()).toBeCloseTo(1.35, 9);
    expect(after('-').zoom()).toBeCloseTo(1, 9); // never smaller than the first view
    expect(after(...Array(12).fill('+')).cam.dist).toBeCloseTo(NEAR, 6);
    // Fast presses add up, also before the first one is done.
    expect(after('ArrowRight', 'ArrowRight', 'ArrowRight').turned()).toBeCloseTo(0.78, 9);
    for (const k of ['0', 'Home']) expect(after('ArrowRight', '+', k).away()).toBe(false);
    expect(orbitAt().key('a')).toBe(false);
    expect(orbitAt().step(1)).toBe(false);
  });
  test('a small move is not a reason for the button that goes back', () => {
    const o = orbitAt();
    expect(o.away()).toBe(false);
    o.cam.az += 0.01;
    expect(o.away()).toBe(false);
    o.cam.el += 0.015;
    expect(o.away()).toBe(true);
    o.cam.el = 0.3;
    o.cam.dist = 45;
    expect(o.away()).toBe(true);
  });
  test('a new item starts at its first view. A changed item keeps what the user looks at', () => {
    const o = orbitAt();
    o.cam.az += 0.7;
    o.cam.el += 0.1;
    o.cam.dist = 25;
    o.cam.at = [1, 0, 0];
    o.start({ ...HOME, az: 0, dist: 80 }, 12, true);
    expect([o.cam.az, o.cam.el, o.cam.dist, o.turned(), o.zoom()].map((x) => +x.toFixed(9))).toEqual([0.7, 0.4, 40, 0.7, 2]);
    expect(o.cam.at).toEqual([1, 0, 0]);
    o.start({ ...HOME, at: [0, 5, 0] }, 12);
    expect([o.cam.az, o.cam.dist, o.cam.at, o.away()]).toEqual([0.2, 50, [0, 5, 0], false]);
    o.cam.az += 0.5;
    o.start({ ...HOME, at: [0, 6, 0] }, 12, true); // no zoom: the middle of the new item counts
    expect(o.cam.at).toEqual([0, 6, 0]);
    expect(o.step(1 / 60)).toBe(false);
  });
});

/* ---------- fingers ---------- */
const P = [1, 2, 3];
function stage(pointed = P) {
  const on = new Map();
  const calls = [];
  const canvas = {
    clientWidth: W, clientHeight: H, style: {},
    getBoundingClientRect: () => ({ left: 100, top: 50 }),
    addEventListener: (n, f, o) => { on.set(n, f); expect(o.passive).toBe(false); },
    removeEventListener: (n, f) => on.get(n) === f && on.delete(n),
    setPointerCapture: (id) => calls.push(['capture', id]),
  };
  const orbit = Object.fromEntries(['rest', 'grab', 'follow', 'pinch', 'drop', 'reset'].map((n) => [n, (...a) => void calls.push([n, ...a])]));
  orbit.key = (k) => k === '+';
  const hands = attachHands(canvas, { orbit, point: (x, y) => { calls.push(['point', x, y]); return pointed; }, moved: () => calls.push(['moved']) });
  const fire = (type, x = 0, y = 0, t = 0, more = {}) => {
    const e = { type, clientX: 100 + x, clientY: 50 + y, timeStamp: t, pointerId: 1, pointerType: 'touch', button: 0, cancelable: true, touches: [1], stopped: false, preventDefault() { e.stopped = true; }, ...more };
    on.get(type)(e);
    return e.stopped;
  };
  const of = (name) => calls.filter((c) => c[0] === name).map((c) => c.slice(1));
  return { canvas, on, calls, hands, fire, of };
}

describe('one finger', () => {
  test('on the item: it turns from its first pixel, and what it holds is known one time', () => {
    const s = stage();
    expect(s.fire('pointerdown', 10, 20, 8)).toBe(false);
    expect(s.fire('touchstart')).toBe(true); // Safari asks here if the page can scroll: no
    expect(s.hands.busy()).toBe(true);
    expect(s.of('grab')).toEqual([[P, 10, 20, W, H, 0.008]]);
    expect(s.of('capture')).toEqual([[1]]);
    s.fire('pointermove', 10, 21, 16);
    s.fire('pointermove', 14, 40, 26);
    expect(s.of('follow')).toEqual([[10, 21, W, H, 0.016], [14, 40, W, H, 0.026]]);
    expect(s.of('point')).toEqual([[10, 20]]);
    expect(s.fire('touchmove')).toBe(true);
    expect(s.of('moved')).toHaveLength(2);
    s.fire('pointerup', 14, 40, 40);
    expect(s.of('drop')).toEqual([[false]]);
    expect(s.hands.busy()).toBe(false);
  });
  test('the place of the canvas is read one time for each touch', () => {
    const s = stage();
    let reads = 0;
    const box = s.canvas.getBoundingClientRect;
    s.canvas.getBoundingClientRect = () => (reads++, box());
    for (const t of [0, 500]) {
      s.fire('pointerdown', 10, 20, t);
      for (let i = 1; i < 9; i++) s.fire('pointermove', 10 + i, 20, t + i * 16);
      s.fire('pointerup', 18, 20, t + 140);
    }
    expect(reads).toBe(2);
  });
  test('a fling late in the day coasts too: only the last moment counts', () => {
    const s = stage();
    s.fire('pointerdown', 10, 20, 9e6);
    s.fire('pointermove', 40, 20, 9e6 + 16);
    s.fire('pointerup', 40, 20, 9e6 + 24);
    expect(s.of('drop')).toEqual([[false]]);
  });
  test('a finger that stops before it goes up lets the item stand', () => {
    for (const [ms, slow] of [[60, false], [84, true]]) {
      const s = stage();
      s.fire('pointerdown', 10, 20, 0);
      s.fire('pointermove', 40, 20, 16);
      s.fire('pointerup', 40, 20, 16 + ms);
      expect(s.of('drop')).toEqual([[slow]]);
    }
  });
  test('next to the item, up or down belongs to the page, also when it goes to the side later', () => {
    const s = stage(null);
    s.fire('pointerdown', 10, 20, 0);
    expect(s.fire('touchstart')).toBe(false);
    s.fire('pointermove', 12, 30, 16);
    s.fire('pointermove', 90, 30, 32);
    expect([s.of('grab'), s.of('follow'), s.of('capture')]).toEqual([[], [], []]);
    expect(s.fire('touchmove')).toBe(false);
    s.fire('pointercancel', 90, 30, 40);
    expect([s.hands.busy(), s.of('reset'), s.of('drop')]).toEqual([false, [], [[true]]]);
    expect(s.canvas.style.touchAction).toBe('pan-y');
  });
  test('next to the item, to the side turns it, after 5 pixels', () => {
    const s = stage(null);
    s.fire('pointerdown', 10, 20, 0);
    s.fire('pointermove', 14, 21, 8);
    expect(s.of('grab')).toEqual([]); // not sure yet
    expect(s.fire('touchmove')).toBe(false);
    s.fire('pointermove', 16, 21, 16);
    expect(s.of('grab')).toEqual([[null, 10, 20, W, H, 0]]);
    expect(s.of('follow')).toEqual([[16, 21, W, H, 0.016]]);
    expect(s.fire('touchmove')).toBe(true); // now the page must not scroll
    s.fire('pointermove', 16, 60, 24); // after that, each way turns it
    expect(s.of('follow')).toHaveLength(2);
    s.fire('pointerup', 16, 60, 30);
    expect(s.of('drop')).toEqual([[false]]);
  });
  test('a mouse turns at once in each way, also next to the item, only with its first button', () => {
    const s = stage(null);
    s.fire('pointerdown', 0, 0, 0, { pointerType: 'mouse', button: 2 });
    expect(s.hands.busy()).toBe(false);
    s.fire('pointermove', 5, 5, 8);
    s.fire('pointerup', 5, 5, 9);
    expect(s.of('rest')).toEqual([]);
    s.fire('pointerdown', 0, 0, 0, { pointerType: 'mouse' });
    s.fire('pointermove', 0, 2, 16, { pointerType: 'mouse' });
    expect(s.of('follow')).toEqual([[0, 2, W, H, 0.016]]);
  });
  test('a touch stops the item that coasts, on the item and next to it', () => {
    for (const p of [P, null]) {
      const s = stage(p);
      s.fire('pointerdown', 1, 1);
      expect(s.of('rest')).toEqual([[]]);
    }
  });
});

describe('two fingers', () => {
  const two = () => {
    const s = stage();
    s.fire('pointerdown', 100, 200, 0);
    s.fire('pointerdown', 200, 200, 5, { pointerId: 2 });
    return s;
  };
  test('they zoom around the point between them, and move the item', () => {
    const s = two();
    s.fire('pointermove', 220, 200, 16, { pointerId: 2 });
    const [scale, mx, my, dx, dy, w, h] = s.of('pinch')[0];
    expect([scale, mx, my, dx, dy, w, h]).toEqual([1.2, 150 - W / 2, H / 2 - 200, 10, 0, W, H]);
    s.fire('pointermove', 100, 210, 20);
    expect(s.of('pinch')[1][0]).toBeCloseTo(Math.hypot(120, 10) / 120, 9);
    expect(s.of('pinch')[1].slice(3, 5)).toEqual([0, 5]);
    expect(s.of('follow')).toEqual([]);
    expect(s.of('capture')).toEqual([[1], [2]]);
    expect(s.fire('touchmove', 0, 0, 0, { touches: [1, 2] })).toBe(true);
    expect(s.fire('touchstart', 0, 0, 0, { touches: [1, 2] })).toBe(true);
    expect(s.fire('touchmove', 0, 0, 0, { touches: [1, 2], cancelable: false })).toBe(false);
  });
  test('the finger that stays turns the item from where it is, so nothing jumps', () => {
    const s = two();
    s.fire('pointermove', 110, 200, 16);
    s.fire('pointerup', 200, 200, 30, { pointerId: 2 });
    expect(s.of('drop')).toEqual([[true]]); // the zoom goes back into its limits, and nothing coasts
    expect(s.of('grab').at(-1)).toEqual([P, 110, 200, W, H, 0.03]);
    s.fire('pointermove', 150, 200, 40);
    expect(s.of('follow')).toEqual([[150, 200, W, H, 0.04]]);
    s.fire('pointerup', 150, 200, 50);
    expect(s.of('drop')).toEqual([[true], [false]]);
    expect([s.of('reset'), s.hands.busy()]).toEqual([[], false]);
  });
  test('two fingers that go up and tap are no tap of one', () => {
    const s = two();
    s.fire('pointerup', 200, 200, 30, { pointerId: 2 });
    s.fire('pointerup', 100, 200, 40);
    s.fire('pointerdown', 100, 200, 90);
    s.fire('pointerup', 100, 200, 120);
    expect(s.of('reset')).toEqual([]);
  });
});

describe('taps, wheel and keys', () => {
  const tap = (s, x, y, t, long = 60) => { s.fire('pointerdown', x, y, t); s.fire('pointerup', x, y, t + long); };
  const resets = (...taps) => { const s = stage(); taps.forEach((a) => tap(s, ...a)); return s.of('reset').length; };
  test('two fast taps at one place go back to the first view', () => {
    expect(resets([50, 50, 0], [60, 55, 200])).toBe(1);
    expect(resets([50, 50, 0])).toBe(0);
    expect(resets([50, 50, 0], [50, 50, 500])).toBe(0); // too late
    expect(resets([50, 50, 0], [90, 50, 200])).toBe(0); // another place
    expect(resets([50, 50, 0, 300], [50, 50, 400, 300])).toBe(0); // long presses
    expect(resets([50, 50, 0], [50, 50, 200], [50, 50, 400])).toBe(1); // the third tap is a new first one
    expect(resets([50, 50, 0], [50, 50, 200], [50, 50, 400], [50, 50, 600])).toBe(2);
  });
  test('a fling and a tap are not two taps, and a touch that the phone takes away is no tap', () => {
    const s = stage();
    tap(s, 50, 50, 0);
    s.fire('pointerdown', 50, 50, 100);
    s.fire('pointermove', 62, 50, 110);
    s.fire('pointerup', 62, 50, 120);
    expect(s.of('reset')).toEqual([]);
    const c = stage();
    tap(c, 50, 50, 0);
    c.fire('pointerdown', 50, 50, 100);
    c.fire('pointercancel', 50, 50, 120);
    expect(c.of('reset')).toEqual([]);
  });
  test('the wheel zooms only with the control key, else the page scrolls', () => {
    const s = stage();
    expect(s.fire('wheel', 100, 100, 0, { deltaY: 50 })).toBe(false);
    expect(s.calls).toEqual([]);
    expect(s.fire('wheel', 100, 100, 0, { deltaY: -10, ctrlKey: true })).toBe(true);
    const [scale, ...rest] = s.of('pinch')[0];
    expect(scale).toBeCloseTo(Math.exp(0.1), 9);
    expect(rest).toEqual([100 - W / 2, H / 2 - 100, 0, 0, W, H]);
    expect([s.of('drop'), s.of('moved')]).toEqual([[[true]], [[]]]);
  });
  test('a key of ours stays here, another one or a shortcut goes to the page', () => {
    const s = stage();
    expect(s.fire('keydown', 0, 0, 0, { key: '+' })).toBe(true);
    expect(s.of('moved')).toHaveLength(1);
    expect(s.fire('keydown', 0, 0, 0, { key: 'a' })).toBe(false);
    for (const k of ['ctrlKey', 'metaKey', 'altKey']) expect(s.fire('keydown', 0, 0, 0, { key: '+', [k]: true })).toBe(false);
    expect(s.of('moved')).toHaveLength(1);
  });
  test('off lets go of the canvas', () => {
    const s = stage();
    expect(s.on.size).toBe(8);
    s.hands.off();
    expect(s.on.size).toBe(0);
  });
});

describe('how sharp it is while it moves', () => {
  const LAST = LEVELS.length - 1;
  const feed = (p, ms, n) => { for (let i = 0; i < n; i++) p.frame(ms); return p.level; };
  test('fast frames: after a while it goes up, one level at a time, to the best one', () => {
    const p = createPace(2);
    expect(feed(p, 16.7, 60)).toBe(2);
    expect(feed(p, 16.7, 5)).toBe(1);
    expect(feed(p, 16.7, 70)).toBe(0);
    expect(feed(p, 16.7, 300)).toBe(0);
    expect(p.quality).toBe(LEVELS[0]);
  });
  test('a level that does not exist is the lowest one', () => expect(createPace(9).quality).toBe(LEVELS[LAST]));
  test('three late frames of ten: it goes down', () => {
    const p = createPace(0);
    [70, 70, 16, 16, 40, 16, 16, 40, 16, 16, 16].forEach((ms) => p.frame(ms)); // the first two do not count
    expect(p.level).toBe(0);
    p.frame(40);
    expect(p.level).toBe(1);
    const q = createPace(1);
    [16, 16, 16, 16, 40, 16, 16, 40, 16, 16, 16, 16].forEach((ms) => q.frame(ms));
    expect(q.level).toBe(1); // two are not enough
    expect(feed(createPace(0), 20, 30)).toBe(0); // the clock of a browser is not exact
    expect(feed(createPace(0), 22, 12)).toBe(1); // one frame in four is lost
  });
  test('a late frame with an early one after it is not slow: no picture is lost', () => {
    const p = createPace(0);
    for (let i = 0; i < 40; i++) { feed(p, 26, 1); feed(p, 7.4, 1); }
    expect(p.level).toBe(0);
    const q = createPace(0);
    feed(q, 16.7, 10);
    [200, 16, 16, 200, 16].forEach((ms) => q.frame(ms)); // two long ones are two, not twenty
    expect(q.level).toBe(0);
  });
  test('a slow second does not make it coarse for good: the best level is back after 2 seconds of motion', () => {
    const p = createPace(0);
    expect(feed(p, 50, 24)).toBe(LAST);
    expect(feed(p, 16.7, 60)).toBe(LAST);
    expect(feed(p, 16.7, 80)).toBe(0);
  });
  test('a level that is too slow each time gets fewer and fewer tries', () => {
    const p = createPace(0);
    const tries = [];
    let i = 0;
    for (; i < 12000; i++) {
      const before = p.level;
      p.frame(before === 0 ? 40 : 16.7);
      if (p.level < before) tries.push(i);
    }
    const gaps = tries.slice(1).map((x, k) => x - tries[k]);
    expect(gaps[0]).toBeGreaterThan(100);
    expect(gaps[1] / gaps[0]).toBeGreaterThan(1.7);
    expect(tries.length).toBeLessThan(12);
    expect(gaps.at(-1)).toBeLessThan(2000); // but it never stops trying
  });
  test('a new turn starts with frames that do not count', () => {
    const p = createPace(0);
    for (let i = 0; i < 9; i++) { feed(p, 40, 4); p.begin(); }
    expect(p.level).toBe(0);
  });
  test('only the last frames count, in any order', () => {
    const p = createPace(0);
    feed(p, 16, 2);
    [40, 16, 16, 16, 16, 16, 16, 16, 16, 16, 40, 40].forEach((ms) => p.frame(ms));
    expect(p.level).toBe(0); // two of the last ten
    const q = createPace(LAST);
    feed(q, 20, 2);
    [20, 20, 20, 20, 80, 20, 20, 80, 80].forEach((ms) => q.frame(ms));
    expect(q.weak()).toBe(false);
  });
  test('a pause is not a slow frame', () => {
    const p = createPace(1);
    feed(p, 16, 2);
    for (let i = 0; i < 9; i++) { feed(p, 40, 9); p.frame(900); }
    expect(p.level).toBe(1);
  });
  test('a screen that is held at 30 frames gets its beauty back', () => {
    const p = createPace(0);
    expect(feed(p, 33.3, 30)).toBe(LAST);
    expect(feed(p, 33.3, 12)).toBe(0);
    expect(feed(p, 33.3, 300)).toBe(0);
    expect(p.weak()).toBe(false);
    const q = createPace(0);
    feed(q, 33.3, 60);
    expect(feed(q, 43, 14)).toBe(1); // too slow, also for such a screen
    feed(p, 16.7, 40); // Low Power Mode is off
    expect(feed(p, 33.3, 12)).toBe(1); // so 30 frames are slow again
  });
  test('a phone that gets faster on the lowest level stays there', () => {
    const p = createPace(0);
    feed(p, 80, 30);
    expect(feed(p, 26, 50)).toBe(LAST);
    expect(p.weak()).toBe(false);
  });
  test('too slow for each level for more than two seconds: still pictures', () => {
    const p = createPace(0);
    feed(p, 100, 60);
    expect([p.level, p.weak()]).toEqual([LAST, false]);
    feed(p, 100, 10);
    expect([p.level, p.weak()]).toEqual([LAST, true]);
    const q = createPace(LAST);
    feed(q, 60, 90);
    expect(q.weak()).toBe(false);
  });
  test('a slow second is no reason to stop the turning', () => {
    const p = createPace(LAST);
    for (let i = 0; i < 9; i++) { feed(p, 90, 38); feed(p, 20, 1); }
    expect(p.weak()).toBe(false);
  });
  test('each level is cheaper than the one before', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      const [a, b] = [LEVELS[i - 1], LEVELS[i]];
      expect([b.px <= a.px, b.hair <= a.hair, b.bias >= a.bias, b.cast >= a.cast]).toEqual([true, true, true, true]);
      expect(b).not.toEqual(a);
    }
    expect(LEVELS.every((l) => l.few)).toBe(true); // while it moves, loose hairs show only at the edges
  });
});
