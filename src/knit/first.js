// The first picture of an item: a small gray picture that comes with the app (public/knit), in the colors of their yarn. It shows
// in the frame after their tap, and the engine starts behind it. The picture has three parts, one over the other: how light the
// first yarn is at each place, the same for the second one, and what is left: paper, shadow, eyes.
import { linearToSrgb, srgbToLinear } from '../color.js';
import { tone, untone } from './engine/tone.js';
import SIZES from './data/first.js';

export const SIDE = 256; // of one part
const FULL = 2; // the light of a white dot in the first two parts

const LIGHT = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const CODES = 1024;
const CODE = Uint8ClampedArray.from({ length: CODES + 1 }, (_, i) => Math.round(linearToSrgb(i / CODES) * 255));
// The paper in a shadow gets warmer, not only darker, as in the engine: the shadow takes light away before the tone curve.
function washOf(paper) {
  const [bare] = untone([paper[1]]);
  const light = LIGHT.map((z) => untone([paper[1] * z])[0] / bare);
  return untone(paper).map((c) => light.map((m) => tone([c * m])[0]));
}

// gray: the pixels of the picture (RGBA). colors: the linear color of each yarn. paper: of the paper. It gives the pixels of a
// square with SIDE.
export function tint(gray, colors, paper) {
  const n = SIDE * SIDE;
  const out = new Uint8ClampedArray(n * 4);
  const [a, b] = [colors[0], colors[1] || colors[0]];
  const wash = washOf(paper);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [LIGHT[gray[i * 4]] * FULL, LIGHT[gray[(i + n) * 4]] * FULL, gray[(i + n * 2) * 4]];
    for (let k = 0; k < 3; k++) out[i * 4 + k] = CODE[Math.min(CODES, Math.round((a[k] * x + b[k] * y + wash[k][z]) * CODES))];
    out[i * 4 + 3] = 255;
  }
  return out;
}

// Where the square goes in a picture of w x h, so the item is as large and at the same place as the engine draws it.
// The camera leaves the same margin on the side that is full (engine/camera.js, fitCamera).
export function boxOf(item, w, h) {
  const [fx, fy] = SIZES[item] || [1, 1];
  const side = Math.min(w / fx, h / fy);
  return { x: (w - side) / 2, y: (h - side) / 2, side };
}
