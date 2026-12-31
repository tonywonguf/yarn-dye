// A small granny square blanket, 4 by 5 squares. Each square is worked in rounds from its center, its last round has
// the color of the border, and the border is a row of shells. It lies on the paper with one corner folded over.
import { foldOver } from './_fold.js';

const WIDE = 4;
const HIGH = 5;
const SQUARE = 11.6; // cm
const EDGE = 2.1; // cm of border

// The place on the paper: small waves, and a soft roll where the corner folds over.
const corner = foldOver(-0.86, 23.5, 1.05);
const wave = (x, y) => 0.95 * Math.sin(x * 0.13 + y * 0.05 + 0.6) + 0.7 * Math.sin(y * 0.16 - x * 0.07) + 0.4 * Math.sin(x * 0.29 + y * 0.21);
function lay(x, y) {
  const [fx, fy, up] = corner(x, y);
  // Nobody lays a blanket down with a ruler.
  const px = fx + 0.5 * Math.sin(fy * 0.11 + 1) + 0.2 * Math.sin(fy * 0.31);
  const py = fy + 0.5 * Math.sin(fx * 0.13) + 0.2 * Math.cos(fx * 0.33);
  return [px, 2.4 + wave(px, py) + up, -py];
}
// One round of a square. Its cells sit on a straight grid for each side; the first and the last one turn the corner.
function round(k, [cx, cy], slot) {
  const m = 4 * k + 5;
  const outer = m / 2;
  return (w) => ({
    stitch: 'granny',
    rows: 1,
    slot: () => slot,
    count: () => m * 4,
    surface: (u, v) => {
      const t = (((u * 4) % 4) + 4) % 4;
      const side = Math.floor(t + 1e-9);
      const x = Math.max(0, t - side) * m;
      const y = outer - 2 * (1 - v);
      const near = Math.min(1, x, m - x); // 0 at the corner
      const diag = outer - 0.9 * (1 - v);
      const s = x < outer ? -1 : 1;
      let p = near < 1 ? [s * (diag + (outer - 1 - diag) * near), diag + (y - diag) * near] : [x - outer, y];
      for (let i = 0; i < side; i++) p = [p[1], -p[0]];
      return lay(cx + p[0] * w, cy + p[1] * w);
    },
  });
}
// One side of the border: shells of five stitches, with the corners cut at a slant.
function edge(side, stitchWide) {
  const [half, out] = side % 2 ? [(HIGH * SQUARE) / 2, (WIDE * SQUARE) / 2] : [(WIDE * SQUARE) / 2, (HIGH * SQUARE) / 2];
  const shells = Math.round((half * 2 + EDGE) / stitchWide / 5);
  return {
    stitch: 'double',
    rows: 1,
    slot: () => 2,
    count: () => shells * 5,
    surface: (u, v) => {
      const x = (u * 2 - 1) * (half + v * EDGE * 0.8);
      const y = out + v * EDGE * (0.72 + 0.42 * Math.abs(Math.sin(u * shells * Math.PI)));
      let p = [x, y];
      for (let i = 0; i < side; i++) p = [p[1], -p[0]];
      return lay(...p);
    },
  };
}

export default {
  id: 'blanket',
  label: 'granny blanket',
  order: 50,
  craft: 'crochet',
  slots: [{ id: 'first', label: 'squares, first color' }, { id: 'second', label: 'squares, second color' }, { id: 'border', label: 'border' }],
  pieces: ({ size }) => {
    const rounds = Math.max(2, Math.round((SQUARE / size('granny').w - 1) / 4));
    const w = SQUARE / (4 * rounds + 1);
    const squares = Array.from({ length: WIDE * HIGH }, (_, i) => [i % WIDE, Math.floor(i / WIDE)]);
    return [
      ...squares.flatMap(([a, b]) => Array.from({ length: rounds }, (_, k) => round(k, [(a - (WIDE - 1) / 2) * SQUARE, (b - (HIGH - 1) / 2) * SQUARE], k === rounds - 1 ? 2 : (k + a + b) % 2)(w))),
      ...[0, 1, 2, 3].map((side) => edge(side, size('double').w)),
    ];
  },
  view: { az: -0.2, el: 1.02, shape: 0.86 },
};
