// The way of the yarn through each stitch, drawn loosely but with each loop in its true place: over, under and through.
// The relaxation (rods.mjs) then finds the real shape. Units: yarn radii, x to the right, y up, z toward the viewer.
// A right hand works from right to left, so the yarn of a crochet stitch starts at the post on its right.

// Catmull-Rom through points, t from 0 to 1 with equal steps for each point.
export function line(pts) {
  const p = (i) => (i < 0 ? pts[0].map((x, k) => 2 * x - pts[1][k]) : i >= pts.length ? pts[pts.length - 1].map((x, k) => 2 * x - pts[pts.length - 2][k]) : pts[i]);
  return (t) => {
    const x = Math.max(0, Math.min(1, t)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(x));
    const f = x - i;
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
  };
}

// The hook pulls a loop up through the row below: from the back under both strands of its chain to the front, up, around the
// post as a ring at the height y, and the same way back. x: where the foot is. The ring is open to the right.
const pullUp = (y, x) => [
  [x + 0.2, -0.9, -1.9], [x - 0.3, -1.7, 0], [x - 0.3, -1, 2.1], [x * 0.55 + 0.2, y * 0.42, 2.3],
  [0.2, y, 1.7], [-1.6, y + 0.1, 0], [0, y, -1.6], [1.6, y * 0.82, -0.3],
  [x * 0.45 + 1.7, y * 0.36, 1.6], [x + 0.9, -1, 2.1], [x + 0.8, -1.7, 0], [x - 0.6, -0.9, -2.1],
];
// The last yarn over goes up through the rings from the height `from` and becomes the chain on top, which reaches to the next post.
const chain = (W, H, from) => [
  [-0.2, from, -0.2], [-0.05, from + 1.1, 0.1], [0, H, 0.3], [-0.1, H + 1, 0.5], [-1.5, H + 1, 1.2], [1.1 - W, H + 0.3, 1.3], [-W - 1.4, H + 0.3, 0],
  [1.1 - W, H + 0.2, -1.2], [-1.5, H + 0.7, -0.9], [0, H + 0.9, -0.4], [0.15, H, -0.5], [0.15, from + 1.1, -0.6], [0.3, from - 0.1, -1.5],
];
// A yarn over around the post at the height y: from the back around the left side to the front, and to the back again.
const over = (y) => [[0.3, y + 0.1, -1.9], [-1.7, y + 0.1, -0.3], [-0.2, y - 0.2, 1.7], [1.6, y - 0.6, 0.5], [1.2, y - 1.3, -1.7]];

// The foot stands under its post. It goes into the row below between two posts, so each row sits half a stitch to the side.
const FOOT = -0.25;
export const CROCHET = {
  single: ({ W, H }) => {
    const y = H * 0.56;
    return [[W + 0.3, y - 1, -1.5], [W * 0.4, y - 1.6, -2], ...pullUp(y, FOOT), [-1.4, y - 1.7, -1.7], ...chain(W, H, y - 0.9)];
  },
  'half-double': ({ W, H }) => {
    const y = H * 0.42;
    return [[W + 0.3, y - 0.9, -1.5], [W * 0.45, y + 0.8, -2.1], ...over(y + 1.9), [0.4, y * 0.4, -2.1], ...pullUp(y, FOOT), [-1.5, y - 1.7, -1.7], ...chain(W, H, y - 0.8)];
  },
  double: ({ W, H }, foot = FOOT) => {
    const y = H * 0.4; // the first loop
    const up = H * 0.78; // the second one
    return [
      [W + 0.3, up - 1.2, -1.5], [W * 0.45, y + 2.4, -2.1], ...over(y + 1.8), [0.5 + (foot - FOOT) * 0.5, y * 0.4, -2.1], ...pullUp(y, foot),
      [-1.3 + (foot - FOOT) * 0.3, y - 2, -1.7], [-0.3, y - 0.8, -0.2], [0.1, y + 0.6, 0.2], [0.2, y + 2, 0.2],
      [0.3, up, 1.6], [-1.6, up + 0.1, 0], [0, up, -1.6], [0.6, y + 2.2, -0.5], [0.2, y + 0.6, -0.5], [-0.3, y - 0.9, -0.8],
      [-1.5, y - 1, -1.9], [-2, y + 1.4, -2.3], [-1.3, up - 1.7, -2],
      ...chain(W, H, up - 1.1),
    ];
  },
};
// Granny square: three double crochets in one space, then a chain over the next space. The cell 0 is the chain.
const cluster = (k) => ({ W, H }) => {
  const up = H * 0.78;
  if (k) return CROCHET.double({ W, H }, FOOT + (2 - k) * (W - 1.9));
  return [[W + 0.3, up - 1.2, -1.5], [W * 0.62, up + 0.9, -1.5], [W * 0.3, H - 0.6, -1.2], ...chain(W, H, H - 1.4).slice(1, -2), [0.2, H - 1, -1.1], [0.3, up - 1.2, -1.5]];
};
[0, 1, 2, 3].forEach((k) => (CROCHET[`granny${k}`] = cluster(k)));

// The curve of a cell: from its left side to its right side, in cells and radii. back: the row is seen from its other side.
export function crochet(kind, { W, H }, back = false) {
  const at = line(CROCHET[kind]({ W, H }));
  return (t) => {
    const [x, y, z] = at(back ? t : 1 - t);
    return back ? [-x / W + 1, y / H, -z] : [x / W, y / H, z];
  };
}
