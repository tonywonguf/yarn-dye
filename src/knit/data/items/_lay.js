// Knitted things that lie flat on the paper, in two layers. A piece is drawn from above: for each row, the line of
// its upper layer and of its lower layer (x to the right, y up on the page, cm). This file gives the fabric its
// round edges, its thickness and its folds, and turns it down to the table.
const PI = Math.PI;
export const mix = (a, b, t) => a + (b - a) * t;
export const at = (p, q, t) => p.map((x, i) => mix(x, q[i], t));
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// A smooth line through points.
export function curve(pts) {
  const p = (i) => (i < 0 ? at(pts[1], pts[0], 2) : i >= pts.length ? at(pts[pts.length - 2], pts[pts.length - 1], 2) : pts[i]);
  return (t) => {
    const x = Math.min(Math.max(t, 0), 1) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(x));
    const f = x - i;
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
  };
}
// A soft fold: a ridge from a to b (cm), `wide` across and `high`. It runs out at both ends.
export const fold = (a, b, wide, high) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(dx, dy);
  return (x, y) => {
    const s = ((x - a[0]) * dx + (y - a[1]) * dy) / (l * l);
    if (s < -0.3 || s > 1.3) return 0;
    const d = ((x - a[0]) * dy - (y - a[1]) * dx) / l + 0.12 * l * (s - 0.5) * (s - 0.5); // no fold is a straight line
    return high * Math.exp((-d * d) / (wide * wide)) * smooth(-0.3, 0.3, s) * smooth(1.3, 0.7, s);
  };
};
export const sum = (list) => (x, y) => list.reduce((a, f) => a + f(x, y), 0);

const num = (f, v) => (typeof f === 'function' ? f(v) : f);
const STEPS = 28;
function measure(line) {
  const p = Array.from({ length: STEPS + 1 }, (_, i) => line(i / STEPS));
  const s = [0];
  for (let i = 1; i <= STEPS; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const long = s[STEPS];
  const place = (d) => {
    const want = Math.min(Math.max(d, 0), long);
    let i = 1;
    while (i < STEPS && s[i] < want) i++;
    return at(p[i - 1], p[i], (want - s[i - 1]) / (s[i] - s[i - 1] || 1));
  };
  // The way out of the piece at its two sides.
  const out = [[p[0], p[1]], [p[STEPS], p[STEPS - 1]]].map(([a, b]) => {
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    return [(a[0] - b[0]) / l, (a[1] - b[1]) / l];
  });
  return { long, place, out };
}

// top(v), low(v): the line of a row in each layer, as a function of 0 to 1. The rows go up on the page when the
// line goes to the right. half: half the thickness at a side (cm). puff: how much higher the middle is.
// relief(x, y): folds of the upper layer. base(x, y): what lies below. turn: where the round starts (0: at the
// first side, 0.25: in the middle of the upper layer). sides(v): the ways out at the two sides, when the lines do not
// show them.
export function lay({ top, low = top, half = 0.55, puff = 0.5, relief = () => 0, base = () => 0, turn = 0, sides = null, tilt = [0, 0, 0] }) {
  const rows = new Map();
  const row = (v) => {
    if (!rows.has(v)) {
      if (rows.size > 24) rows.clear();
      const [t, l] = [measure(top(v)), measure(low(v))];
      if (sides) t.out = l.out = sides(v);
      const rho = Math.min(num(half, v), t.long * 0.32);
      const [a, b] = [t.long - 2 * rho, l.long - 2 * rho];
      rows.set(v, { t, l, rho, a, b, side: PI * rho, all: a + b + 2 * PI * rho });
    }
    return rows.get(v);
  };
  const [cos, sin] = [Math.cos(tilt[2]), Math.sin(tilt[2])];
  const down = ([x, y, z]) => {
    const [X, Y] = [x * cos - y * sin + tilt[0], x * sin + y * cos + tilt[1]];
    return [X, z + base(X, Y), -Y];
  };
  const upper = (p, d, rho, v) => {
    const e = 1 - Math.exp(-d / 2.6); // from the side to the middle
    return 2 * rho + e * (num(puff, v) + relief(p[0], p[1]));
  };
  const surface = (u, v) => {
    const { t, l, rho, a, b, side, all } = row(v);
    let s = (((((u + turn) % 1) + 1) % 1) * all + side / 2) % all; // 0: the bottom of the first side
    // The round side e (0: first, 1: second). angle: from below (-90 degrees) to above.
    const edge = (e, angle) => {
      const [p, q] = [t.place(e ? t.long - rho : rho), l.place(e ? l.long - rho : rho)];
      const w = (1 + Math.sin(angle)) / 2;
      const c = at(q, p, w);
      const o = at(l.out[e], t.out[e], w);
      return [c[0] + o[0] * rho * Math.cos(angle), c[1] + o[1] * rho * Math.cos(angle), 2 * rho * w];
    };
    if (s < side) return down(edge(0, s / rho - PI / 2));
    s -= side;
    if (s < a) {
      const p = t.place(rho + s);
      return down([p[0], p[1], upper(p, Math.min(s, a - s), rho, v)]);
    }
    s -= a;
    if (s < side) return down(edge(1, PI / 2 - s / rho));
    s -= side;
    const p = l.place(l.long - rho - s);
    return down([p[0], p[1], 0]);
  };
  return { surface, wide: (v) => row(v).all };
}
