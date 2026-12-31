import { expect, test, describe } from 'bun:test';
import { hashSeed, prng, boxPoints, ellipsePoints, stroke, sketchPaths } from '../src/sketch.js';
import { runSliced } from '../src/slice.js';

const nums = (path) => path.match(/-?\d+(\.\d+)?/g).map(Number);
const xs = (path) => nums(path).filter((_, i) => i % 2 === 0);
const ys = (path) => nums(path).filter((_, i) => i % 2 === 1);

describe('sketch', () => {
  test('hashSeed is stable, in range, and differs by text', () => {
    expect(hashSeed('jar')).toBe(hashSeed('jar'));
    expect(hashSeed('jar')).not.toBe(hashSeed('jas'));
    expect(hashSeed('')).toBe((2166136261 % 2147483646) + 1);
    for (const s of ['a', 'bb', 'reach', 'x'.repeat(100)]) {
      const h = hashSeed(s);
      expect(h).toBeGreaterThanOrEqual(1);
      expect(h).toBeLessThanOrEqual(2147483646);
    }
  });
  test('prng is seeded and in [0, 1)', () => {
    const a = prng(7);
    const b = prng(7);
    const c = prng(8);
    const sa = Array.from({ length: 50 }, a);
    expect(Array.from({ length: 50 }, b)).toEqual(sa);
    expect(Array.from({ length: 50 }, c)).not.toEqual(sa);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(sa).size).toBe(50);
    const mean = Array.from({ length: 2000 }, prng(3)).reduce((x, y) => x + y, 0) / 2000;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.03);
    expect(prng(1)()).toBeCloseTo(0.6270739405881613, 12);
  });
  test('box points trace the inset rectangle with outward normals', () => {
    const p = boxPoints(100, 40, 0);
    expect(p[0]).toEqual({ x: 1, y: 1, nx: 0, ny: -1 });
    expect(Math.min(...p.map((q) => q.x))).toBe(1);
    expect(Math.max(...p.map((q) => q.x))).toBe(99);
    expect(Math.max(...p.map((q) => q.y))).toBe(39);
    for (const q of p) {
      const onEdge = q.x === 1 || q.x === 99 || q.y === 1 || q.y === 39;
      expect(onEdge).toBe(true);
      // The normal points away from the middle.
      expect((q.x - 50) * q.nx + (q.y - 20) * q.ny).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(q.nx, q.ny)).toBeCloseTo(1, 9);
    }
    // Points are about 8 px apart.
    expect(p.length).toBe(Math.round(98 / 8) * 2 + Math.round(38 / 8) * 2 + 4);
  });
  test('box radius is clamped and corners are round', () => {
    const p = boxPoints(40, 20, 50);
    expect(p.every((q) => q.x >= 1 - 1e-9 && q.x <= 39 + 1e-9 && q.y >= 1 - 1e-9 && q.y <= 19 + 1e-9)).toBe(true);
    const r = boxPoints(100, 100, 20);
    const corner = r.filter((q) => Math.abs(q.nx) > 1e-9 && Math.abs(q.ny) > 1e-9);
    expect(corner.length).toBeGreaterThan(0);
    for (const q of corner) expect(Math.hypot(q.x - (q.nx > 0 ? 79 : 21), q.y - (q.ny > 0 ? 79 : 21))).toBeCloseTo(20, 6);
    expect(boxPoints(100, 100, -5).every((q) => [1, 99].includes(Math.round(q.x * 1e6) / 1e6) || [1, 99].includes(Math.round(q.y * 1e6) / 1e6))).toBe(true);
    expect(boxPoints(100, 100, -5).length).toBe(boxPoints(100, 100, 0).length);
  });
  test('ellipse points lie on the inset ellipse, start at the top', () => {
    const e = ellipsePoints(60, 40);
    expect(e[0].x).toBeCloseTo(30, 9);
    expect(e[0].y).toBeCloseTo(1.5, 9);
    for (const q of e) expect(((q.x - 30) / 28.5) ** 2 + ((q.y - 20) / 18.5) ** 2).toBeCloseTo(1, 9);
    expect(e.length).toBe(Math.max(12, Math.round((Math.PI * 47) / 8)));
    expect(ellipsePoints(4, 4).length).toBe(12);
  });
  test('stroke stays near the shape and closes past its start', () => {
    const pts = boxPoints(200, 80, 10);
    const s = stroke(pts, prng(5), 2);
    expect(s.startsWith('M')).toBe(true);
    expect(s).toMatch(/L-?\d/);
    expect((s.match(/Q/g) || []).length).toBeGreaterThanOrEqual(pts.length);
    expect(Math.min(...xs(s))).toBeGreaterThan(1 - 2 * 2.3);
    expect(Math.max(...xs(s))).toBeLessThan(199 + 2 * 2.3);
    expect(Math.max(...ys(s))).toBeLessThan(79 + 2 * 2.3);
    const flat = stroke(pts, prng(5), 0);
    expect(Math.min(...xs(flat))).toBeGreaterThanOrEqual(1);
    expect(Math.max(...ys(flat))).toBeLessThanOrEqual(79);
    expect(flat).not.toBe(s);
  });
  test('sketchPaths: two seeded strokes, by shape, none when too small', () => {
    const a = sketchPaths({ w: 120, h: 44, seed: 'btn' });
    expect(a.length).toBe(2);
    expect(a[0]).not.toBe(a[1]);
    expect(sketchPaths({ w: 120, h: 44, seed: 'btn' })).toEqual(a);
    expect(sketchPaths({ w: 120, h: 44, seed: 'bto' })).not.toEqual(a);
    expect(sketchPaths({ w: 120, h: 44, seed: 'btn', roughness: 0 })).not.toEqual(a);
    expect(sketchPaths({ w: 3, h: 44 })).toEqual([]);
    expect(sketchPaths({ w: 44, h: 3 })).toEqual([]);
    expect(sketchPaths({ w: NaN, h: 44 })).toEqual([]);
    expect(sketchPaths({ w: 4, h: 4 }).length).toBe(2);
    const circle = sketchPaths({ shape: 'circle', w: 44, h: 44, seed: 's', roughness: 0 });
    expect(Math.min(...ys(circle[0]))).toBeGreaterThanOrEqual(1.4);
    const pill = sketchPaths({ shape: 'pill', w: 100, h: 40, seed: 's', roughness: 0 });
    const box = sketchPaths({ shape: 'box', w: 100, h: 40, seed: 's', roughness: 0 });
    expect(pill[0]).not.toBe(box[0]);
    expect(sketchPaths({ w: 100, h: 40, seed: 's', roughness: 0, r: 14 })).toEqual(sketchPaths({ w: 100, h: 40, seed: 's', roughness: 0 }));
  });
  test('the two strokes: full wobble, then 0.6 of it, from one seeded stream; a pill is a box with r = h / 2', () => {
    const pts = boxPoints(120, 44, 14);
    const rnd = prng(hashSeed('btn'));
    const one = stroke(pts, rnd, 1 * 1.1);
    const two = stroke(pts, rnd, 1 * 1.1 * 0.6);
    expect(sketchPaths({ w: 120, h: 44, seed: 'btn' })).toEqual([one, two]);
    expect(sketchPaths({ shape: 'pill', w: 100, h: 40, seed: 'p' })).toEqual(sketchPaths({ shape: 'box', w: 100, h: 40, r: 20, seed: 'p' }));
    expect(sketchPaths({ shape: 'box', w: 100, h: 40, seed: 'p' })).not.toEqual(sketchPaths({ shape: 'pill', w: 100, h: 40, seed: 'p' }));
  });
  test('default wobble is 1 px times roughness', () => {
    const [a] = sketchPaths({ w: 400, h: 400, r: 0, seed: 'k', roughness: 1 });
    const spread = Math.max(...xs(a));
    expect(spread).toBeGreaterThan(399);
    expect(spread).toBeLessThan(399 + 1 + 1 * 0.3 * 2 + 0.2);
  });
});

// Golden outlines: a seeded outline must look the same in every release (no jump on update).
test('golden outlines', () => {
  const { createHash } = require('node:crypto');
  const h = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
  expect(h(sketchPaths({ w: 120, h: 44, seed: 'btn' }))).toBe('9518a6286aa82a3e');
  expect(h(sketchPaths({ shape: 'circle', w: 44, h: 44, seed: 'x1' }))).toBe('2229abcc9f713879');
  expect(h(sketchPaths({ shape: 'pill', w: 90, h: 40, seed: 'chip' }))).toBe('feacd391fa1f16a9');
  expect(sketchPaths({ w: 40, h: 20, r: 6, seed: 'g' })[0].startsWith('M24.3 18.1Q15.7 18 11.3 18.1Q7 18.1 4.3 15.6Q1.7 13 1.6 10Q1.5 7 4.2 4.2Q7 1.4')).toBe(true);
});

describe('runSliced', () => {
  function clock() {
    let t = 0;
    const q = [];
    return { now: () => t, later: (f) => q.push(f), adv: (d) => (t += d), run: () => q.shift()(), size: () => q.length };
  }
  test('runs within the budget per slice and hands the result to onDone', () => {
    const c = clock();
    function* gen() {
      for (let i = 0; i < 10; i++) {
        c.adv(2);
        yield i;
      }
      return 'done';
    }
    let out;
    runSliced(gen(), (v) => (out = v), 6, c.now, c.later);
    expect(c.size()).toBe(1);
    let slices = 0;
    while (c.size()) {
      c.run();
      slices += 1;
    }
    expect(out).toBe('done');
    expect(slices).toBe(4);
  });
  test('a fast generator finishes in one slice; cancel stops the rest', () => {
    const c = clock();
    function* quick() {
      yield 1;
      return 7;
    }
    let out;
    runSliced(quick(), (v) => (out = v), 6, c.now, c.later);
    c.run();
    expect(out).toBe(7);
    expect(c.size()).toBe(0);
    function* slow() {
      for (;;) {
        c.adv(10);
        yield 0;
      }
    }
    let called = false;
    const cancel = runSliced(slow(), () => (called = true), 6, c.now, c.later);
    c.run();
    expect(c.size()).toBe(1);
    cancel();
    c.run();
    expect(c.size()).toBe(0);
    expect(called).toBe(false);
  });
  test('default timer and clock work', async () => {
    function* g() {
      yield 1;
      return 'ok';
    }
    const v = await new Promise((res) => runSliced(g(), res));
    expect(v).toBe('ok');
  });
});
