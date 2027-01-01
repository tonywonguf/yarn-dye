// The dye method.
//  1. hex -> CMYK and HSL saturation (S) and lightness (L)
//  2. normalize CMYK to shares of the total
//  3. dye load = 100% - L
//  4. strength = load x S  (black share keeps the full load, so greys still get dye)
//  5. dye grams = yarn g x DOS x strength, split by the shares; stock grams = dye g / stock %
//
// "notebook" rounding is the rule of a calculation by hand: each dye percent is cut down to a whole
// percent (C, M, Y, K, dye load, strength), and dye grams are rounded to 0.01 g for each 1 g of full dye.
// A pot with less than 1 g of full dye has a smaller step, so a test skein keeps all its dyes.
// Example: #FF6F61 has Y 61.96 -> 61 and load 30.98 -> 30, so L reads as 70.
// "precise" keeps full precision everywhere.
import { parseHex, rgbToCmyk, rgbToHsl } from './color.js';

export const ROLES = ['cyan', 'magenta', 'yellow', 'black'];
const FLOOR_EPS = 1e-9;

const floorPct = (x) => Math.floor(x + FLOOR_EPS);
const round2 = (x) => Math.round(x * 100 + FLOOR_EPS) / 100;

export function recipe(hexOrRgb, opts = {}) {
  const { yarnG = 100, dosPct = 1, stockPct = 1, rounding = 'notebook', k = null } = opts;
  const rgb = typeof hexOrRgb === 'string' ? parseHex(hexOrRgb) : hexOrRgb;
  if (!rgb) throw new Error('bad color');
  const nb = rounding === 'notebook';
  const cmykRaw = rgbToCmyk(rgb).map((v) => v * 100);
  const [, sRaw, lRaw] = rgbToHsl(rgb);
  const cmyk = nb ? cmykRaw.map(floorPct) : cmykRaw;
  const sPct = nb ? Math.round(sRaw * 100) : sRaw * 100;
  const loadPct = nb ? floorPct(100 - lRaw * 100) : 100 - lRaw * 100;
  const lPct = 100 - loadPct; // lightness as the method reads it
  const strengthPct = nb ? floorPct((loadPct * sPct) / 100) : (loadPct * sPct) / 100;
  const total = cmyk.reduce((a, b) => a + b, 0);
  const totalDyeG = (yarnG * dosPct) / 100;
  const small = Math.min(1, totalDyeG) || 1;
  const stockFactor = stockPct > 0 ? 100 / stockPct : 0;

  const channels = ROLES.map((role, i) => {
    const share = total > 0 ? cmyk[i] / total : 0;
    const pct = role === 'black' ? loadPct : strengthPct;
    // k: their factor per dye role for one yarn base (src/recipes.js), applied before the rounding.
    const f = k && typeof k[role] === 'number' ? k[role] : 1;
    let dyeG = totalDyeG * (pct / 100) * share * f;
    if (nb) dyeG = round2(dyeG / small) * small;
    return { role, value: cmyk[i], share, dyeG, stockG: dyeG * stockFactor };
  }).filter((c) => c.dyeG > 0);

  const dyeG = channels.reduce((a, c) => a + c.dyeG, 0);
  return {
    rounding,
    cmyk,
    total,
    sPct,
    lPct,
    loadPct,
    strengthPct,
    yarnG,
    dosPct,
    stockPct,
    totalDyeG,
    usedDyeG: totalDyeG * (strengthPct / 100),
    dyeG,
    stockG: dyeG * stockFactor,
    channels,
    greyAdjusted: cmyk[3] > 0 && sPct < 100,
  };
}
