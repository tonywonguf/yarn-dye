// Synthetic lighting bench. Known colors are rendered under several lights by a camera with a
// fixed daylight white balance, with exposure change, sensor noise, speckle and 8-bit output,
// next to a white card (flat 88% reflectance). The app's sampler and correction then recover them.
import { deltaE2000, linearToLab, linearToSrgb, clamp01 } from '../src/color.js';
import { samplePatch, correctWithCard, estimateIlluminant, correctWithEstimate } from '../src/light.js';
import { ILLUMINANTS, cameraLinear, fitSpectrum, trueLab, WL } from './spectral.js';

export const COLORS = [
  // X-Rite ColorChecker Classic (published sRGB values)
  '#735244', '#C29682', '#627A9D', '#576C43', '#8580B1', '#67BDAA', '#D67E2C', '#505BA6',
  '#C15A63', '#5E3C6C', '#9DBC40', '#E0A32E', '#383D96', '#469449', '#AF363C', '#E7C71F',
  '#BB5695', '#0885A1', '#F3F3F2', '#C8C8C8', '#A0A0A0', '#7A7A79', '#555555', '#343434',
  // yarn colors
  '#FF6F61', '#E2725B', '#9CAF88', '#B7410E', '#367588', '#C8A2C8', '#800020', '#FFDB58',
  '#5B3A29', '#2E5E4E', '#D4A5A5', '#6B4E9B',
];

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const PATCH = 15;
// Render one flat patch to an RGBA image with noise and speckle.
export function patchImage(lin, rand, noise = 0.008, speckle = 0.03) {
  const data = new Uint8ClampedArray(PATCH * PATCH * 4);
  for (let p = 0; p < PATCH * PATCH; p++) {
    let v = lin.map((c) => {
      const gauss = Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
      return c * (1 + noise * gauss) + noise * 0.3 * gauss;
    });
    if (rand() < speckle) v = rand() < 0.5 ? [1, 1, 1] : [0, 0, 0];
    v.forEach((c, k) => (data[p * 4 + k] = Math.round(clamp01(linearToSrgb(clamp01(c))) * 255)));
    data[p * 4 + 3] = 255;
  }
  return { data, width: PATCH, height: PATCH };
}

export function runBench(seed = 7) {
  const rand = rng(seed);
  const card = WL.map(() => 0.88);
  const fitted = COLORS.map((hex) => ({ hex, ...fitSpectrum(hex) })).filter((c) => c.fitDE < 1);
  const rows = [];
  const all = [];
  const raw = [];
  const fallback = [];
  for (const [name, spd] of Object.entries(ILLUMINANTS)) {
    // Auto exposure: the brightest channel of the white card lands at 45%, 70% or 90% of full scale.
    const cardMax = Math.max(...cameraLinear(card, spd, 1));
    for (const level of [0.45, 0.7, 0.9]) {
      const exposure = level / cardMax;
      const cardLin = cameraLinear(card, spd, exposure);
      const cardSample = samplePatch(patchImage(cardLin, rand), 7, 7, 7);
      const scene = [];
      for (const c of fitted) {
        const truth = trueLab(c.refl);
        const lin = cameraLinear(c.refl, spd, exposure);
        const s = samplePatch(patchImage(lin, rand), 7, 7, 7);
        const corrected = correctWithCard(s.lin, cardSample.lin);
        const dE = deltaE2000(truth, linearToLab(corrected));
        all.push(dE);
        raw.push(deltaE2000(truth, linearToLab(s.lin.map((v) => v / exposure))));
        rows.push({ light: name, level, hex: c.hex, dE });
        scene.push({ s, truth, lin });
      }
      // Fallback: estimate the light from a scene of all colors, no card in frame.
      const W = 6 * PATCH;
      const H = Math.ceil(scene.length / 6) * PATCH;
      const data = new Uint8ClampedArray(W * H * 4);
      scene.forEach((p, idx) => {
        const img = patchImage(p.lin, rand, 0.004, 0);
        const ox = (idx % 6) * PATCH;
        const oy = Math.floor(idx / 6) * PATCH;
        for (let y = 0; y < PATCH; y++) for (let x = 0; x < PATCH; x++) for (let k = 0; k < 4; k++) data[((oy + y) * W + ox + x) * 4 + k] = img.data[(y * PATCH + x) * 4 + k];
      });
      const est = estimateIlluminant({ data, width: W, height: H }, 2);
      for (const p of scene) {
        const corr = correctWithEstimate(p.s.lin, est);
        fallback.push(deltaE2000(p.truth, linearToLab(corr)));
      }
    }
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const p95 = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
  const perLight = Object.keys(ILLUMINANTS).map((name) => {
    const d = rows.filter((r) => r.light === name).map((r) => r.dE);
    return { light: name, mean: mean(d), max: Math.max(...d) };
  });
  return {
    colors: fitted.length,
    samples: all.length,
    card: { mean: mean(all), p95: p95(all), max: Math.max(...all) },
    uncorrected: { mean: mean(raw), p95: p95(raw) },
    fallback: { mean: mean(fallback), p95: p95(fallback) },
    perLight,
  };
}
