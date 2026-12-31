// The way from the color of the prediction to the color that the wool gets in the shader. Light and shadow between the
// stitches change a color, so a flat piece would be lighter or darker than the prediction. The lab measured how much of each
// gray comes back from a piece of each stitch (data/answers.js). This file turns that around.
import { ANSWERS, GRAYS, SIZES } from './data/answers.js';

// How much more light the wool must give than the user sees, as a table: for each step of the root of the light that the user sees.
// out: the light that comes back for each gray. Between the measured points it follows a curve that has no waves.
const SIMPLE = SIZES.length / 2 - 1; // the level of the smallest stitches
const STEPS = 16;
function answerTable(out, grays = GRAYS) {
  const x = out.map(Math.sqrt);
  const y = out.map((o, i) => grays[i] / o);
  const n = x.length;
  const slope = y.slice(1).map((v, i) => (v - y[i]) / (x[i + 1] - x[i]));
  const tangent = y.map((_, i) => {
    const [a, b] = [slope[i - 1] ?? slope[0], slope[i] ?? slope[n - 2]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return Float32Array.from({ length: STEPS }, (_, k) => {
    const at = k / (STEPS - 1);
    if (at <= x[0]) return y[0];
    if (at >= x[n - 1]) return y[n - 1];
    const i = x.findIndex((v) => v > at) - 1;
    const h = x[i + 1] - x[i];
    const t = (at - x[i]) / h;
    return y[i] * (1 + 2 * t) * (1 - t) ** 2 + y[i + 1] * t * t * (3 - 2 * t) + h * t * (1 - t) * (tangent[i] * (1 - t) - tangent[i + 1] * t);
  });
}

// stitch: its id. glow: [gain, base] of the fiber: how much more light comes back than from plain merino. deep: how much of
// its own dark a stitch keeps, 0 to 1: with 1, its wool is as light as in flat fabric, and the gaps make the whole darker.
// Each table has STEPS numbers for each of the SIZES, one after the other. live: for the picture that moves, bare: the same
// without hairs, still: at rest.
export function answerOf(stitch, glow = [1, 0], deep = 0) {
  const flat = ANSWERS.stockinette;
  const a = ANSWERS[stitch] || flat;
  const table = (mode) => Float32Array.from(a[mode].flatMap((out, n) => [...answerTable(out.map((x, i) => x ** (1 - deep) * flat[mode][n][i] ** deep * glow[0] + glow[1]))]));
  return { live: table('live'), still: table('still'), bare: table('bare') };
}

// From near the user sees more light hairs and fewer deep gaps than from far away, and a small stitch is a simpler thing. So the
// answer depends on the width of the yarn in the picture (size, in pixels) and on the level of detail that is drawn (k, from
// fabric.js). bias: how much simpler than usual the stitches are now. SIZES has the least and the largest yarn of each level, the
// simplest one first. to: gets the STEPS numbers.
export function answerAt(table, size, k, bias = 0, to = new Float32Array(STEPS)) {
  const fine = Math.max(0, k - bias);
  const first = k === SIMPLE ? 0 : (SIMPLE - fine) * 2; // with a bias, the simplest one is there for more than one size
  const last = (SIMPLE - fine) * 2 + 1;
  let i = first;
  while (i < last - 1 && SIZES[i + 1] <= size) i++;
  const f = Math.min(1, Math.max(0, Math.log(size / SIZES[i]) / Math.log(SIZES[i + 1] / SIZES[i])));
  for (let n = 0; n < STEPS; n++) to[n] = table[i * STEPS + n] * (1 - f) + table[(i + 1) * STEPS + n] * f;
  return to;
}
