// How a hat lies on the table, seen from above: two layers, a soft edge, folds in the crown where the stitches go away,
// and a brim that pulls in. The hat is worked as a round shape (radius, height); `lying` moves each point of it.
import { fold, smooth, sum } from './_lay.js';

const TAU = Math.PI * 2;
const STEPS = 72;
const FLAT = 600; // steps of flatness that are kept
const ovals = new Map();
// A flat oval with the length 1, `flat` high from its middle. It gives the place at an equal part of its length.
function flatOval(flat) {
  const line = (W) => Array.from({ length: STEPS + 1 }, (_, i) => {
    const a = (i / STEPS) * Math.PI;
    const [s, c] = [Math.sin(a), -Math.cos(a)];
    return [W * Math.sign(s) * Math.abs(s) ** 0.86, flat * (1 + Math.sign(c) * Math.abs(c) ** (c < 0 ? 0.7 : 0.94))];
  });
  const long = (p) => p.reduce((a, b, i) => (i ? a + Math.hypot(b[0] - p[i - 1][0], b[1] - p[i - 1][1]) : 0), 0);
  let W = 1 / 4;
  for (let k = 0; k < 4; k++) W *= 1 + (1 / 2 / long(line(W)) - 1) * 1.2;
  const p = line(W);
  const s = [0];
  for (let i = 1; i <= STEPS; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  // part: 0 below, 0.5 at the side, 1 on top.
  return (part) => {
    const want = part * s[STEPS];
    let i = 1;
    while (i < STEPS && s[i] < want) i++;
    const f = (want - s[i - 1]) / (s[i] - s[i - 1] || 1);
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f];
  };
}
// The place on a flat oval of any size. All rounds of a hat share a few shapes, so a hat is made at once.
function oval(around, half, part) {
  const flat = Math.min(half / around, 0.98 / TAU);
  const k = Math.max(1, Math.round(flat * FLAT));
  if (!ovals.has(k)) ovals.set(k, flatOval(k / FLAT));
  const [x, z] = ovals.get(k)(part);
  return [x * around, (z * around * flat * FLAT) / k];
}

// half(y, r): half the thickness (cm). creases: [part of the round, start, depth]: valleys that run to the tip.
// folds: soft ridges of the upper layer. top: the height of the tip. lean: how far it falls to the side.
export function lying({ half, creases = [], folds = [], from = 12, top = 21, lean = 0, turn = 0 }) {
  const relief = sum(folds.map((f) => fold(...f)));
  const [ct, st] = [Math.cos(turn), Math.sin(turn)];
  const place = (u, r, y) => {
    const [x, z] = oval(TAU * r, half(y, r), 1 - Math.abs(u) * 2);
    const side = u < 0 ? -1 : 1;
    return [x * side, z];
  };
  return ([px, y, pz]) => {
    const r = Math.max(0.02, Math.hypot(px, pz));
    const u = Math.atan2(px, pz) / TAU; // 0: the middle of the upper layer
    const [x, z] = place(u, r, y);
    const e = 0.002;
    const [a, b] = [place(u - e, r, y), place(u + e, r, y)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const out = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    let deep = 0;
    for (const [at, start, depth, way = 0] of creases) {
      const h = smooth(start, top - 1.5, y);
      if (!h) continue;
      let d = u - at - way * (1 - h) * 0.05;
      d = (d - Math.round(d)) * TAU * r;
      const wide = Math.min(0.42 + 0.7 * (1 - h), 0.3 * r + 0.06);
      deep += Math.min(depth * h, r * 0.34) * (Math.exp((-d * d) / (wide * wide)) - 0.34 * Math.exp((-d * d) / (wide * wide * 6)));
    }
    const up = Math.max(0, out[1]);
    const h = Math.max(0, y - from) / (top - from);
    const X = x - out[0] * deep + lean * h * h;
    const Y = y;
    const Z = Math.max(0, z - out[1] * deep + relief(X, Y) * up * smooth(0, 0.35, r / 6));
    return [X * ct - Y * st, Z, -(X * st + Y * ct)];
  };
}
