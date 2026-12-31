// A damped spring from rest to 1, and the CSS linear() token that approximates it.
// Pure: no DOM. FEEL.md rule C2 says src/ui/tokens.css --spring-crit equals springToken(SPRING_CRIT).
// Stiffness, damping and mass are in SI-like units; time is in seconds inside the maths and in ms at the edges.

// The soft spring of FEEL.md (critically damped: damping^2 = 4 * stiffness * mass).
export const SPRING_CRIT = { stiffness: 400, damping: 40, mass: 1, duration: 460 };

// Position at time t (ms) of the spring that starts at rest at 0 and aims at 1.
export function springValue(t, { stiffness = 400, damping = 40, mass = 1 } = {}) {
  if (!(t > 0)) return 0;
  const s = t / 1000;
  const w = Math.sqrt(stiffness / mass);
  const z = damping / (2 * Math.sqrt(stiffness * mass));
  if (Math.abs(z - 1) < 1e-9) return 1 - Math.exp(-w * s) * (1 + w * s);
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s));
  }
  const wd = w * Math.sqrt(z * z - 1);
  return 1 - Math.exp(-z * w * s) * (Math.cosh(wd * s) + ((z * w) / wd) * Math.sinh(wd * s));
}

// FEEL.md C5: the first time (ms) from which the spring stays inside `tol` of 1, found on a 1 ms grid up to maxMs.
export function settleTime(spring, tol = 0.02, maxMs = 5000) {
  let last = 0;
  for (let t = 0; t <= maxMs; t++) if (Math.abs(springValue(t, spring) - 1) > tol) last = t + 1;
  return last;
}

const r3 = (n) => Math.round(n * 1000) / 1000;
const r1 = (n) => Math.round(n * 10) / 10;

// Sample points (fraction of the duration, value) so that straight lines between them stay within `err` of the spring.
// Greedy: add the point of largest error until the whole curve fits. The last point is exactly 1.
export function springPoints(spring = SPRING_CRIT, err = 0.003, grid = 2000) {
  const dur = spring.duration;
  const f = (x) => springValue(x * dur, spring);
  const pts = [[0, 0], [1, 1]];
  for (;;) {
    let worst = 0;
    let at = -1;
    let seg = 0;
    for (let i = 0; i <= grid; i++) {
      const x = i / grid;
      while (seg < pts.length - 2 && x > pts[seg + 1][0]) seg++;
      const [x0, y0] = pts[seg];
      const [x1, y1] = pts[seg + 1];
      const e = Math.abs(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) - f(x));
      if (e > worst) {
        worst = e;
        at = x;
      }
    }
    if (worst <= err) return pts;
    pts.splice(pts.findIndex((p) => p[0] > at), 0, [at, f(at)]);
  }
}

// The CSS timing function: linear(0, v1 p1%, v2 p2%, ..., 1).
export function springToken(spring = SPRING_CRIT) {
  const pts = springPoints(spring);
  const mid = pts.slice(1, -1).map(([x, y]) => `${r3(y)} ${r1(x * 100)}%`);
  return `linear(${['0', ...mid, '1'].join(', ')})`;
}

// Read the stops of a linear() string back, as [fraction, value] pairs (first 0, last 1; a missing percent is spread evenly).
export function parseLinear(token) {
  const m = /^linear\((.*)\)$/.exec(token.trim());
  if (!m) return null;
  const parts = m[1].split(',').map((p) => p.trim().split(/\s+/));
  return parts.map(([v, p], i) => [p ? parseFloat(p) / 100 : i / (parts.length - 1), parseFloat(v)]);
}

// Value of a linear() string at a fraction x of its duration.
export function linearAt(stops, x) {
  if (x <= 0) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [x0, y0] = stops[i - 1];
      const [x1, y1] = stops[i];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return stops[stops.length - 1][1];
}
