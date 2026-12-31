// A sitting bunny in single crochet, worked in the round from the bottom up: head, muzzle, body, arms, legs, ears, tail.
// Each part is a round shape around its own y line, and `put` turns it and moves it to its place.
const S = 1.3; // the toy is this much larger than the numbers below
const put = ([ax, ay, az], [x, y, z]) => {
  const [a, b, c] = [ax, ay, az].map((k) => [Math.cos(k), Math.sin(k)]);
  return (p) => {
    const q = [p[0] * c[0] - p[1] * c[1], p[0] * c[1] + p[1] * c[0], p[2]];
    const s = [q[0], q[1] * a[0] - q[2] * a[1], q[1] * a[1] + q[2] * a[0]];
    return [s[0] * b[0] + s[2] * b[1] + x, s[1] + y, -s[0] * b[1] + s[2] * b[0] + z];
  };
};
const after = (f, g) => (p) => f(g(p));
// A ball from pole to pole: half width, half height, and how much of the width sits low.
const ball = (r, h, low = 0) => Array.from({ length: 13 }, (_, i) => {
  const a = (i / 12) * Math.PI;
  return [Math.max(0.08, r * Math.sin(a) * (1 + low * Math.cos(a))), -h * Math.cos(a)];
});
const head = put([0.04, -0.2, -0.14], [0.2, 9.5, 0.35]); // it looks at you with a small tilt
const HEAD = { r: 4.35, h: 3.75, low: 0.1 };
// The place on the front of the head at x, y, and the turn that makes a flat part look out of it.
const face = (x, y, out = 0) => {
  const s = Math.sqrt(1 - (y / HEAD.h) ** 2);
  const wide = HEAD.r * s * (1 - (HEAD.low * y) / HEAD.h);
  const z = Math.sqrt(Math.max(0, wide * wide - x * x)) * 0.94;
  return put([Math.PI / 2 - (y / HEAD.h) * 0.75, x / wide, 0], [x, y, z + out]);
};
// The ear falls forward over a line at the height y, around a soft turn of the radius r.
const fold = (from, r, most) => ([x, y, z]) => {
  const a = Math.min(most, Math.max(0, y - from) / r);
  const rest = Math.max(0, y - from - most * r);
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return [x, y < from ? y : from + (r - z) * s + rest * c, y < from ? z : r - (r - z) * c + rest * s];
};
const EAR = [[0.75, 0], [1.05, 0.9], [1.42, 2.3], [1.5, 3.6], [1.25, 4.9], [0.7, 5.9], [0.1, 6.35]];
const FOOT = [[0.08, 0], [0.9, 0.02], [1.55, 0.25], [1.95, 0.95], [1.85, 1.8], [1.5, 2.8], [1.35, 4], [1.2, 5]];
const ARM = [[0.08, -4.6], [0.75, -4.4], [1.16, -3.6], [1.1, -2.6], [0.95, -1.2], [0.85, 0], [0.5, 0.2]];
const MUZZLE = [[1.72, -0.6], [1.7, 0.2], [1.42, 0.72], [0.85, 1.02], [0.08, 1.12]];
const snout = after(head, face(0, -1.6));
const EYE = 0.46; // cm
const NOSE = 0.42;
// The mouth is one strand of yarn, sewn on: from one corner to the middle below the nose, and to the other corner. Its ends go in.
const mouth = (u, v) => {
  const k = u * 2 - 1;
  const [x, z] = [k * 0.95, 0.28 + 0.36 * Math.sin(Math.PI * Math.abs(k) ** 0.8)];
  const far = Math.hypot(x, z / 0.78);
  const i = MUZZLE.findIndex(([r]) => r <= far);
  const [a, b] = [MUZZLE[i - 1], MUZZLE[i]];
  const y = a[1] + ((b[1] - a[1]) * (a[0] - far)) / (a[0] - b[0]);
  const steep = (b[1] - a[1]) / (a[0] - b[0]);
  const l = Math.hypot(1, steep); // the way out of the muzzle at this place
  const out = 0.5 - 0.76 * Math.abs(k) ** 9;
  return snout([x * (1 + (out * steep) / l / far), y + out / l, z * (1 + (out * steep) / l / far) + (v - 0.5) * 0.2]);
};
const eye = (side) => (u, v) => after(head, face(side * 2.4, -0.25))([(u - 0.5) * 2 * EYE, 0.24, (0.5 - v) * 2 * EYE]);
// The light inside of the ear.
const lining = (row, c, n, rows, u) => (Math.abs(u - 0.5) < 0.17 && row > rows * 0.1 && row < rows * 0.86 ? 1 : 0);

const FINE = { tight: 0.8, press: 0.72, hand: 0.12 }; // the small parts are worked firm and even

export default {
  id: 'animal',
  label: 'bunny',
  order: 60,
  craft: 'crochet',
  stands: true,
  closed: true,
  stuffed: true,
  slots: [{ id: 'main', label: 'bunny' }, { id: 'light', label: 'face, feet and tail' }, { id: 'nose', label: 'nose', fixed: '#3B2C33', gloss: 0.35, size: NOSE * S }, { id: 'eyes', label: 'eyes', fixed: '#0E0D10', gloss: 1, size: EYE * S }, { id: 'mouth', label: 'mouth', fixed: '#3B2C33' }],
  pieces: ({ round }) => {
    const sc = (profile, bend, more = {}) => round({ stitch: 'single', slot: 0, wedges: 6, tight: 0.96, press: 0.8, hand: 0.35, profile: profile.map((p) => p.map((x) => x * S)), bend: (p) => bend(p.map((x) => x / S)).map((x) => x * S), ...more });
    const sewn = (surface) => (u, v) => surface(u, v).map((x) => x * S);
    return [
      sc([[0.1, 0], [1.9, 0.02], [3.1, 0.5], [3.6, 1.7], [3.45, 3.2], [2.85, 4.8], [2.2, 6.1], [1.7, 7]], (p) => p),
      sc(ball(HEAD.r, HEAD.h, HEAD.low), head, { squash: 0.94 }),
      sc(MUZZLE, snout, { slot: 1, squash: 0.78, ...FINE }),
      sc(EAR, after(head, put([-0.12, 0.12, -0.2], [1.75, 2.95, -0.3])), { squash: 0.46, ...FINE, slot: lining }),
      sc(EAR, after(head, after(put([-0.12, -0.15, 0.24], [-1.75, 2.95, -0.3]), fold(2.95, 1.05, 2.35))), { squash: 0.46, ...FINE, slot: lining }),
      ...[1, -1].flatMap((side) => [
        sc(FOOT, put([-Math.PI / 2 - 0.12, side * 0.42, 0], [side * 3.3, 1.95, 5.3]), { squash: 1.08, ...FINE, slot: (row, c, n, rows) => (row < rows * 0.24 ? 1 : 0) }),
        sc(ARM, put([-0.5, side * 0.35, side * 0.42], [side * 2.35, 6, 0.5])),
        { stitch: 'bead', slot: () => 3, rows: 1, count: () => 1, surface: sewn(eye(side)) },
      ]),
      { stitch: 'bead', slot: () => 2, rows: 1, count: () => 1, surface: sewn((u, v) => after(snout, put([-0.4, 0, 0], [0, 1.4, -0.4]))([(u - 0.5) * 2.7 * NOSE, 0.2, (0.5 - v) * 2 * NOSE])) },
      { stitch: 'coil', slot: () => 4, rows: 1, count: () => 18, surface: sewn(mouth) },
      sc(ball(1.25, 1.2), put([-0.5, 0, 0], [0, 1.9, -4.1]), { slot: 1, ...FINE }),
    ];
  },
  view: { az: -0.28, el: 0.16 },
};
