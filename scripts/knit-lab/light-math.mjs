// The color of a dyed thing in another light, from its color in daylight.
// 1. The smoothest reflectance curve that has this color in daylight (Burns, "least hyperbolic tangent slope squared", 2015).
// 2. The color of that curve in the other light. 3. CAT16 with a part of the adaptation (Li et al., 2017).
import { linearToLab, linearToXyz, xyzToLinear } from '../../src/color.js';

const CAT = [[0.401288, 0.650173, -0.051461], [-0.250268, 1.204414, 0.045854], [-0.002079, 0.048952, 0.953127]];
const mv = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
// Gauss with pivots. rows: n rows of n + k numbers. Returns the k right sides.
function gauss(a) {
  const n = a.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    for (let r = 0; r < n; r++) {
      if (r === i || !a[r][i]) continue;
      const f = a[r][i] / a[i][i];
      for (let c = i; c < a[r].length; c++) a[r][c] -= f * a[i][c];
    }
  }
  return a.map((r, i) => r.slice(n).map((x) => x / r[i]));
}
const invert = (m) => gauss(m.map((r, i) => [...r, ...m.map((_, k) => (k === i ? 1 : 0))]));
const BACK = invert(CAT);
export const labOf = (rgb) => linearToLab(rgb.map((x) => Math.min(1, Math.max(0, x)))); // what a screen can show

export function solve({ cmf, D65 }) {
  const weights = (spectrum) => {
    const y = spectrum.reduce((a, s, i) => a + s * cmf[1][i], 0);
    return cmf.map((c) => c.map((x, i) => (x * spectrum[i]) / y));
  };
  const day = weights(D65);
  const xyz = (w, R) => w.map((row) => row.reduce((a, x, i) => a + x * R[i], 0));
  const white = xyz(day, D65.map(() => 1));
  const full = mv(CAT, white);

  // The color on a D65 screen of a curve in a light, linear.
  function seen(R, { spectrum, adapt, level = 1, chroma = 1 }) {
    const w = weights(spectrum);
    const own = mv(CAT, xyz(w, D65.map(() => 1)));
    const cone = mv(CAT, xyz(w, R)).map((c, i) => c * (adapt * (full[i] / own[i]) + 1 - adapt));
    const v = mv(BACK, cone);
    return xyzToLinear(v.map((x, i) => level * (v[1] * white[i] + chroma * (x - v[1] * white[i]))));
  }
  const n = D65.length;
  // Newton: the least steps between neighbor values of z, with R = (tanh z + 1) / 2, and the three sums must be right.
  function curveOf(rgb) {
    const want = linearToXyz(rgb.map((x) => Math.min(0.995, Math.max(0.002, x))));
    let z = D65.map(() => Math.atanh(2 * Math.min(0.99, Math.max(0.01, want[1])) - 1));
    let l = [0, 0, 0];
    for (let step = 0; step < 60; step++) {
      const R = z.map((x) => (Math.tanh(x) + 1) / 2);
      const d1 = z.map((x) => 0.5 / Math.cosh(x) ** 2);
      const d2 = z.map((x, i) => -2 * Math.tanh(x) * d1[i]);
      const a = Array.from({ length: n + 3 }, () => new Array(n + 4).fill(0));
      for (let i = 0; i < n; i++) {
        const [lo, hi] = [i > 0, i < n - 1];
        a[i][i] = 2 * (lo + hi);
        let g = 0;
        if (lo) { a[i][i - 1] = -2; g += 2 * (z[i] - z[i - 1]); }
        if (hi) { a[i][i + 1] = -2; g += 2 * (z[i] - z[i + 1]); }
        for (let k = 0; k < 3; k++) {
          a[i][n + k] = a[n + k][i] = day[k][i] * d1[i];
          a[i][i] += l[k] * day[k][i] * d2[i];
          g += l[k] * day[k][i] * d1[i];
        }
        a[i][n + 3] = -g;
      }
      const now = xyz(day, R);
      for (let k = 0; k < 3; k++) a[n + k][n + 3] = want[k] - now[k];
      const s = gauss(a).map((r) => r[0]);
      const big = Math.max(...s.slice(0, n).map(Math.abs));
      const f = big > 1 ? 1 / big : 1;
      z = z.map((x, i) => x + f * s[i]);
      l = l.map((x, k) => x + f * s[n + k]);
      if (big < 1e-7) break;
    }
    return z.map((x) => (Math.tanh(x) + 1) / 2);
  }
  // The 3 x 3 matrix that does the same for all colors, as near as it can (a dark color counts as much as a light one). White stays right.
  function fit(colors, curves, light) {
    const want = curves.map((R) => seen(R, light));
    const w1 = seen(D65.map(() => 1), light);
    return [0, 1, 2].flatMap((k) => {
      // out_k = a r + b g + (w - a - b) b, so white is exact.
      const s = [0, 0, 0, 0, 0];
      colors.forEach((c, i) => {
        const f = 1 / (0.02 + Math.max(0, want[i][k])) ** 1.33;
        const [x, y, t] = [c[0] - c[2], c[1] - c[2], want[i][k] - w1[k] * c[2]];
        s[0] += f * x * x; s[1] += f * x * y; s[2] += f * y * y; s[3] += f * x * t; s[4] += f * y * t;
      });
      const det = s[0] * s[2] - s[1] * s[1];
      const [a, b] = [(s[3] * s[2] - s[4] * s[1]) / det, (s[4] * s[0] - s[3] * s[1]) / det];
      return [a, b, w1[k] - a - b];
    });
  }
  const apply = (m, c) => [0, 1, 2].map((r) => m[r * 3] * c[0] + m[r * 3 + 1] * c[1] + m[r * 3 + 2] * c[2]);
  return { seen, curveOf, fit, apply };
}
