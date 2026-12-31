// An item that lies on the paper turns in their hand like a ball (src/knit/grip.js, orbit.js): the stitch under their finger stays
// under it, in each direction, also at the middle of a flat item.
import { describe, expect, test } from 'bun:test';
import { cameraView } from '../src/knit/engine/camera.js';
import { cross, dot, len, project, sub } from '../src/knit/engine/vec.js';
import { around, between, frameOf, lift, roll, spin, viewOf } from '../src/knit/grip.js';
import { createOrbit } from '../src/knit/orbit.js';

const VIEWS = [{ az: 0, el: 1.12, roll: 0 }, { az: 0.7, el: 0.4, roll: -1.1 }, { az: -2.9, el: 1.3, roll: 2.5 }, { az: 3, el: -0.1, roll: 0.2 }, { az: 0.2, el: 1.5707, roll: 0.4 }];
const near = (a, b, digits = 9) => a.flat().forEach((x, i) => expect(x).toBeCloseTo(b.flat()[i], digits));

describe('the frame of a view', () => {
  test('its three directions stand on each other, and the last one goes to their eye', () => {
    for (const view of VIEWS) {
      const [right, up, dir] = frameOf(view);
      [right, up, dir].forEach((x) => expect(len(x)).toBeCloseTo(1, 12));
      near(cross(right, up), dir);
    }
    near(frameOf({ az: 0, el: 0 }), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  });
  test('the camera has the same directions', () => {
    for (const view of VIEWS) {
      const cam = cameraView({ at: [1, 2, 3], dist: 40, fov: 0.42, ...view }, 300, 400);
      near([cam.right, cam.up, cam.dir], frameOf(view), 5);
    }
  });
  test('a view goes there and back', () => {
    for (const view of VIEWS) near(frameOf(viewOf(frameOf(view))), frameOf(view), 7);
    near([Object.values(viewOf(frameOf(VIEWS[1])))], [Object.values(VIEWS[1])]);
  });
  test('between gives the turn that spin needs, also for half a round and for none', () => {
    for (const a of VIEWS) for (const b of VIEWS) near(spin(frameOf(a), between(frameOf(a), frameOf(b))), frameOf(b), 6);
    near([between(frameOf(VIEWS[0]), spin(frameOf(VIEWS[0]), [0.3, -0.2, 0.5]))], [[0.3, -0.2, 0.5]]);
    near([between(frameOf(VIEWS[1]), frameOf(VIEWS[1]))], [[0, 0, 0]]);
    near([between(frameOf({ az: 0, el: 0 }), frameOf({ az: Math.PI, el: 0 })).map(Math.abs)], [[0, Math.PI, 0]]);
  });
  test('around: only the turn around the upright axis counts, so a tilt does not move the light', () => {
    for (const el of [-0.1, 0.4, 1.3]) for (const az of [-2, 0.4, 3]) expect(around(frameOf({ az: 0.2, el: 1 }), frameOf({ az: az + 0.2, el }))).toBeCloseTo(az, 9);
  });
});

describe('a ball in the hand', () => {
  const frame = frameOf(VIEWS[0]);
  test('no way, no turn. To the right, their eye goes to the left side of the item, around its middle', () => {
    expect(roll(frame, [1, 2], [1, 2], 9, 0.3)).toBe(frame);
    const next = roll(frame, [0, 0], [3, 0], 9, 0.3);
    expect(dot(next[2], frame[0])).toBeCloseTo(-1 / 3, 9); // 3 of 9 cm
    expect(dot(next[1], frame[1])).toBeCloseTo(1, 9); // what was up in the picture is up
    expect(dot(roll(frame, [0, 0], [0, 3], 9, -2)[2], frame[1])).toBeCloseTo(-1 / 3, 9);
  });
  test('next to the ball it goes on to turn, less and less, without a jump', () => {
    let last = 0;
    let step = Infinity;
    for (let x = 0.5; x < 40; x += 0.5) {
      const angle = Math.hypot(...between(frame, roll(frame, [0, 0], [x, 0], 9, -2)));
      expect(angle).toBeGreaterThan(last);
      expect(angle - last).toBeLessThan(0.1);
      if (x > 7) {
        expect(angle - last).toBeLessThan(step);
        step = angle - last;
      }
      last = angle;
    }
  });
  test('it does not go under its lowest height, and keeps its way around there', () => {
    const next = roll(frame, [0, 0], [40, 0], 9, 0.3);
    const free = roll(frame, [0, 0], [40, 0], 9, -2);
    expect(viewOf(next).el).toBeCloseTo(0.3, 9);
    expect(viewOf(next).az).toBeCloseTo(viewOf(free).az, 9);
    expect(lift(frame, 0.3)).toBe(frame);
  });
});

/* ---------- the item in the app ---------- */
const [W, H] = [342, 408];
const BEANIE = { at: [0, 1.6, -11.7], dist: 77.2, az: 0, el: 1.12, fov: 0.42 };
const flat = (more = {}) => {
  const o = createOrbit(more);
  o.start(BEANIE, 10.9, false, true);
  return o;
};
const spot = ({ cam }, p) => { const [x, y] = project(cameraView(cam, W, H).m, p); return [((x + 1) * W) / 2, ((1 - y) * H) / 2]; };
const MIDDLE = [0, 4.5, -10.7];
const PLACES = { middle: MIDDLE, brim: [1, 3.5, -2], top: [-1, 3, -21], side: [8, 2, -11] };
// It gives how far the stitch was from the finger, at the worst step.
function swipe(o, p, dx, dy, { n = 14, t = 0, ms = 16 } = {}) {
  const [x, y] = spot(o, p);
  o.grab(p, x, y, W, H, t);
  let worst = 0;
  for (let i = 1; i <= n; i++) {
    o.follow(x + (dx * i) / n, y + (dy * i) / n, W, H, t + (i * ms) / 1000);
    const [a, b] = spot(o, p);
    worst = Math.max(worst, Math.hypot(a - x - (dx * i) / n, b - y - (dy * i) / n));
  }
  return worst;
}
const run = (o, dt = 1 / 60) => { let t = 0; while (o.step(dt)) { t += dt; if (t > 9) throw new Error('it does not stop'); } return t; };
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 60, Math.sin((i * Math.PI) / 4) * 60]);

describe('one finger on an item that lies', () => {
  test.each(Object.entries(PLACES))('the stitch at the %s stays under the finger for 60 pixels in each direction', (_, p) => {
    for (const [dx, dy] of DIRECTIONS) expect(swipe(flat(), p, dx, dy)).toBeLessThan(1);
  });
  test('it turns by about as much as a ball of its size', () => {
    for (const [dx, dy] of DIRECTIONS) {
      const o = flat();
      const from = frameOf(o.cam);
      swipe(o, MIDDLE, dx, dy);
      const angle = Math.hypot(...between(from, frameOf(o.cam)));
      expect(angle).toBeGreaterThan(0.5);
      expect(angle).toBeLessThan(0.75);
    }
  });
  test('it does not spin on the paper: what was up in the picture stays up', () => {
    const o = flat();
    const up = frameOf(o.cam)[1];
    swipe(o, MIDDLE, 90, 0);
    expect(dot(frameOf(o.cam)[1], up)).toBeGreaterThan(0.99);
  });
  test('the same way back gives the same view', () => {
    const o = flat();
    const [x, y] = spot(o, MIDDLE);
    const from = frameOf(o.cam);
    o.grab(MIDDLE, x, y, W, H, 0);
    for (const [dx, dy] of [[80, 20], [150, -90], [-120, 130], [0, 0]]) o.follow(x + dx, y + dy, W, H, 1);
    near(frameOf(o.cam), from, 6);
    expect(Math.hypot(o.cam.shiftX, o.cam.shiftY)).toBeLessThan(1e-3);
  });
  test('over the top to the other side, without a jump', () => {
    const o = flat();
    const [x, y] = spot(o, MIDDLE);
    o.grab(MIDDLE, x, y, W, H, 0);
    let last = frameOf(o.cam);
    for (let i = 1; i <= 60; i++) {
      o.follow(x, y + i * 3, W, H, i / 60);
      const now = frameOf(o.cam);
      expect(Math.hypot(...between(last, now))).toBeLessThan(0.06);
      last = now;
    }
    expect(last[2][2]).toBeLessThan(-0.2); // the user sees it from behind now
  });
  test('it never goes under the paper', () => {
    for (const [dx, dy] of [[400, 0], [-400, 30], [0, -400], [300, -300]]) {
      const o = flat();
      swipe(o, MIDDLE, dx, dy, { n: 30 });
      expect(o.cam.el).toBeGreaterThanOrEqual(0.3 - 1e-9);
    }
  });
  test('it moves with the finger only a little, and goes back when the finger goes up', () => {
    const o = flat();
    swipe(o, MIDDLE, 300, 0, { n: 30 });
    const away = Math.abs((o.cam.shiftX * W) / 2);
    expect(away).toBeGreaterThan(0.22 * W);
    expect(away).toBeLessThan(0.34 * W);
    o.drop(true);
    const time = run(o);
    expect([o.cam.shiftX, o.cam.shiftY]).toEqual([0, 0]);
    expect(time).toBeGreaterThan(0.2);
    expect(time).toBeLessThan(0.8);
  });
  test('up and down it moves by as much at most, and each side alone goes back too', () => {
    const o = flat();
    swipe(o, MIDDLE, 0, -260, { n: 30 });
    const away = Math.abs((o.cam.shiftY * H) / 2);
    expect(away).toBeGreaterThan(0.22 * W);
    expect(away).toBeLessThan(0.34 * W);
    for (const side of ['shiftX', 'shiftY']) {
      const one = flat();
      one.cam[side] = 0.2;
      run(one);
      expect(one.cam[side]).toBe(0);
    }
  });
  test('a finger next to the middle of a stitch keeps its distance from it', () => {
    const o = flat();
    const [x, y] = spot(o, MIDDLE);
    o.grab(MIDDLE, x + 7, y - 5, W, H, 0);
    o.follow(x + 37, y + 15, W, H, 0.1);
    const [a, b] = spot(o, MIDDLE);
    expect(Math.hypot(a - x - 30, b - y - 20)).toBeLessThan(0.5);
  });
  test('on the way back it turns around its own middle, not around the middle of the picture', () => {
    const turnOf = (shiftX, shiftY) => {
      const o = flat();
      Object.assign(o.cam, { shiftX, shiftY });
      const [x, y] = spot(o, PLACES.brim);
      o.grab(PLACES.brim, x, y, W, H, 0);
      o.follow(x + 40, y - 30, W, H, 0.1);
      return frameOf(o.cam);
    };
    near(turnOf(0.3, 0.25), turnOf(0, 0), 6);
  });
  test('a new touch on the way back takes it where it is', () => {
    const o = flat();
    swipe(o, MIDDLE, 90, 40);
    o.drop(false);
    for (let i = 0; i < 4; i++) o.step(1 / 60);
    const before = spot(o, PLACES.brim);
    expect(Math.abs(o.cam.shiftX)).toBeGreaterThan(0.01);
    o.grab(PLACES.brim, ...before, W, H, 5);
    const held = frameOf(o.cam);
    o.follow(...before, W, H, 5.01);
    near(frameOf(o.cam), held, 6); // no turn without a move
    const after = spot(o, PLACES.brim);
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(0.5);
    expect(swipe(o, PLACES.brim, 30, 20, { t: 6 })).toBeLessThan(1);
  });
  test('next to the item it turns too, and does not leave its place', () => {
    const o = flat();
    o.grab(null, 20, 380, W, H, 0);
    o.follow(80, 380, W, H, 0.1);
    expect(Math.hypot(...between(frameOf(BEANIE), frameOf(o.cam)))).toBeGreaterThan(0.2);
    expect([o.cam.shiftX, o.cam.shiftY]).toEqual([0, 0]);
  });
  test('close to the stitches, the stitch stays under the finger too', () => {
    const o = flat();
    Object.assign(o.cam, { dist: 14, at: [2, 3, -9] });
    const p = [2.3, 4.6, -8.5];
    for (const [dx, dy] of [[80, 0], [0, 80], [-60, 50]]) expect(swipe(o, p, dx, dy)).toBeLessThan(1);
  });
});

describe('it goes on after the finger', () => {
  test.each([3000, 4500, 6000])('%p pixels in one second: 1 to 2.5 seconds, first in the way of the finger, then around', (speed) => {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [-0.7, 0.7]]) {
      const o = flat();
      swipe(o, MIDDLE, (dx * speed) / 20, (dy * speed) / 20, { n: 3 });
      const a = frameOf(o.cam);
      o.drop(false);
      o.step(1 / 60);
      const w = between(a, frameOf(o.cam));
      expect(Math.hypot(...w)).toBeGreaterThan(0.02);
      expect(Math.hypot(...w) * 60).toBeLessThan(14.01);
      const time = run(o);
      expect(time).toBeGreaterThan(dx ? 1 : 0.3); // straight up or down it lands on its lowest view
      expect(time).toBeLessThan(2.5);
      expect(o.cam.el).toBeGreaterThanOrEqual(0.3 - 1e-9);
    }
  });
  test('at its side it lands softly, and goes on around the upright axis in the same direction', () => {
    const o = flat();
    swipe(o, MIDDLE, -60, 0, { n: 2 });
    o.drop(false);
    let last = o.cam.el;
    let step = Infinity;
    let soft = 0; // frames
    for (let i = 0; o.cam.el > 0.32; i++) {
      expect(o.step(1 / 60)).toBe(true);
      if (o.cam.el < 0.6) soft++;
      if (o.cam.el < 0.6) expect(last - o.cam.el).toBeLessThan(step + 1e-9); // slower and slower
      step = last - o.cam.el;
      last = o.cam.el;
    }
    expect(soft).toBeGreaterThan(5);
    const [az, tilt] = [o.cam.az, o.cam.roll];
    for (let i = 0; i < 12; i++) o.step(1 / 60);
    expect(Math.sin(o.cam.az - az)).toBeGreaterThan(0.1);
    expect(Math.abs(o.cam.roll - tilt)).toBeLessThan(0.1);
  });
  test('the last moments give the speed, not only the last move', () => {
    const o = flat();
    const [x, y] = spot(o, MIDDLE);
    o.grab(MIDDLE, x, y, W, H, 0);
    for (let i = 1; i <= 5; i++) o.follow(x + i * 8, y, W, H, i / 60);
    o.follow(x + 41, y, W, H, 6 / 60); // a finger often stops a little when it goes up
    const a = frameOf(o.cam);
    o.drop(false);
    o.step(1 / 60);
    expect(Math.hypot(...between(a, frameOf(o.cam)))).toBeGreaterThan(0.045);
  });
  test('a slow phone goes as far as a fast one', () => {
    const ends = [15, 120].map((fps) => {
      const o = flat();
      swipe(o, MIDDLE, 20, 30, { n: 6 });
      o.drop(false);
      run(o, 1 / fps);
      return frameOf(o.cam);
    });
    expect(Math.hypot(...between(...ends))).toBeLessThan(0.06);
  });
  test('not when the user stopped before, and not with less motion: there it is in its place at once', () => {
    const slow = flat();
    swipe(slow, MIDDLE, 80, 0);
    const from = frameOf(slow.cam);
    slow.drop(true);
    run(slow);
    near(frameOf(slow.cam), from);
    const calm = flat({ reduced: () => true });
    swipe(calm, MIDDLE, 80, 0);
    calm.drop(false);
    expect([calm.step(1 / 60), calm.cam.shiftX]).toEqual([false, 0]);
  });
});

describe('the other ways', () => {
  test('back to the first view from each side: one turn around one axis, at most half a round', () => {
    for (const [dx, dy] of [[140, 20], [-90, 150], [30, -80]]) {
      const o = flat();
      swipe(o, MIDDLE, dx, dy);
      o.drop(true);
      run(o);
      expect(o.away()).toBe(true);
      const all = Math.hypot(...between(frameOf(o.cam), frameOf(BEANIE)));
      const from = frameOf(o.cam);
      o.reset();
      o.step(0.25);
      expect(Math.hypot(...between(from, frameOf(o.cam))) / all).toBeCloseTo(0.875, 3);
      run(o);
      expect([o.away(), o.cam.roll]).toEqual([false, 0]);
      expect([o.cam.el, o.cam.dist]).toEqual([expect.closeTo(1.12, 9), expect.closeTo(77.2, 9)]);
    }
  });
  test('the arrow keys turn it around and up, and keep the tilt of the picture', () => {
    const o = flat();
    swipe(o, MIDDLE, 60, 0);
    o.drop(true);
    run(o);
    const { az, el, roll: tilt } = o.cam;
    o.key('ArrowRight');
    run(o);
    expect([o.cam.az, o.cam.el, o.cam.roll]).toEqual([expect.closeTo(az + 0.26, 6), expect.closeTo(el, 6), expect.closeTo(tilt, 6)]);
    for (let i = 0; i < 9; i++) o.key('ArrowUp');
    run(o);
    expect(o.cam.el).toBeCloseTo(0.3, 6);
  });
  test('the light goes with it in small steps', () => {
    const o = flat();
    const [x, y] = spot(o, MIDDLE);
    o.grab(MIDDLE, x, y, W, H, 0);
    let last = 0;
    for (let i = 1; i <= 80; i++) {
      o.follow(x + i * 2, y + Math.sin(i / 9) * 60, W, H, i / 60);
      const d = o.turned() - last;
      expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))).toBeLessThan(0.12);
      last = o.turned();
    }
  });
  test('another gauge keeps what the user sees. A new item starts straight', () => {
    const o = flat();
    swipe(o, MIDDLE, 60, 30);
    o.drop(true);
    run(o);
    const { roll: tilt } = o.cam;
    o.start({ ...BEANIE, dist: 80 }, 11, true, true);
    expect(o.cam.roll).toBe(tilt);
    o.start(BEANIE, 11, false, true);
    expect([o.cam.roll, o.away()]).toEqual([0, false]);
  });
  test('two fingers zoom around the point between them, also in a view that is tilted', () => {
    const o = flat();
    swipe(o, MIDDLE, 60, 30);
    o.drop(true);
    run(o);
    const p = o.cam.at.map((x, i) => x + frameOf(o.cam)[0][i] * 3 + frameOf(o.cam)[1][i] * 2);
    const [x, y] = spot(o, p);
    o.pinch(1.5, x - W / 2, H / 2 - y, 0, 0, W, H);
    const [a, b] = spot(o, p);
    expect(Math.hypot(a - x, b - y)).toBeLessThan(0.5);
  });
  test('the stitch of the finger stays the same after a pinch', () => {
    const o = flat();
    o.pinch(1.8, 10, 10, 0, 0, W, H);
    expect(sub(o.cam.at, BEANIE.at).some((x) => Math.abs(x) > 0.1)).toBe(true);
    o.drop(true);
    run(o);
    expect(swipe(o, MIDDLE, 50, 20)).toBeLessThan(1);
  });
});
