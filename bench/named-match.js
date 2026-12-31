// kL bench for named colors.
// The same yarn is photographed again under another light: does it still match their color (miss)?
// A neighbor yarn (a CIEDE2000 distance of 4 to 6 away, so a different color) is photographed
// with the same camera error: does it match their color by mistake (false match)?
// Counted for kL 1 and kL 2. kL 2 goes in only with fewer misses and not more false matches.
import { deltaE2000, linearToLab } from '../src/color.js';
import { samplePatch, correctWithCard } from '../src/light.js';
import { matchColor } from '../src/match.js';
import { ILLUMINANTS, cameraLinear, fitSpectrum, trueLab, WL } from './spectral.js';
import { COLORS, rng, patchImage } from './lighting.js';

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const DISTS = [4, 5, 6];

// A Lab point at standard CIEDE2000 distance `target` from `lab` along `dir` (bisection).
export function neighbor(lab, dir, target) {
  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const p = lab.map((v, k) => v + dir[k] * m);
    if (deltaE2000(lab, p) < target) lo = m;
    else hi = m;
  }
  return lab.map((v, k) => v + dir[k] * hi);
}

// One measured Lab per color and light condition (white card correction), with its error.
export function measure(seed = 7) {
  const rand = rng(seed);
  const card = WL.map(() => 0.88);
  const fitted = COLORS.map((hex) => ({ hex, ...fitSpectrum(hex) })).filter((c) => c.fitDE < 1);
  const out = fitted.map((c) => ({ hex: c.hex, truth: trueLab(c.refl), shots: [] }));
  for (const spd of Object.values(ILLUMINANTS)) {
    const cardMax = Math.max(...cameraLinear(card, spd, 1));
    for (const level of [0.45, 0.7, 0.9]) {
      const exposure = level / cardMax;
      const cardSample = samplePatch(patchImage(cameraLinear(card, spd, exposure), rand), 7, 7, 7);
      fitted.forEach((c, i) => {
        const s = samplePatch(patchImage(cameraLinear(c.refl, spd, exposure), rand), 7, 7, 7);
        out[i].shots.push(linearToLab(correctWithCard(s.lin, cardSample.lin)));
      });
    }
  }
  return out;
}

export function runNamedBench({ tol = 3, seed = 7 } = {}) {
  const data = measure(seed);
  const res = {};
  for (const kL of [1, 2]) {
    let pairs = 0;
    let misses = 0;
    let tests = 0;
    let falses = 0;
    for (const c of data) {
      const n = c.shots.length;
      for (let i = 0; i < n; i++) {
        const saved = [{ id: 'k', name: 'x', lab: c.shots[i], tol, createdAt: '' }];
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          pairs++;
          if (matchColor(c.shots[j], saved, { kL }).tier !== 'own') misses++;
          // The neighbor yarn under light j: its truth plus the camera error of light j.
          const err = c.shots[j].map((v, k) => v - c.truth[k]);
          for (const dir of DIRS) for (const dist of DISTS) {
            const nb = neighbor(c.truth, dir, dist).map((v, k) => v + err[k]);
            tests++;
            if (matchColor(nb, saved, { kL }).tier === 'own') falses++;
          }
        }
      }
    }
    res['kL' + kL] = { pairs, misses, missRate: misses / pairs, tests, falses, falseRate: falses / tests };
  }
  res.colors = data.length;
  res.pickKL2 = res.kL2.misses < res.kL1.misses && res.kL2.falses <= res.kL1.falses;
  return res;
}
