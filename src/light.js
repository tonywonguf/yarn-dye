// Light correction: robust patch sampling in linear light, white-card chromatic adaptation
// (Bradford) to D65, and a no-card estimate (white patch + grey world) marked approximate.
import { D65, clamp01, linearToXyz, mul, srgbToLinear, xyzToLinear } from './color.js';

// Paper white: a white card reads as linear Y 0.90 (about L* 96) after correction.
export const CARD_Y = 0.9;

const BRADFORD = [
  [0.8951, 0.2664, -0.1614],
  [-0.7502, 1.7135, 0.0367],
  [0.0389, -0.0685, 1.0296],
];
const BRADFORD_INV = [
  [0.9869929, -0.1470543, 0.1599627],
  [0.4323053, 0.5183603, 0.0492912],
  [-0.0085287, 0.0400428, 0.9684867],
];

// 8-bit sRGB to linear lookup table.
const LUT = new Float64Array(256);
for (let i = 0; i < 256; i++) LUT[i] = srgbToLinear(i / 255);

function quantile(sorted, q) {
  const n = sorted.length;
  if (n === 0) return 0;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// img: {data: Uint8ClampedArray RGBA, width, height}. Square patch of half-size r around (cx, cy).
export function samplePatch(img, cx, cy, r) {
  const x0 = Math.max(0, Math.round(cx - r));
  const x1 = Math.min(img.width - 1, Math.round(cx + r));
  const y0 = Math.max(0, Math.round(cy - r));
  const y1 = Math.min(img.height - 1, Math.round(cy + r));
  const ch = [[], [], []];
  let clipped = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * img.width + x) * 4;
      const r8 = img.data[i];
      const g8 = img.data[i + 1];
      const b8 = img.data[i + 2];
      if (r8 >= 250 || g8 >= 250 || b8 >= 250) clipped++;
      ch[0].push(LUT[r8]);
      ch[1].push(LUT[g8]);
      ch[2].push(LUT[b8]);
    }
  }
  const n = ch[0].length;
  const sorted = ch.map((c) => Float64Array.from(c).sort());
  const lin = sorted.map((c) => quantile(c, 0.5));
  // Spread: interquartile range relative to the level (texture or mixed colors).
  // Speckle below 25% of the pixels does not move it.
  const spread = sorted
    .map((c, k) => (quantile(c, 0.75) - quantile(c, 0.25)) / Math.max(lin[k], 0.02))
    .reduce((a, b) => Math.max(a, b), 0);
  return { lin, n, clippedFrac: n ? clipped / n : 0, spread };
}

const DARK = 1e-4; // under the darkest grey of a photo: a black card must not divide by zero

// Bradford adaptation that maps the source white (XYZ) to D65 white with luminance targetY.
export function adaptationMatrix(srcWhiteXyz, targetY = CARD_Y) {
  const src = mul(BRADFORD, srcWhiteXyz);
  const dst = mul(BRADFORD, D65.map((v) => v * targetY));
  const k = dst.map((d, i) => d / Math.max(src[i], DARK));
  const scaled = BRADFORD.map((row, i) => row.map((v) => v * k[i]));
  // M = Binv * diag(k) * B
  return BRADFORD_INV.map((row) => [0, 1, 2].map((j) => row[0] * scaled[0][j] + row[1] * scaled[1][j] + row[2] * scaled[2][j]));
}

function correctLinear(lin, M) {
  return xyzToLinear(mul(M, linearToXyz(lin))).map(clamp01);
}

// Card correction: sample and card are linear RGB triples from samplePatch.
export function correctWithCard(sampleLin, cardLin) {
  const M = adaptationMatrix(linearToXyz(cardLin), CARD_Y);
  return correctLinear(sampleLin, M);
}

// No-card estimate of the light from a whole image (downsampled is fine):
// mean of the brightest unclipped, fairly neutral pixels (white patch), blended with grey world.
export function estimateIlluminant(img, step = 4) {
  const px = [];
  let sum = [0, 0, 0];
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const i = (y * img.width + x) * 4;
      const d = img.data;
      if (d[i] >= 250 || d[i + 1] >= 250 || d[i + 2] >= 250) continue;
      const v = [LUT[d[i]], LUT[d[i + 1]], LUT[d[i + 2]]];
      sum = sum.map((s, k) => s + v[k]);
      px.push(v);
    }
  }
  if (px.length === 0) return { white: [1, 1, 1], method: 'none' };
  const grey = sum.map((s) => s / px.length);
  const lum = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  px.sort((a, b) => lum(b) - lum(a));
  const top = px.slice(0, Math.max(1, Math.floor(px.length * 0.03)));
  const wp = [0, 1, 2].map((k) => top.reduce((a, v) => a + v[k], 0) / top.length);
  // Chromaticity: half white patch, half grey world. Normalize each to unit green first.
  const norm = (v) => v.map((c) => c / Math.max(v[1], 1e-6));
  const chroma = norm(wp).map((c, k) => 0.5 * c + 0.5 * norm(grey)[k]);
  // Exposure: the brightest area is taken as near white, but the gain is kept between 0.8 and 2
  // so a photo without anything white is not pushed far.
  const gain = Math.min(2, Math.max(0.8, CARD_Y / Math.max(lum(wp), 1e-6)));
  return { white: chroma, gain, method: 'white-patch+grey-world' };
}

// Fallback correction: remove the color cast and apply the bounded exposure gain.
export function correctWithEstimate(sampleLin, est) {
  const xyz = linearToXyz(est.white);
  const M = adaptationMatrix(xyz, xyz[1] * (est.gain ?? 1));
  return correctLinear(sampleLin, M);
}

// Most yarns in the light of a white card stay under this share of the card, also with the noise of a photo.
// A very bright blue, cyan or violet can pass it in one channel (#1E90FF: up to 1.5).
const OVER_CARD = 1.15;

// Confidence for the screen. Error figures come from the synthetic bench (scripts/lighting-bench.mjs).
export function confidence({ card, sample }) {
  const reasons = [];
  if (!card) {
    return { level: 'approximate', label: 'approximate · no white card', approxDE: 8, reasons: ['Tap a white card or paper in the photo for a true color.'] };
  }
  let score = 2; // 2 high, 1 medium, 0 low
  const cardY = 0.2126 * card.lin[0] + 0.7152 * card.lin[1] + 0.0722 * card.lin[2];
  if (card.clippedFrac > 0.2) {
    score -= 2;
    reasons.push('The white card is too bright. Dim the light or step back.');
  }
  if (sample?.lin && sample.lin.some((v, k) => v > card.lin[k] * OVER_CARD)) {
    score -= 2;
    reasons.push('The yarn is brighter than the card. Put the card in the same light.');
  }
  if (cardY < 0.04) {
    score -= 1;
    reasons.push('The white card is very dark. Add light.');
  }
  const cardMax = Math.max(...card.lin);
  const cardMin = Math.min(...card.lin);
  if (cardMin / Math.max(cardMax, 1e-6) < 0.25) {
    score -= 1;
    reasons.push('The card looks strongly colored. Is it white?');
  }
  if (card.spread > 0.25) {
    score -= 1;
    reasons.push('The card patch is not even. Tap the middle of the card.');
  }
  if (sample && sample.spread > 0.35) {
    score -= 1;
    reasons.push('The yarn patch mixes colors. Tap one color.');
  }
  if (sample && sample.clippedFrac > 0.2) {
    score -= 1;
    reasons.push('The yarn is too bright in the photo.');
  }
  score = Math.max(0, score);
  const level = ['low', 'medium', 'high'][score];
  const approxDE = [8, 4, 2][score];
  return { level, label: `${level} confidence · ±${approxDE} ΔE`, approxDE, reasons };
}
