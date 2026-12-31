// The engine under the yarn preview: cells from a surface, the points of a stitch, its meshes, and which cells are drawn.
// The graphics card is a list of calls here; the browser tests look at the picture.
import { describe, expect, test } from 'bun:test';
import { MODULES } from '../src/knit/data/index.js';
import { shapeOf } from '../src/knit/build.js';
import { cameraView } from '../src/knit/engine/camera.js';
import { buildPiece, evenly, packCells, revolve } from '../src/knit/engine/cloth.js';
import { createFabric } from '../src/knit/engine/fabric.js';
import { isSoft } from '../src/knit/engine/gl.js';
import { FAR, HALF, LODS, fuzzMesh, hairMesh, tubeMesh } from '../src/knit/engine/mesh.js';
import { drawn, drawnLength, pointTable, unpack } from '../src/knit/engine/shape.js';
import { net } from '../src/knit/engine/surface.js';

const TAU = Math.PI * 2;
const close = (a, b, digits = 5) => { expect(a).toHaveLength(b.length); b.forEach((x, i) => expect(a[i]).toBeCloseTo(x, digits)); };
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const apart = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));

const board = (u, v) => [u * 10, v * 2, 0];
const ONE = { cols: 1, rows: 1, shift: [0] };
const work = (piece, { shape = ONE, runs = [], dims = { w: 1, h: 1, r: 0.2 }, ...more } = {}, opts) => ({ runs, cells: buildPiece({ hand: 0, surface: board, ...piece }, { shape, long: 3, dims, ...more }, runs, [], opts) });

describe('the order of the work', () => {
  test('back and forth: from right to left, then from left to right, and the yarn goes on', () => {
    const { cells, runs } = work({ rows: 2, count: () => 3, back: true });
    expect(cells.map((c) => [Math.round(c.p[0][0] * 0.3), c.flip, c.s])).toEqual([[2, true, 0], [1, true, 3], [0, true, 6], [0, false, 9], [1, false, 12], [2, false, 15]]);
    expect(runs).toEqual([18]);
  });
  test('in the round each row goes the same way', () => {
    const { cells } = work({ rows: 2, count: () => 3 });
    expect(cells.map((c) => c.flip)).toEqual(Array(6).fill(true));
    expect(cells.map((c) => Math.round(c.p[0][0] * 0.3))).toEqual([2, 1, 0, 2, 1, 0]);
  });
  test('each cell has its place in the patch of the stitch, and a part of a bigger piece keeps the number of its row', () => {
    const shape = { cols: 2, rows: 3, shift: [0, 0, 0] };
    const at = (from) => work({ rows: 2, count: () => 4, back: true, from }, { shape }).cells.map((c) => c.shape);
    expect(at(0)).toEqual([1, 0, 1, 0, 2, 3, 2, 3]);
    expect(at(2)).toEqual([5, 4, 5, 4, 0, 1, 0, 1]);
    expect(work({ rows: 1, count: () => 2, back: true, from: 1 }, { shape }).cells.map((c) => c.flip)).toEqual([false, false]);
    const asked = [];
    work({ rows: 1, count: () => 2, from: 5 }, { shape, pick: (...a) => (asked.push(a), [2, 1]) }).cells.forEach((c) => expect(c.shape).toBe(5));
    expect(asked).toEqual([[5, 1, 2, 1], [5, 0, 2, 1]]);
  });
  test('each color has its own yarn. Strands that float behind the row take yarn too', () => {
    const slot = (row, c) => c % 2;
    const { runs, cells } = work({ rows: 1, count: () => 4, slot });
    expect(runs).toEqual([6, 6]);
    expect(cells.map((c) => [c.slot, c.s])).toEqual([[1, 0], [0, 0], [1, 3], [0, 3]]);
    const both = work({ rows: 1, count: () => 4, slot, strands: 2 }, { dims: { w: 0.5, h: 1, r: 0.2 } }).runs;
    close(both, [6 + 2 * 0.54, 6 + 2 * 0.54], 9);
    const few = work({ rows: 1, count: () => 4, slot: (row, c) => (c === 1 ? 1 : 0), strands: 2 }, { dims: { w: 0.5, h: 1, r: 0.2 } }).runs;
    close(few, [9 + 0.54, 3 + 3 * 0.54], 9);
  });
  test('the slot gets the row, the column, the size and the place on the round', () => {
    const seen = [];
    work({ rows: 2, count: () => 4, slot: (...a) => (seen.push(a), 0) }, { shape: { cols: 1, rows: 2, shift: [0, 0.5] } });
    expect(seen[0]).toEqual([0, 3, 4, 2, 3.5 / 4]);
    expect(seen[4]).toEqual([1, 3, 4, 2, 0]);
    expect(seen[7]).toEqual([1, 0, 4, 2, 0.25]);
  });
  test('a coarse cell takes the yarn of all the stitches that it stands for', () => {
    expect(work({ rows: 2, count: () => 3 }, {}, { coarse: 2 }).runs).toEqual([36]);
    expect(work({ rows: 1, count: () => 3 }, { runs: [100] }, { coarse: 3 }).runs).toEqual([127]);
  });
});

describe('shaping', () => {
  const tops = (from, to, more = {}) => work({ rows: 2, count: (r) => [from, to][r], ...more }).cells.slice(0, from).reverse().map((c) => c.p[3][0]);
  // Seven tenths of the way that the stitches go away, three tenths of the room that the ones next to them give.
  const soft = (hard, n) => hard.map((x, i) => x * 0.7 + ((i + 1) / n) * 10 * 0.3);
  test('stitches go away at the end of a wedge, or at both ends', () => {
    close(tops(6, 4), soft([2.5, 5, 7.5, 10, 10, 10], 6));
    close(tops(6, 4, { ends: true }), soft([0, 2.5, 5, 7.5, 10, 10], 6));
    close(tops(6, 4, { wedges: 2 }), soft([2.5, 5, 5, 7.5, 10, 10], 6));
  });
  test('with the same number each stitch stands on the one below, and new ones open at the end', () => {
    close(tops(4, 4), [2.5, 5, 7.5, 10]);
    const wide = tops(3, 5);
    expect(wide[0]).toBeCloseTo(0.7 * 2 + 1, 5);
    expect(wide[2]).toBe(10);
  });
  test('a row with a shift stands between the stitches below. The sides of a flat piece stay straight', () => {
    const shape = { cols: 1, rows: 1, shift: [0.5] };
    const lows = (back) => work({ rows: 1, count: () => 5, back }, { shape }).cells.map((c) => c.p[0][0]).sort((a, b) => a - b);
    close(lows(false), [1, 3, 5, 7, 9]);
    close(lows(true), [0, 2.5, 5, 7, 8.5]);
  });
});

describe('hands are not machines', () => {
  const cloth = (more = {}, opts) => work({ rows: 6, count: () => 8, hand: 1, surface: (u, v) => [u * 8, v * 6, 0], back: true, ...more }, {}, opts).cells;
  const at = (cells, r, c) => cells.find((x) => Math.round(x.p[0][1]) === r && Math.round(x.p[0][0]) === c);
  test('each point moves a little, and two cells still share their corners', () => {
    const cells = cloth();
    let most = 0;
    for (const c of cells) for (const p of c.p) most = Math.max(most, Math.abs(p[2]));
    expect(most).toBeGreaterThan(0.03);
    expect(most).toBeLessThan(0.24);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
      close(at(cells, r, c).p[2], at(cells, r + 1, c).p[0], 9);
      close(at(cells, r, c).p[1], at(cells, r, c + 1).p[0], 9);
    }
  });
  test('the same seed gives the same piece, another seed another one. hand says how much', () => {
    expect(cloth({}, { seed: 2 })).toEqual(cloth({}, { seed: 2 }));
    expect(cloth({}, { seed: 2 })[3].p).not.toEqual(cloth({}, { seed: 3 })[3].p);
    const most = (hand) => Math.max(...cloth({ hand }).flatMap((c) => c.p.map((p) => Math.abs(p[2]))));
    expect(most(0.5)).toBeLessThan(most(1) * 0.7);
    expect(most(0)).toBe(0);
  });
  test('no row is straight, but the first and the last one stay in place', () => {
    // The points of very narrow cells do not move, so only the rows are uneven.
    const { cells } = work({ rows: 6, count: () => 8, hand: 1, surface: (u, v) => [u * 8, v * 6, 0] }, { dims: { w: 0.01, h: 1, r: 0.2 } });
    const ys = (r) => cells.slice(r * 8, r * 8 + 8).map((c) => c.p[0][1]);
    ys(0).forEach((y) => expect(y).toBeCloseTo(0, 2));
    cells.slice(40).forEach((c) => expect(c.p[2][1]).toBeCloseTo(6, 2));
    for (const r of [1, 2, 3, 4, 5]) {
      expect(Math.max(...ys(r)) - Math.min(...ys(r))).toBeGreaterThan(0.02);
      ys(r).forEach((y) => expect(Math.abs(y - r)).toBeLessThan(0.21));
    }
  });
});

describe('a surface', () => {
  const ball = (u, v) => [5 * Math.sin(v * Math.PI) * Math.sin(u * TAU), -5 * Math.cos(v * Math.PI), 5 * Math.sin(v * Math.PI) * Math.cos(u * TAU)];
  test('a large piece reads it from a net, and is still on it. Its normals look out, also at the poles', () => {
    for (const n of [10, 60]) {
      const { cells } = work({ rows: n / 2, count: () => n, surface: ball }, { dims: { w: 0.5, h: 0.5, r: 0.1 } });
      expect(cells).toHaveLength((n * n) / 2);
      for (const c of cells) c.p.forEach((p, k) => {
        expect(Math.abs(Math.hypot(...p) - 5)).toBeLessThan(0.004);
        expect(Math.abs(Math.hypot(...c.n[k]) - 1)).toBeLessThan(1e-6);
        expect(dot(c.n[k], p) / 5).toBeGreaterThan(0.96);
      });
    }
  });
  test('the net goes through its points, around the end and straight on over a side', () => {
    const f = net(ball, 24, 12, true);
    close(f(5 / 24, 7 / 12), ball(5 / 24, 7 / 12), 9);
    expect(apart(f(0.31, 0.44), ball(0.31, 0.44))).toBeLessThan(0.01);
    close(f(1.25, 0.5), f(0.25, 0.5), 9);
    close(f(-0.02, 0.5), f(0.98, 0.5), 9);
    const roof = (u, v) => [u * 10 + v, v * 2, u * 3 - v * 5];
    const g = net(roof, 6, 4, false);
    for (const [u, v] of [[0.33, 0.7], [1.03, 0.5], [-0.05, 0.2], [0.5, 0.05], [0.5, 0.96]]) close(g(u, v), roof(u, v), 9);
  });
  test('a line through points at equal steps of its length', () => {
    const pts = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [4, 3, 9]];
    const { length, at } = evenly(pts);
    expect(length).toBeGreaterThan(16);
    expect(length).toBeLessThan(18);
    close(at(0), pts[0]);
    close(at(1), pts[3]);
    close(at(-1), pts[0]);
    close(at(2), pts[3]);
    for (const p of pts) expect(Math.min(...Array.from({ length: 401 }, (_, i) => apart(at(i / 400), p)))).toBeLessThan(0.05);
    const steps = Array.from({ length: 40 }, (_, i) => apart(at(i / 40), at((i + 1) / 40)));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.12);
    // A curve stays a curve between its points.
    const bend = evenly([0, 1, 2, 3, 4].map((x) => [x, x * x, 0]));
    for (let v = 0.1; v < 0.5; v += 0.05) { const [x, y] = bend.at(v); expect(Math.abs(y - x * x)).toBeLessThan(0.002); }
    const line = evenly([[0, 0, 0], [0, 6, 0]]);
    expect(line.length).toBeCloseTo(6, 9);
    close(line.at(0.25), [0, 1.5, 0], 9);
  });
  test('a round piece starts at the back and has the radius of its profile', () => {
    const p = revolve([[3, 0], [3, 8]], 0.5);
    expect(p.length).toBeCloseTo(8, 9);
    expect(p.radius(0.7)).toBeCloseTo(3, 9);
    close(p.surface(0, 0.5), [0, 4, -1.5], 9);
    close(p.surface(0.5, 0.25), [0, 2, 1.5], 9);
    close(p.surface(0.75, 1), [3, 8, 0], 9);
    close(revolve([[2, 0], [2, 1]]).surface(0.5, 0), [0, 0, 2], 9);
  });
});

const cell = (x, y, z, more = {}) => ({ p: [[x, y, z], [x + 1, y, z], [x, y + 1, z], [x + 1, y + 1, z]], n: Array(4).fill([0, 0, 1]), s: 5, len: 3, slot: 2, shape: 3, flip: true, seed: 0.25, ...more });

describe('cells as numbers for the shader', () => {
  const firm = (more) => Math.floor(packCells([cell(0, 0, 0, more)]).data[15]);
  test('six texels for one cell: its corners, its yarn, its place in the patch, its normals', () => {
    const { data, w, h, n, center, normal, lo, hi } = packCells([cell(1, 2, 3), cell(5, 6, 7, { flip: false, slot: 0, shape: 9, seed: 0.5 })]);
    expect([w, h, n, data.length]).toEqual([960, 1, 2, 960 * 4]);
    expect(Array.from(data.slice(0, 16))).toEqual([1, 2, 3, 5, 2, 2, 3, 3, 1, 3, 3, 2 + 8 + 48, 2, 3, 3, 31.25]);
    expect([data[24 + 11], data[24 + 15]]).toEqual([9 * 16, 31.5]);
    close(Array.from(center), [1.5, 2.5, 3, 5.5, 6.5, 7]);
    close(Array.from(normal), [0, 0, 1, 0, 0, 1]);
    expect([lo, hi]).toEqual([[1.5, 2.5, 3], [5.5, 6.5, 7]]);
    expect(packCells(Array.from({ length: 161 }, () => cell(0, 0, 0))).h).toBe(2);
    expect(packCells([]).h).toBe(1);
  });
  test('a normal in two numbers comes back in each direction', () => {
    const back = (x, y) => {
      const z = 1 - Math.abs(x) - Math.abs(y);
      const v = z >= 0 ? [x, y, z] : [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1), z];
      return v.map((k) => k / Math.hypot(...v));
    };
    for (const v of [[0.6, 0.64, 0.48], [-0.6, 0.64, -0.48], [0.6, -0.64, -0.48], [-0.6, -0.64, 0.48], [0, 0, -1], [1, 0, 0]]) {
      const { data } = packCells([cell(0, 0, 0, { n: Array(4).fill(v) })]);
      for (const k of [16, 18, 20, 22]) close(back(data[k], data[k + 1]), v);
    }
  });
  test('stitches lie flat where the fabric turns hard, at each of its four sides', () => {
    const [a, b] = [[0, 0, 1], [0, 1, 0]];
    expect(firm()).toBe(31);
    for (const n of [[a, b, a, b], [a, a, b, b], [b, a, a, a], [a, b, a, a], [a, a, b, a], [a, a, a, b]]) expect(firm({ n })).toBe(Math.round(31 / 3.6));
    const soft = [0, Math.sin(0.5), Math.cos(0.5)];
    expect(firm({ n: [a, a, soft, soft] })).toBe(Math.round(31 / (1 + 2.6 * (1 - Math.cos(0.5)))));
  });
  test('two stitches that share one place have little room', () => {
    const low = (k) => firm({ p: [[0, 0, 0], [k, 0, 0], [0, 1, 0], [1, 1, 0]] });
    expect([low(1), low(0.5), low(0.25), low(0)]).toEqual([31, 31, Math.round(31 * 0.625), Math.round(31 * 0.25)]);
    expect(firm({ p: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0]] })).toBe(Math.round(31 * 0.25));
    expect(firm({ p: [[0, 0, 0], [0.2, 0, 0], [0, 0.2, 0], [0.2, 0.2, 0]] })).toBe(31); // a small one has as much as a large one
  });
});

const line = (more = {}, at = () => ({ at: (t) => [t, 0.5, 0] })) => drawn({ cols: 1, rows: 1, points: 4, w: 4, h: 3, at, ...more });
// The texels of point i of cell k: place and thickness, frame, neighbors.
const texels = (t, k, i) => [0, 1, 2].map((x) => Array.from(t.data.subarray(((k * t.w) + (i + 1) * 3 + x) * 4, ((k * t.w) + (i + 1) * 3 + x) * 4 + 4)));

describe('the points of a stitch', () => {
  test('a stored shape: steps from point to point, in parts of a yarn radius', () => {
    const raw = new Int16Array([100, 200, -50, 100, 0, 50, 0, 0, 0, 40, 0, 0]);
    const s = unpack({ cols: 2, rows: 1, points: 1, step: 100, w: 1, h: 1, shift: [0], data: btoa(String.fromCharCode(...new Uint8Array(raw.buffer))) });
    expect(s.cells).toEqual([[[1, 2, -0.5], [2, 2, 0]], [[0, 0, 0], [0.4, 0, 0]]]);
    expect(drawnLength(s)).toBeCloseTo((Math.sqrt(1.25) + 0.4) / 2, 9);
  });
  test('a straight yarn: places in cells, one more point at each end, a frame that looks at them', () => {
    const t = pointTable(line({ bare: true }));
    expect([t.w, t.h, t.points, t.free, t.round]).toEqual([21, 1, 4, false, false]);
    expect(pointTable(line({ cols: 3, rows: 2 })).h).toBe(6);
    [-0.25, 0, 0.25, 0.5, 0.75, 1, 1.25].forEach((x, i) => {
      close(texels(t, 0, i - 1)[0], [x, 0.5, 0, 1]);
      close(texels(t, 0, i - 1)[1], [0, 0, 1, 0]);
    });
    expect(drawnLength(line())).toBeCloseTo(4, 9);
  });
  test('the yarn next to it: the way to the nearer one counts more, and one that is far does not count', () => {
    const near = (y, z = 0) => pointTable(line({ rows: 2 }, (r) => ({ at: (t) => [t, r ? y : 0.5, r ? z : 0] })), 1);
    const [low, high] = [texels(near(0.1), 0, 2)[2], texels(near(0.1), 1, 2)[2]];
    expect(low[1]).toBeGreaterThan(0.1); // the row above is nearer than the one below
    expect(high[1]).toBeCloseTo(-low[1], 5);
    expect(low[0]).toBeCloseTo(0, 5);
    expect(low[3]).toBeGreaterThan(low[1]);
    expect(texels(near(0.1, -2), 0, 2)[2][2]).toBeLessThan(-0.05);
    close(texels(pointTable(line({ h: 5.5 })), 0, 2)[2], [0, 0, 0, 0]);
    const two = pointTable(line({ rows: 2 }, (r) => ({ at: (t) => [t, r ? 0.1 : 0.5, 0] })), 2);
    expect(texels(two, 0, 2)[2][3]).toBeCloseTo(low[3] * 2, 5);
  });
  test('what no yarn covers: a bare line, a ball, and a cut end that is dark only at its root', () => {
    const last = (more) => { const t = pointTable(line(more)); return [0, 4].map((i) => texels(t, 0, i)[2]); };
    for (const x of last({ bare: true })) close(x, [0, 0, -0.6, 0.4]);
    for (const x of last({ free: true, round: true })) close(x, [0, 0, 0, 0]);
    close(last({ free: true })[0], [0, 0, -0.9, 0.5]);
    close(last({ free: true })[1], [0, 0, 0, 0]);
  });
  test('a cut end goes straight on over its ends and keeps its thickness', () => {
    const t = pointTable(line({ free: true }, () => ({ at: (k) => [k * k, 0.5, 0], thick: (k) => 1 - k / 2 })));
    close(texels(t, 0, -1)[0], [-1 / 16, 0.5, 0, 1]);
    close(texels(t, 0, 5)[0], [1 + 7 / 16, 0.5, 0, 0.5]);
    close(texels(t, 0, 2)[0], [0.25, 0.5, 0, 0.75]);
  });
  test.each(MODULES.stitches.map((s) => [s.id, s]))('%s: the frame stands on the yarn and turns no more than the yarn does', (id, s) => {
    const shape = shapeOf(s);
    const t = pointTable(shape, s.shade);
    expect(t.data.every(Number.isFinite)).toBe(true);
    let worst = 0;
    let more = 0;
    const angle = (x, y) => Math.acos(Math.min(1, dot(x, y)));
    const way = (x, y) => x.map((v, e) => (y[e] - v) / apart(x, y));
    for (let k = 0; k < t.h; k++) for (let i = 0; i < t.points; i++) {
      const at = (x) => texels(t, k, x)[0].slice(0, 3).map((v, e) => v * [shape.w, shape.h, 1][e]);
      const T = t.free ? way(at(i), at(i + 1)) : way(at(i - 1), at(i + 1));
      const [R, next] = [i, i + 1].map((x) => texels(t, k, x)[1].slice(0, 3));
      expect(Math.hypot(...R)).toBeCloseTo(1, 4);
      worst = Math.max(worst, Math.abs(dot(R, T)));
      if (i < t.points - 1) more = Math.max(more, angle(R, next) - angle(T, t.free ? way(at(i + 1), at(i + 2)) : way(at(i), at(i + 2))));
    }
    expect(worst).toBeLessThan(0.01);
    expect(more).toBeLessThan(0.05);
  });
});

const corners = (m) => Array.from({ length: m.verts.length / 4 }, (_, i) => Array.from(m.verts.subarray(i * 4, i * 4 + 4)));
// Each edge between two triangles is used two times; only the edges of the open sides are used once.
const openEdges = (index) => {
  const seen = new Map();
  for (let i = 0; i < index.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const key = [index[i + a], index[i + b]].sort((x, y) => x - y).join();
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  expect(Math.max(...seen.values())).toBeLessThanOrEqual(2);
  return [...seen.values()].filter((n) => n === 1).length;
};

describe('meshes', () => {
  test.each(LODS.map((l, i) => [i, l]))('level %d: rings with even steps, a little longer than the stitch', (_, lod) => {
    const m = tubeMesh(40, lod);
    const n = Math.round(40 / lod.step);
    expect(m.corners).toBe((n + 1) * (lod.around + 1));
    expect(m.corners).toBe(m.verts.length / 4);
    expect(m.index).toHaveLength(n * lod.around * 6);
    expect(Math.max(...m.index)).toBe(m.corners - 1);
    expect(openEdges(m.index)).toBe(2 * lod.around + 2 * n);
    const all = corners(m);
    expect(all[0][0]).toBeCloseTo(-0.012, 5);
    expect(all.at(-1)[0]).toBeCloseTo(1.012, 5);
    // A half tube goes a little more than half around: 0.12 more on each side. The shader knows it by its last number.
    expect(all[lod.around][1] - all[0][1]).toBeCloseTo(lod.half ? Math.PI + 0.24 : TAU, 5);
    expect(all[0][1] + all[lod.around][1]).toBeCloseTo(lod.half ? 0 : TAU, 5);
    expect(all.every((v) => v[3] === (lod.half || 0))).toBe(true);
    expect(all[lod.around + 1][0] - all[0][0]).toBeCloseTo(1.024 / n, 5);
    expect(all.every((v) => v[2] === Math.fround(lod.wide || 1))).toBe(true);
  });
  test('each level has fewer corners than the one before', () => {
    const n = LODS.map((l) => tubeMesh(40, l).corners);
    for (let i = 1; i < LODS.length; i++) if (LODS[i].half === LODS[i - 1].half) expect(n[i]).toBeLessThan(n[i - 1] * 0.7);
    for (const i of [2, 3]) {
      expect(LODS[i + HALF]).toMatchObject({ step: LODS[i].step, half: 1 });
      expect(n[i + HALF]).toBeLessThan(n[i] * 0.7);
    }
    expect(n[FAR]).toBe(Math.min(...n));
  });
  test('a short yarn has its least number of rings, and a cut end closes with a cap', () => {
    expect(tubeMesh(1, LODS[3]).corners).toBe(6 * 7);
    expect(tubeMesh(1, LODS[3], false, 24).corners).toBe(25 * 7);
    const m = tubeMesh(17, LODS[3], true);
    expect(m.corners).toBe(12 * 7);
    expect(m.index).toHaveLength(11 * 6 * 6);
    const rings = corners(m).filter((_, i) => i % 7 === 0).map((v) => [+v[0].toFixed(3), v[2]]);
    expect(rings[0]).toEqual([0, 1]);
    expect(rings.slice(-2)).toEqual([[1, 1], [1, 0]]);
  });
  test('hairs: each ribbon has its number, two sides and goes from its root to its tip', () => {
    const m = hairMesh(5, 3);
    expect(m.corners).toBe(5 * 8);
    expect(m.index).toHaveLength(5 * 3 * 6);
    const all = corners(m);
    for (let f = 0; f < 5; f++) {
      const one = all.slice(f * 8, f * 8 + 8);
      one.forEach((v) => expect(v[0]).toBeCloseTo((f + 0.5) / 5, 5));
      expect(one.map((v) => +(v[1] * 3).toFixed(4))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
      expect(one.map((v) => v[2])).toEqual([-1, 1, -1, 1, -1, 1, -1, 1]);
      expect(new Set(one.map((v) => v[3])).size).toBe(1);
      const own = Array.from(m.index.slice(f * 18, f * 18 + 18));
      expect([Math.min(...own), Math.max(...own)]).toEqual([f * 8, f * 8 + 7]);
    }
    expect(new Set(all.map((v) => v[3])).size).toBe(5);
    expect(openEdges(m.index)).toBe(5 * 8);
  });
  test('skins of hairs: closed tubes with their number', () => {
    const lod = { step: 2, around: 7 };
    const m = fuzzMesh(20, lod, 3);
    expect(m.corners).toBe(3 * 11 * 8);
    expect(m.index).toHaveLength(3 * 10 * 7 * 6);
    const all = corners(m);
    [0, 1, 2].forEach((k) => {
      const skin = all.slice(k * 88, k * 88 + 88);
      expect(skin.every((v) => v[2] === k)).toBe(true);
      expect([skin[0][0], skin.at(-1)[0]]).toEqual([0, 1]);
      expect(skin[7][1]).toBeCloseTo(TAU, 5);
    });
    expect(openEdges(m.index)).toBe(3 * (2 * 7 + 2 * 10));
    expect(fuzzMesh(1, lod, 1).corners).toBe(5 * 8);
  });
});

// A graphics card that keeps what it gets.
function card() {
  const calls = [];
  const gl = new Proxy({}, { get: (_, name) => (/^[A-Z0-9_]+$/.test(name) ? name : (...a) => (calls.push([name, ...a.map((x) => (ArrayBuffer.isView(x) ? x.slice() : x))]), name.startsWith('create') ? { name } : undefined)) });
  return { gl, calls, made: [], bytes: 0, of: (name) => calls.filter((c) => c[0] === name) };
}

describe('which stitches are drawn', () => {
  const dims = { w: 1, h: 1, r: 0.1 };
  const table = { ...pointTable(line()), long: 40 };
  const fabric = (cells, ctx = card(), points = table, id = 'x') => ({ ctx, f: createFabric(ctx, packCells(cells), id, points, dims) });
  const view = (dist, more = {}) => ({ ...cameraView({ at: [0, 0, 0], dist, az: 0, el: 0, fov: 0.42 }, 400, 400), ...more });
  const flipped = Array(4).fill([0, 0, -1]);
  // The numbers of the stitches that go to the card in a call of this name.
  const sent = (ctx) => ctx.of('bufferSubData').map((c) => Array.from(c[3].slice(0, c[5])));

  test('the size of the yarn on the screen sets the level', () => {
    const { f } = fabric([cell(-0.5, -0.5, 0)]);
    // The yarn is 0.2 cm wide, and 1 cm at 1 cm is 400 / 2 / tan(0.21) = 938 pixels.
    const level = (dist, more) => { f.cull(view(dist, more)); return f.count().lod.slice(0, 4); };
    expect(level(7)).toEqual([1, 0, 0, 0]);
    expect(level(7.4)).toEqual([0, 1, 0, 0]);
    expect(level(18.5)).toEqual([0, 1, 0, 0]);
    expect(level(19)).toEqual([0, 0, 1, 0]);
    expect(level(46)).toEqual([0, 0, 1, 0]);
    expect(level(48)).toEqual([0, 0, 0, 1]);
    expect(level(7, { bias: 2 })).toEqual([0, 0, 1, 0]);
    expect(level(48, { bias: 2 })).toEqual([0, 0, 0, 1]);
    expect(level(7.4, { bias: -1 })).toEqual([1, 0, 0, 0]);
  });
  test('while it moves, a small stitch is half a tube, and one that looks away is the simplest', () => {
    const { f } = fabric([cell(-0.5, -0.5, 0), cell(0, 0, 0, { n: flipped })]);
    const levels = (dist) => { f.cull(view(dist, { few: true })); return f.count().lod; };
    expect(levels(7)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    expect(levels(12)).toEqual([0, 1, 0, 0, 0, 0, 1]);
    expect(levels(30)).toEqual([0, 0, 0, 0, 1, 0, 1]);
    expect(f.count().fuzz).toBeGreaterThan(0); // the half tube has its skins of hairs
    expect(levels(60)).toEqual([0, 0, 0, 0, 0, 1, 1]);
  });
  test('what is next to the picture or behind them is left out, and a stitch at the edge stays', () => {
    const { ctx, f } = fabric([cell(-0.5, -0.5, 0), cell(30, 0, 0), cell(-30, 0, 0), cell(0, 30, 0), cell(0, -30, 0), cell(0, 0, 60), cell(8, 0, 0)]);
    f.cull(view(40)); // 8.5 cm to each side
    expect(f.count().lod.slice(0, 4)).toEqual([0, 0, 2, 0]);
    expect(sent(ctx)[0]).toEqual([0, 6]);
    f.cull(view(400));
    expect(f.count().lod.slice(0, 4)).toEqual([0, 0, 0, 7]);
  });
  test('a stitch that looks away is simpler and has no loose hairs. few: only the ones at the edges have them', () => {
    const { ctx, f } = fabric([cell(-0.5, -0.5, 0), cell(0, 0, 0, { n: flipped }), cell(0.5, 0, 0, { n: Array(4).fill([1, 0, 0]) })]);
    f.cull(view(30));
    expect(f.count().lod.slice(0, 4)).toEqual([0, 0, 2, 1]);
    expect(sent(ctx)).toEqual([[0, 2], [1], [0, 2]]);
    ctx.calls.length = 0;
    f.cull(view(30, { few: true }));
    expect(sent(ctx)).toEqual([[0, 2], [1], [2]]);
    ctx.calls.length = 0;
    f.cull(view(8, { few: true })); // from near, all of them
    expect(sent(ctx)).toEqual([[0, 2], [1], [0, 2]]);
  });
  test('it draws each level with its own mesh and its number of stitches', () => {
    const { ctx, f } = fabric([cell(-0.5, -0.5, 0), cell(0, 0, 0, { n: flipped })]);
    f.cull(view(30));
    f.draw('tubes');
    expect(ctx.of('drawElementsInstanced').map((c) => [c[2], c[5]])).toEqual([2, 3].map((l) => [tubeMesh(40, LODS[l]).index.length, 1]));
    // Before each list it says the level, so the wool of each level gets its own answer. Half tubes have the level of the full ones.
    const levels = (name) => { const out = []; f.draw(name, null, (k) => out.push(k)); return out; };
    expect([levels('tubes'), levels('hairs')]).toEqual([[2, 3], [2]]);
    f.cull(view(60, { few: true }));
    expect(levels('tubes')).toEqual([3, 3]);
    f.cull(view(30, { few: true }));
    expect(levels('tubes')).toEqual([2, 3]);
    f.cull(view(30));
    ctx.calls.length = 0;
    f.draw('hairs', 'many');
    expect(ctx.of('uniform1f')).toEqual([['uniform1f', 'many', 5]]);
    expect(ctx.of('drawElementsInstanced')).toHaveLength(1);
    const n = f.count();
    expect(n.tubes).toBe(tubeMesh(40, LODS[2]).corners + tubeMesh(40, LODS[3]).corners);
    expect(n.hairs).toBe(12 * 6 * 2);
    expect(n.fuzz).toBeGreaterThan(0);
  });
  test('a light sees all, or what is around the ball. A closed item has no shadow from its far side', () => {
    const { ctx, f } = fabric([cell(-0.5, -0.5, 0), cell(2, -0.5, 0), cell(20, 0, 0), cell(0, 0, 0, { n: flipped })]);
    const ball = { c: [0, 0, 0], r: 1 };
    const lit = (...a) => { ctx.calls.length = 0; f.light(...a); return sent(ctx)[0]; };
    expect(lit(ball, true, 100, 0)).toEqual([0, 1, 2, 3]);
    expect(lit(ball, false, 100, 0)).toEqual([0, 3]); // 2.4 times the radius
    expect(lit({ ...ball, r: 1.1 }, false, 100, 0)).toEqual([0, 1, 3]);
    expect(lit(ball, true, 100, 0, [0, 0, 1])).toEqual([0, 1, 2]);
    expect(lit(ball, true, 100, 0, [0, 0, 1.01])).toBeUndefined(); // nearly the same light: nothing to do
    expect(lit(ball, true, 100, 0, [0, 0, -1])).toEqual([3]);
    // Its level comes from the pixels of the light picture, and only this one is drawn, as half tubes.
    f.light(ball, true, 100, 1);
    ctx.calls.length = 0;
    f.draw('light');
    expect(ctx.of('drawElementsInstanced').map((c) => [c[2], c[5]])).toEqual([[tubeMesh(40, LODS[2 + HALF]).index.length, 4]]);
    expect(f.count().shadow).toBe(tubeMesh(40, LODS[2 + HALF]).corners * 4);
    // From far away: the shadow of a still picture (1) is not simpler than the one of the color answers. A moving one (2) can be.
    for (const [bias, k] of [[1, 2], [2, 3]]) {
      f.light(ball, true, 1, bias);
      expect(f.count().shadow).toBe(tubeMesh(40, LODS[k + HALF]).corners * 4);
    }
  });
  test('two fabrics share the meshes of a stitch, and a fabric that goes gives all of its memory back', () => {
    const { ctx, f } = fabric([cell(0, 0, 0)]);
    f.free();
    const [bytes, made] = [ctx.bytes, ctx.made.length];
    const two = fabric([cell(0, 0, 0), cell(1, 0, 0)], ctx).f;
    expect(two.table).toBe(f.table);
    expect(ctx.bytes).toBeGreaterThan(bytes);
    two.free();
    expect([ctx.bytes, ctx.made.length]).toEqual([bytes, made]);
    expect(two.table.data).toBeNull();
  });
  test('a bead has fine rings and no skins of hairs', () => {
    const { f } = fabric([cell(0, 0, 0)], card(), { ...pointTable(line({ free: true, round: true })), long: 2 });
    expect(f.table.fuzz).toEqual([]);
    expect(f.table.tubes[3].corners).toBe((24 + 2) * 7);
    f.cull(view(48));
    expect(f.count().fuzz).toBe(0);
  });
});

test('a computer that calculates the picture itself is known by the name of its renderer', () => {
  const gl = (name, more) => ({ RENDERER: 1, getExtension: () => more && { UNMASKED_RENDERER_WEBGL: 2 }, getParameter: (k) => (k === (more ? 2 : 1) ? name : 'WebKit WebGL') });
  for (const more of [true, false]) {
    expect(isSoft(gl('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', more))).toBe(true);
    expect(isSoft(gl('llvmpipe (LLVM 19.1, 256 bits)', more))).toBe(true);
    expect(isSoft(gl('Apple GPU', more))).toBe(false);
  }
});
