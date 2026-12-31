// A round-yoke sweater, worked from the hem and the cuffs up. It lies on the paper as for a photo: the arms a little
// away from the body, the front of the neck lower than the back. The body, the arms and the yoke meet at one line.
import { at, curve, fold, lay, mix, smooth, sum } from './_lay.js';

const ARM = [20.2, 2]; // the underarm
const TOP = [30.6, 11.4]; // the end of the shoulder, where the sleeve joins
const SAG = 3.2; // the first round of the yoke hangs this much in the middle
const HEM = -30.4; // where the rib starts
const WEDGES = 24; // decreases in one round of the yoke
const YOKE = 20.5; // cm from the first round of the yoke to the rib of the neck

// A round of the body: x from -X to X, lower in the middle.
const across = (x0, x1, y, sag) => (t) => [mix(x0, x1, t), y - sag * (1 - (2 * t - 1) ** 2)];
const edgeX = curve([[19.1], [21.2], [21.1], [20.6], [20.3], [20.5], [20.8]]);
const body = (v) => {
  const x = edgeX(v)[0];
  return across(-x + 0.3 * Math.sin(v * 5), x + 0.25 * Math.sin(v * 7 + 1), mix(HEM, ARM[1], v), mix(0.7, SAG, v * v));
};
const hem = (v) => across(mix(-18.6, -19, v), mix(18.8, 19.3, v), mix(HEM - 5.2, HEM, v), 0.7);

// The line of a sleeve from the cuff up: its middle, how much it leans (radians) and half its width.
const LEAN = Math.atan2(TOP[1] - ARM[1], TOP[0] - ARM[0]);
const HALF = Math.hypot(TOP[1] - ARM[1], TOP[0] - ARM[0]) / 2;
const mid = at(ARM, TOP, 0.5);
const RIGHT = curve([[38.2, -26.6, 0.06, 4], [37.5, -21.3, 0.12, 5], [35.8, -12.8, 0.23, 5.4], [33.4, -4.6, 0.34, 6], [30, 1.8, 0.52, 6.6], [...mid, LEAN, HALF + 0.35]]);
const LEFT = curve([[39.3, -26, 0.24, 4], [38, -20.8, 0.24, 5], [35.8, -12.4, 0.26, 5.4], [33.3, -4.4, 0.35, 6], [30, 1.8, 0.52, 6.6], [...mid, LEAN, HALF + 0.35]]);
const chord = ([x, y, a, w], side) => (t) => {
  const s = side * (2 * t - 1) * w;
  return [side * (x + s * Math.cos(a)), y + s * Math.sin(a) - 0.5 * (1 - (2 * t - 1) ** 2)];
};
const sleeve = (line, side) => (v) => chord(line(v), side);
const cuff = (line, side) => (v) => {
  const [x, y, a] = line(0);
  const d = (1 - v) * 5;
  return chord([x + d * Math.sin(a), y - d * Math.cos(a), a, mix(3.75, 3.95, v)], side);
};

// The yoke goes from the long line over arm, chest and arm to the neck.
const chest = (x) => ARM[1] - SAG * (1 - (x / ARM[0]) ** 2);
const half = [[-TOP[0], TOP[1], 0], [-25.2, 6.3, 0.104], [-ARM[0], ARM[1], 0.205], [-10.4, chest(10.4), 0.352]];
const FIRST = [...half, [0, chest(0), 0.5], ...half.map(([x, y, f]) => [-x, y, 1 - f]).reverse()];
const oval = (x, y, dip) => (f) => [-x * mix(Math.cos(Math.PI * f), 1 - 2 * f, 0.55), y - dip * Math.sin(Math.PI * f)];
const NECK = [9.4, 19.6];
const [neckFront, neckBack] = [oval(...NECK, 4.8), oval(...NECK, 0.8)];
const yoke = (neck) => (v) =>
  curve(FIRST.map(([x, y, f]) => {
    const p = at([x, y], neck(f), v);
    const out = Math.sin(Math.PI * v) * 1.7 * (2 * f - 1) ** 4; // a shoulder is round
    return [p[0] + Math.sign(x) * out * 0.35, p[1] + out];
  }));
const collar = (dip0, dip1) => (v) => oval(mix(NECK[0], 8.3, v), NECK[1] + 2.6 * v, mix(dip0, dip1, v));
const outAt = (angle) => [[-Math.cos(angle), Math.sin(angle)], [Math.cos(angle), Math.sin(angle)]];
const slope = curve([[LEAN], [1.12], [1.18], [1.05], [0.7]]);

const folds = sum([
  fold([17.5, -0.5], [6, -12], 2, 1.3), fold([-18, -2], [-8, -16], 2.2, 1.2), fold([-17, 3], [-8, 6.5], 1.7, 0.6),
  fold([-17, -26.5], [-3, -23.2], 2, 1), fold([3, -21], [18, -26.5], 2.2, 1.1), fold([10, -13.5], [20, -17], 1.7, 0.8), fold([-20, -16.5], [-12, -19.5], 1.6, 0.7),
  fold([21.5, 5.6], [14, 11], 1.7, 0.8), fold([-23.5, 7.6], [-13, 12.6], 1.8, 0.7),
  (x, y) => 0.3 * Math.sin(x * 0.31 + 0.8) * Math.sin(y * 0.24 + 1),
  // The rib pulls the fabric together: small folds that run out above it.
  (x, y) => 0.2 * Math.sin(x * 1.9 + 0.8 * Math.sin(x * 0.7)) * Math.exp(-Math.max(0, y - HEM) / 2.6),
]);
const armFolds = (k) => sum([
  fold([27.5 * k, -3.5], [35 * k, -7.8], 1.2, 0.9), fold([29.5 * k, -8.6], [37.5 * k, -10.5], 1.3, 0.8), fold([32 * k, -20.6], [41 * k, -18.2], 1.3, 0.75), fold([23.5 * k, 1.2], [30 * k, 3], 1.1, 0.6),
  (x, y) => 0.16 * Math.sin(x * 2.3) * Math.exp(-Math.max(0, y + 26) / 2.2),
]);

// The motif in one repeat of m stitches. A diamond in the color of the yoke:
const diamond = (k, c, n, rows) => {
  const m = n / WEDGES;
  const wide = m / 2 - 0.4;
  return Math.abs((c % m) - (m - 1) / 2) + (Math.abs(k - (rows - 1) / 2) * wide) / (rows / 2) < wide ? 1 : 0;
};
// and points where the color of the body runs out into the yoke.
const point = (k, c, n, rows) => {
  const m = n / WEDGES;
  return Math.abs((c % m) - (m - 1) / 2) < (1 - k / rows) * (m / 2) ? 0 : 1;
};

export default {
  id: 'sweater',
  label: 'round-yoke sweater',
  order: 20,
  craft: 'knit',
  closed: true,
  slots: [{ id: 'body', label: 'body and sleeves' }, { id: 'yoke', label: 'yoke' }, { id: 'band', label: 'stripes' }],
  pieces: ({ flat, size }) => {
    // even: the same number of stitches in each round. So a rib keeps its columns, and a motif its shape.
    const part = (stitch, slot, high, opts, { even = true, ...more }) => {
      const L = lay(opts);
      const piece = flat({ stitch, slot, high, surface: L.surface, wide: L.wide, back: false, ...more });
      const n = piece.count(Math.floor(piece.rows / 2));
      return even ? { ...piece, count: () => n } : piece;
    };
    // A slice of the yoke from a to b (0 to 1).
    const slice = (a, b, slot, more) => {
      const way = (line) => (v) => line(mix(a, b, v));
      return part('stockinette', slot, (b - a) * YOKE, { top: way(yoke(neckFront)), low: way(yoke(neckBack)), relief: folds, puff: (v) => mix(0.7, 0.25, mix(a, b, v)), sides: way((v) => outAt(slope(v)[0])) }, { wedges: WEDGES, multiple: WEDGES, even: false, ...more });
    };
    const arm = (line, side) => [
      part('rib', 0, 5, { top: cuff(line, side), half: 0.5, puff: 0.2 }, { multiple: 4 }),
      part('stockinette', 0, 35.4, { top: sleeve(line, side), relief: armFolds(side), puff: (v) => mix(0.3, 0.7, smooth(0, 0.15, v)), turn: side > 0 ? 0 : 0.5 }, { multiple: 2, ends: true, even: false }),
    ];
    const row = size('stockinette').h / YOKE; // a stripe is one round, so it is sharp
    return [
      part('rib', 0, 5.2, { top: hem, half: 0.5, puff: 0.2 }, { multiple: 4 }),
      part('stockinette', 0, ARM[1] - HEM - 1.4, { top: body, relief: folds, puff: (v) => mix(0.3, 0.7, smooth(0, 0.15, v)) }, { multiple: 2 }),
      ...arm(RIGHT, 1),
      ...arm(LEFT, -1),
      slice(0, 0.1, 0),
      slice(0.1, 0.1 + row, 2),
      slice(0.1 + row, 0.2, 0),
      slice(0.2, 0.37, diamond, { even: true, strands: 2 }),
      slice(0.37, 0.41, 0),
      slice(0.41, 0.6, point, { even: true, strands: 2 }),
      slice(0.6, 0.7, 1),
      slice(0.7, 0.7 + row, 2),
      slice(0.7 + row, 1, 1),
      part('rib', 1, 2.6, { top: collar(4.8, 4.4), low: collar(0.8, 0.6), half: 0.5, puff: 0.2, sides: (v) => outAt(mix(0.7, 0.1, v)) }, { multiple: 4 }),
    ];
  },
  view: { az: 0.05, el: 1.3, shape: 1.04 },
};
