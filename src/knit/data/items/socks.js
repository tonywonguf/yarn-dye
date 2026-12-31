// A pair of socks from the cuff down, flat on the paper, one half on top of the other. Rib cuff, stockinette leg,
// a short-row heel, the foot and a wedge toe. In a sock the origin is the middle of the ankle, and the leg goes up.
import { at, curve, fold, lay, mix, smooth, sum } from './_lay.js';

const HW = 4.35; // half the width of the flat tube (cm)
const LEG = 12.5;
const FOOT = 14;
const TOE = 4.8;
const LEAN = -0.24; // the foot points a little down
const f = [Math.cos(LEAN), Math.sin(LEAN)]; // along the foot
const n = [-f[1], f[0]]; // to the instep
const go = (a, b, x = 0, y = 0) => [f[0] * a + n[0] * b + x, f[1] * a + n[1] * b + y];
const bow = (1.12 * HW) / Math.hypot(1 + n[0], n[1]);
const FRONT = [(1 + n[0]) * bow, n[1] * bow]; // the front of the ankle, where the leg turns to the foot
const BACK = [-HW, 1]; // the heel starts here, at the leg
const SOLE = go(1, -HW); // and ends here, at the foot
const through = (a, b, c) => curve([a, at(a, b, 0.5), b, at(b, c, 0.5), c]);

const cuff = (v) => (t) => [mix(3.95, 4.2, v) * (1 - 2 * t), LEG + 4.6 * (1 - v)];
// The rounds of the leg are level. Near the ankle their front half goes up, as the foot pulls it.
const leg = (v) => {
  const w = HW * (1 - 0.05 * Math.sin(Math.PI * v) - 0.03 * smooth(0.2, 0, v));
  const y = LEG * (1 - v);
  const k = smooth(0.35, 1, v);
  return through(at([w, y], [FRONT[0], mix(y, FRONT[1], 1)], k), [0, y], [-w, y + k * BACK[1]]);
};
const foot = (v) => {
  const w = HW * (1 - 0.06 * Math.sin(Math.PI * v));
  const k = 1 - smooth(0, 0.4, v);
  const top = at(go(FOOT * v, w), FRONT, k);
  return through(v < 0.4 ? top : go(FOOT * v, w), go(FOOT * v, 0), go(mix(1, FOOT, v), -w + 0.35 * Math.sin(Math.PI * v)));
};
const toe = (v) => {
  const w = HW * (1 - 0.56 * v ** 2.6);
  const x = FOOT + TOE * v;
  return through(go(x - 0.7 * v * v, w - 0.2 * v), go(x, 0), go(x - 0.7 * v * v, -w));
};
// The heel is a pouch between the leg and the foot. Its rounds get short at the line from the ankle to its corner.
const corner = [-HW - 0.7, -4.6];
const edge = curve([SOLE, at(SOLE, corner, 0.55), at(at(SOLE, BACK, 0.5), corner, 0.76), at(BACK, corner, 0.55), BACK]);
const heel = (v) => {
  const end = edge(0.5);
  return through(edge(0.34 * v), at([0, 0], [end[0] + 0.1, end[1] + 0.1], v), edge(1 - 0.34 * v));
};

// How far a point is from the flat sock, for what lies on top of it.
const near = ([x, y], a, b) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};
const under = ([tx, ty, angle]) => (X, Y) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const p = [(X - tx) * c + (Y - ty) * s, -(X - tx) * s + (Y - ty) * c];
  const d = Math.min(near(p, [0, LEG + 1], [-0.2, -1.4]), near(p, [0, -0.4], go(FOOT + 1, 0))) - HW;
  return 1.35 * smooth(2.3, -0.7, d);
};

const wrinkles = (k) => sum([
  fold([0.6, 1.6], [4.6, 4], 0.55, 0.45), fold([1.2, 0.2], [4.8, 1.9], 0.5, 0.35), fold([-3.6, 4.6 + k], [1.5, 3.2 + k], 0.9, 0.3),
  fold([-2, 9.5 - k], [3.4, 8 - k], 1, 0.28), fold([6 + k, -3.4], [10.5 + k, -1.2], 1, 0.3),
  (x, y) => 0.07 * Math.sin(x * 3 + k) * Math.exp(-Math.max(0, LEG - y) / 1.4),
]);

const LOW = [-6.6, 3.6, 0.13];
const HIGH = [0, 0, 0.02];
export default {
  id: 'socks',
  label: 'pair of socks',
  order: 30,
  craft: 'knit',
  closed: true,
  slots: [{ id: 'foot', label: 'leg and foot' }, { id: 'heel', label: 'cuff, heel and toe' }],
  pieces: ({ flat }) => {
    const sock = (tilt, base, k) => {
      const part = (stitch, slot, high, opts, more) => {
        const L = lay({ half: 0.5, puff: 0.35, tilt, base, ...opts });
        return flat({ stitch, slot, high, surface: L.surface, wide: L.wide, back: false, multiple: 4, ...more });
      };
      const same = (piece, rows = piece.rows) => {
        const all = piece.count(Math.floor(rows / 2));
        return { ...piece, count: () => all };
      };
      const shaped = { wedges: 2, ends: true }; // two decreases at each side
      const thin = (v) => mix(0.5, 0.14, v ** 3);
      const relief = wrinkles(k);
      return [
        same(part('rib', 1, 4.6, { top: cuff, puff: 0.15 })),
        same(part('stockinette', 0, LEG - 0.6, { top: leg, relief, turn: 0.75 })),
        part('stockinette', 1, 4.9, { top: heel, half: thin, puff: (v) => 0.35 + 0.35 * Math.sin(Math.PI * v), turn: 0.75 }, shaped),
        same(part('stockinette', 0, FOOT - 1, { top: foot, relief, turn: 0.75 })),
        part('stockinette', 1, TOE, { top: toe, half: thin, puff: (v) => 0.35 * (1 - v * v), turn: 0.75 }, shaped),
      ];
    };
    return [...sock(LOW, undefined, 0.8), ...sock(HIGH, under(LOW), 0)];
  },
  view: { az: 0.05, el: 1.22, shape: 0.92 },
};
