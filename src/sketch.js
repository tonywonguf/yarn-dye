// Hand-drawn outlines without a library (replaces Rough.js: 27 KB less in the first load).
// Two pen strokes go around the shape. Each wobbles slowly off the true line, starts at a
// random spot and runs a little past its start, the way a pen closes a loop. Seeded, so an
// outline looks the same on every render.

export function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 2147483646) + 1;
}

export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEP = 8; // px between outline points
// px the pen may drift from the true line at roughness 1 (lower reads calmer)
const WOBBLE = 1;

// Points around a rounded box (clockwise from the top-left corner's end), with the normal at each.
export function boxPoints(w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const pts = [];
  const line = (x0, y0, x1, y1, nx, ny) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / STEP));
    for (let i = 0; i < n; i++)
      pts.push({
        x: x0 + ((x1 - x0) * i) / n,
        y: y0 + ((y1 - y0) * i) / n,
        nx,
        ny,
      });
  };
  const corner = (cx, cy, a0) => {
    const n = Math.max(1, Math.round((r * Math.PI) / 2 / STEP));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((Math.PI / 2) * i) / n;
      pts.push({
        x: cx + r * Math.cos(a),
        y: cy + r * Math.sin(a),
        nx: Math.cos(a),
        ny: Math.sin(a),
      });
    }
  };
  const L = 1;
  const R = w - 1;
  const T = 1;
  const B = h - 1;
  line(L + r, T, R - r, T, 0, -1);
  corner(R - r, T + r, -Math.PI / 2);
  line(R, T + r, R, B - r, 1, 0);
  corner(R - r, B - r, 0);
  line(R - r, B, L + r, B, 0, 1);
  corner(L + r, B - r, Math.PI / 2);
  line(L, B - r, L, T + r, -1, 0);
  corner(L + r, T + r, Math.PI);
  return pts;
}

export function ellipsePoints(w, h) {
  const rx = w / 2 - 1.5;
  const ry = h / 2 - 1.5;
  const n = Math.max(12, Math.round((Math.PI * (rx + ry)) / STEP));
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return {
      x: w / 2 + rx * Math.cos(a),
      y: h / 2 + ry * Math.sin(a),
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  });
}

const f1 = (n) => Math.round(n * 10) / 10;

// One pen stroke around the closed outline pts. wobble: px the line may drift from the shape.
export function stroke(pts, rnd, wobble) {
  const n = pts.length;
  // Slow drift: a random offset every few points, eased in between.
  const knots = Math.max(3, Math.round(n / 5));
  const off = Array.from({ length: knots + 1 }, () => (rnd() * 2 - 1) * wobble);
  off[knots] = off[0];
  const at = (i) => {
    const t = ((((i % n) + n) % n) / n) * knots;
    const k = Math.floor(t);
    const u = t - k;
    const e = u * u * (3 - 2 * u);
    return off[k] * (1 - e) + off[k + 1] * e;
  };
  const start = Math.floor(rnd() * n);
  const over = 1 + Math.floor(rnd() * 2); // run past the start a little (8 to 16 px)
  const out = [];
  for (let j = 0; j <= n + over; j++) {
    const i = (start + j) % n;
    const p = pts[i];
    const d = at(start + j) + (j > n ? (j - n) * wobble * 0.3 : 0);
    out.push([p.x + p.nx * d, p.y + p.ny * d]);
  }
  // Smooth curve through the points (quadratic segments through midpoints).
  let s = `M${f1(out[0][0])} ${f1(out[0][1])}`;
  for (let j = 1; j < out.length - 1; j++) {
    const [x, y] = out[j];
    const [x2, y2] = out[j + 1];
    s += `Q${f1(x)} ${f1(y)} ${f1((x + x2) / 2)} ${f1((y + y2) / 2)}`;
  }
  const last = out[out.length - 1];
  return s + `L${f1(last[0])} ${f1(last[1])}`;
}

// The two strokes of an outline. shape: 'box' | 'pill' | 'circle'. r: corner radius for a box.
export function sketchPaths({
  shape = "box",
  w,
  h,
  r = 14,
  seed = "x",
  roughness = 1.1,
}) {
  if (!(w >= 4 && h >= 4)) return [];
  const pts =
    shape === "circle"
      ? ellipsePoints(w, h)
      : boxPoints(w, h, shape === "pill" ? h / 2 : r);
  const rnd = prng(hashSeed(String(seed)));
  const wobble = WOBBLE * roughness;
  return [stroke(pts, rnd, wobble), stroke(pts, rnd, wobble * 0.6)];
}
