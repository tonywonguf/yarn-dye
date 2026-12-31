// Spectral rendering for the synthetic lighting bench (test code, not shipped).
// CIE 1931 observer: Wyman, Sloan, Shirley (2013) multi-lobe fit.
// Reflectances: Jakob and Hanika (2019) sigmoid-polynomial spectra fitted to each sRGB color.
import { D65, linearToXyz, mul, rgbToLab, xyzToLab, deltaE2000, parseHex } from '../src/color.js';
import { adaptationMatrix } from '../src/light.js';

export const WL = Array.from({ length: 36 }, (_, i) => 380 + i * 10);

const g = (x, mu, s1, s2) => Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);
export const CMF = WL.map((l) => [
  1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
  0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
  1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8),
]);

export function planck(T) {
  return WL.map((l) => {
    const m = l * 1e-9;
    return 1 / (m ** 5 * (Math.exp(1.4388e-2 / (m * T)) - 1));
  });
}

const peak = (mu, w) => WL.map((l) => Math.exp(-0.5 * ((l - mu) / w) ** 2));
const add = (...spds) => WL.map((_, i) => spds.reduce((a, [s, k]) => a + s[i] * k, 0));
const norm = (spd) => {
  const m = Math.max(...spd);
  return spd.map((v) => v / m);
};

export const ILLUMINANTS = {
  'warm bulb 2700K': norm(planck(2700)),
  'halogen 3200K': norm(planck(3200)),
  'neutral 4000K': norm(planck(4000)),
  'sun 5000K': norm(planck(5000)),
  'shade 8000K': norm(planck(8000)),
  'tri-band fluorescent': norm(add([norm(planck(4000)), 0.25], [peak(435, 6), 0.5], [peak(545, 7), 1], [peak(610, 8), 0.9])),
  'cool white LED': norm(add([peak(450, 10), 1], [peak(565, 55), 0.75])),
};
export const REFERENCE = norm(planck(6504));

export function spectrumXyz(refl, spd) {
  const xyz = [0, 0, 0];
  let yw = 0;
  for (let i = 0; i < WL.length; i++) {
    for (let k = 0; k < 3; k++) xyz[k] += refl[i] * spd[i] * CMF[i][k];
    yw += spd[i] * CMF[i][1];
  }
  return xyz.map((v) => v / yw); // white of this light has Y = 1
}

const sig = (z) => 0.5 + z / (2 * Math.sqrt(1 + z * z));
export const reflectance = (c) => WL.map((l) => {
  const x = (l - 380) / 350;
  return sig(c[0] * x * x + c[1] * x + c[2]);
});

const ONES = WL.map(() => 1);
const REF_TO_D65 = adaptationMatrix(spectrumXyz(ONES, REFERENCE), 1);

// The "true" color of a reflectance: seen under the reference daylight, adapted to D65.
export const trueLab = (refl) => xyzToLab(mul(REF_TO_D65, spectrumXyz(refl, REFERENCE)));

// Fit sigmoid coefficients so trueLab matches the sRGB color. Levenberg-Marquardt.
export function fitSpectrum(hex) {
  const target = rgbToLab(parseHex(hex));
  let c = [0, 0, 0];
  let lambda = 1e-2;
  const resid = (cc) => {
    const l = trueLab(reflectance(cc));
    return [l[0] - target[0], l[1] - target[1], l[2] - target[2]];
  };
  let r = resid(c);
  let err = r.reduce((a, v) => a + v * v, 0);
  for (let it = 0; it < 300 && err > 1e-6; it++) {
    const J = [0, 1, 2].map((j) => {
      const h = 1e-4;
      const cc = c.slice();
      cc[j] += h;
      const rr = resid(cc);
      return rr.map((v, k) => (v - r[k]) / h);
    }); // J[j][k] = d r_k / d c_j
    const A = [0, 1, 2].map((i) => [0, 1, 2].map((j) => J[i].reduce((a, v, k) => a + v * J[j][k], 0) + (i === j ? lambda * (1 + J[i].reduce((a, v) => a + v * v, 0)) : 0)));
    const b = [0, 1, 2].map((i) => -J[i].reduce((a, v, k) => a + v * r[k], 0));
    const d = solve3(A, b);
    const cn = c.map((v, i) => v + d[i]);
    const rn = resid(cn);
    const en = rn.reduce((a, v) => a + v * v, 0);
    if (en < err) {
      c = cn;
      r = rn;
      err = en;
      lambda = Math.max(lambda / 3, 1e-7);
    } else lambda *= 4;
  }
  const refl = reflectance(c);
  return { refl, fitDE: deltaE2000(trueLab(refl), target) };
}

function solve3(A, b) {
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A);
  return [0, 1, 2].map((i) => det(A.map((row, r) => row.map((v, cIdx) => (cIdx === i ? b[r] : v)))) / D);
}

// Camera: sees XYZ through a fixed daylight white balance (no auto white balance), gives linear sRGB.
export function cameraLinear(refl, spd, exposure) {
  const xyz = spectrumXyz(refl, spd).map((v) => v * exposure);
  return mul(
    [
      [3.2404542, -1.5371385, -0.4985314],
      [-0.969266, 1.8760108, 0.041556],
      [0.0556434, -0.2040259, 1.0572252],
    ],
    xyz,
  );
}

export { D65, linearToXyz };
