// From an item module and a yarn to cells: the pieces of the item at the gauge of the yarn, with the yarn that
// each color slot uses. It knows the kinds of shapes, and no item by name.
import { buildPiece, evenly, packCells, revolve } from './engine/cloth.js';
import { unpack } from './engine/shape.js';
import { chosen, piecesOf } from './parts.js';
import { add, cross, mul, sub } from './engine/vec.js';

// A stockinette stitch is this many yarn radii wide. So all sizes of a stitch follow from the yarn.
export const STITCH_WIDTH = 4.26;
// Nobody knits a thin yarn as tight as a thick one: under this radius (cm), the stitches get smaller more slowly.
// It gives 35 stitches in 10 cm for sock yarn and 39 for lace.
const FINE = 0.07;
// The gauge of a yarn: r, its radius in the fabric with all strands that are held together, and w, the width of a stitch.
export function gaugeOf(yarn) {
  const r = yarn.radius * Math.sqrt(yarn.held || 1);
  return { r, w: STITCH_WIDTH * (r < FINE ? FINE * (r / FINE) ** 0.35 : r) * (yarn.open || 1) };
}
export const MAX_CELLS = 16000;
const MOST_COARSE = 5; // then it is not the item any more

const shaped = new Map(); // stitch module -> its shape with the points
export function shapeOf(stitch) {
  if (!shaped.has(stitch)) shaped.set(stitch, stitch.shape.data ? unpack(stitch.shape) : stitch.shape);
  return shaped.get(stitch);
}
// tight: less than 1 for firm work, more than 1 for loose work. press: how thick the fabric is against its shape at rest. The
// filling of a toy pulls the stitches flat.
const dimsOf = ({ shape }, { r, w }, tight = 1, press = 1) => ({ w: (shape.w / STITCH_WIDTH) * w * tight, h: (shape.h / STITCH_WIDTH) * w * tight, r: r * press });

const slotOf = (s) => (typeof s === 'function' ? s : () => s || 0);

// The shape helpers that an item gets. Each returns a piece for buildPiece and the id of its stitch.
export function shapes(stitches, gauge) {
  const need = (id) => {
    const s = stitches.get(id);
    if (!s) throw new Error(`no stitch "${id}"`);
    return s;
  };
  const size = (id, tight) => dimsOf(need(id), gauge, tight);
  // Stitches around for a length, as a multiple that the pattern and the wedges need.
  const around = (len, w, multiple) => Math.max(multiple, Math.round(len / w / multiple) * multiple);
  // even: the part of the way (0 to 1) with the same number of stitches, before the shaping starts.
  // bend(p): moves a point, for the way that soft fabric falls.
  // stretch: how much wider than at rest its stitches are, as a rib that goes around a head.
  function round({ stitch, slot, profile, wedges = 1, multiple = wedges, squash = 1, even = 0, bend = null, tight = 1, stretch = 1, ...more }) {
    const d = { ...size(stitch, tight) };
    d.w *= stretch;
    const shape = revolve(profile, squash);
    const rows = Math.max(2, Math.round(shape.length / d.h));
    const full = around(Math.PI * (1 + squash) * Math.max(...profile.map((p) => p[0])), d.w, multiple);
    const start = even ? shape.radius(even) : (full * d.w) / (Math.PI * (1 + squash));
    const count = (k) => {
      const v = (k + 0.5) / rows;
      // After the even part, the stitches go away as fast as the shape gets small.
      return v <= even ? full : Math.min(full, around((full * d.w * shape.radius(v)) / start, d.w, multiple));
    };
    return { stitch, tight, rows, wedges, surface: bend ? (u, v) => bend(shape.surface(u, v)) : shape.surface, count, slot: slotOf(slot), ...more };
  }
  // A flat piece worked back and forth. surface(u, v) in cm, wide(v) its width, high its length.
  function flat({ stitch, slot, surface, wide, high, multiple = 1, tight = 1, ...more }) {
    const d = size(stitch, tight);
    const rows = Math.max(1, Math.round(high / d.h));
    return { stitch, tight, rows, surface, count: (k) => around(wide((k + 0.5) / rows), d.w, multiple), slot: slotOf(slot), back: true, ...more };
  }
  // The edge of a piece: a chain that lies along its last row (at: 1) or its first row (at: 0), or along a side (side: 0 or 1).
  function edge({ of, slot, stitch = 'stockinette', at = 1, side = null, tight = of.tight, ...more }) {
    const d = size(stitch, tight);
    // The place at the part k of the edge, and d parts of the piece away from it.
    const place = side === null ? (k, d) => of.surface(k, at ? 1 - d : d) : (k, d) => of.surface(side ? 1 - d : d, k);
    const front = side === null ? at === 1 : side === 0;
    const line = evenly(Array.from({ length: 121 }, (_, i) => place(i / 120, 0)));
    const surface = (u, v) => {
      const k = 1 - v; // the other way around, so the chain looks out
      const e = 0.004;
      const T = unit(sub(place(k + e, 0), place(k - e, 0)));
      const up = unit(sub(place(k, 0), place(k, 0.02)));
      const out = unit(cross(T, up));
      const lean = front ? 0.7 : -0.7;
      const [A, F] = [unit(sub(up, mul(out, lean))), unit(add(out, mul(up, lean)))];
      return add(line.at(k), add(mul(A, (front ? u - 0.5 : 0.5 - u) * d.w), mul(F, d.r * 0.5)));
    };
    // One link for each stitch that it closes.
    const links = side === null ? of.count(at ? of.rows - 1 : 0) : Math.round(line.length / d.w);
    return { stitch, tight, rows: Math.max(3, links), surface, count: () => 1, slot: slotOf(slot), hand: 0.3, ...more };
  }
  return { round, flat, edge, size, r: gauge.r };
}
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};

// item: a data module. stitches: Map of modules. gauge: from gaugeOf, in cm. choice: what the user chose for the options of the item.
// Returns { groups: [{ stitch (id), shape, dims, packed }], ball, runs (cm for each slot), coarse }.
export function buildItem(item, stitches, { r, w }, choice) {
  let coarse = 1;
  let made = null;
  // Too many stitches for a phone: each cell stands for more of them.
  for (; coarse <= MOST_COARSE; coarse++) {
    made = piecesOf(item, shapes(stitches, { r: r * coarse, w: w * coarse }), chosen(item, choice));
    const total = made.reduce((a, p) => a + Array.from({ length: p.rows }, (_, k) => p.count(k)).reduce((x, y) => x + y, 0), 0);
    if (total <= MAX_CELLS) break;
  }
  coarse = Math.min(coarse, MOST_COARSE);
  const runs = item.slots.map(() => 0);
  const byStitch = new Map();
  made.forEach((piece, i) => {
    const stitch = stitches.get(piece.stitch);
    const { tight = 1, press = 1 } = piece;
    const key = `${piece.stitch} ${tight} ${press}`;
    const dims = dimsOf(stitch, { r: r * coarse, w: w * coarse }, tight, press);
    if (!byStitch.has(key)) byStitch.set(key, { stitch: piece.stitch, shape: shapeOf(stitch), pick: stitch.pick, dims, cells: [], long: stitch.uses * w * coarse * tight });
    const g = byStitch.get(key);
    buildPiece(piece, g, runs, g.cells, { seed: i + 1, coarse });
  });
  const groups = [...byStitch.values()].map(({ cells, ...g }) => ({ ...g, packed: packCells(cells) }));
  const lo = [0, 1, 2].map((k) => Math.min(...groups.map((g) => g.packed.lo[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...groups.map((g) => g.packed.hi[k])));
  const c = lo.map((x, k) => (x + hi[k]) / 2);
  return { groups, runs, coarse, lo, hi, ball: { c, r: Math.hypot(...lo.map((x, k) => hi[k] - x)) / 2 + r * 4 } };
}
