// A triangle shawl, worked from the middle of the neck out in half double crochet: each row goes from one wing tip
// around the point at the back to the other one. It lies on the paper in soft folds.
import { foldOver } from './_fold.js';

const DEEP = 33; // cm from the start to the last row
const EDGE = 1.9; // cm of shells
const R2 = Math.SQRT1_2;

// The place on the paper. x to the side, y down from the neck, both in cm of flat shawl. The cloth is a little
// gathered at the neck, so it has folds that run out from there, and one wing tip is folded back.
const tip = foldOver(-0.3, 33, 1);
const TURN = 0.92; // the long edge lies across the picture
const [TC, TS] = [Math.cos(TURN), Math.sin(TURN)];
const ridge = (a) => ((1 + Math.cos(a)) / 2) ** 1.5; // round on top, wide where it rests on the paper
function lay(x, y) {
  const [fx, fy, up] = tip(x, y);
  const far = Math.hypot(fx, fy + 6);
  const turn = Math.atan2(fx, fy + 6);
  const near = turn * 0.92 + 0.012 * Math.sin(turn * 9 + 2); // the folds take some of the width
  const grow = Math.min(1, far / 46) ** 1.3;
  const folds = 5.4 * ridge(turn * 6.3 + 0.7 * Math.sin(turn * 2.1) + 0.5) + 2 * ridge(turn * 14 + 1.2 * Math.sin(turn * 3 + 1));
  const [px, pz] = [far * Math.sin(near), far * Math.cos(near) - 6 + 0.0045 * fx * fx];
  return [px * TC + pz * TS, 0.7 + folds * grow + 0.35 * Math.sin(px * 0.2 + pz * 0.13) + up, pz * TC - px * TS];
}

// Row k of `of`: a grid of stitches along each of the two sides. At both ends of a side, some stitches share a foot.
function row({ d0, d1, wide, from, slot, stitch, multiple = 1, rim = () => 1 }) {
  const m = Math.max(1, Math.round((2 * d1) / wide / multiple)) * multiple;
  const soft = Math.min(d1, 4 * wide); // the part of a side where the stitches fan out
  return {
    stitch,
    rows: 1,
    from,
    back: true,
    slot: () => slot,
    count: () => m * 2,
    surface: (u, v) => {
      const arm = u < 0.5 ? 1 : -1; // from the right wing tip to the point, then up to the left one
      const a = (u < 0.5 ? u * 4 - 1 : 3 - u * 4) * d1; // -d1 at the wing tip, d1 at the point
      const e = d1 - Math.abs(a);
      const a0 = Math.sign(a) * (d0 - Math.min(e, soft) * (1 - (d1 - d0) / soft) - Math.max(0, e - soft));
      const w = v * rim(u * 2 * m);
      const [d, b] = [d0 + (d1 - d0) * w, a0 + (a - a0) * w];
      return lay(arm * (d - b) * R2, (d + b) * R2);
    },
  };
}

export default {
  id: 'shawl',
  label: 'triangle shawl',
  order: 40,
  craft: 'crochet',
  slots: [{ id: 'main', label: 'shawl' }, { id: 'border', label: 'stripes and border' }],
  pieces: ({ size }) => {
    const { w, h } = size('half-double');
    const rows = Math.round(DEEP / h);
    // Two thin stripes, then the wide border.
    const slot = (k) => (k / rows > 0.87 || Math.abs(k / rows - 0.79) < 0.026 || Math.abs(k / rows - 0.69) < 0.013 ? 1 : 0);
    const at = (k) => (k * DEEP) / rows + 0.6;
    return [
      ...Array.from({ length: rows }, (_, k) => row({ d0: at(k), d1: at(k + 1), wide: w, from: k, slot: slot(k), stitch: 'half-double' })),
      row({ d0: at(rows), d1: at(rows) + EDGE, wide: size('double').w, from: 0, slot: 1, stitch: 'double', multiple: 5, rim: (c) => 0.7 + 0.45 * Math.abs(Math.sin((c / 5) * Math.PI)) }),
    ];
  },
  view: { az: 0, el: 1.05, shape: 0.86 },
};
