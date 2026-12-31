// Black and dark navy need more dye than their depth of 1% gives.
// Dharma uses 4% for black and dark navy, and 1.5 to 2% for most colors. A maker counts the dye in the pot, and
// the method takes a part of the depth, so this compares the grams in the recipe and not the depth.
import { parseHex, rgbToHsl, rgbToLab } from './color.js';

export const DEEP_G = 4; // g of dye for 100 g of yarn
const LOW_G = 3.5; // from here it is near enough
const BLACK = { l: 12, c: 12 };
const NAVY = { l: 18, from: 200, to: 250 };

// 'black', 'dark navy' or null. Charcoal, dark brown, burgundy, forest green and royal blue are not deep here.
function deepName(hex) {
  const rgb = parseHex(hex);
  const [l, a, b] = rgbToLab(rgb);
  const chroma = Math.hypot(a, b);
  if (l < BLACK.l && chroma < BLACK.c) return 'black';
  const [hue] = rgbToHsl(rgb);
  return l < NAVY.l && chroma >= BLACK.c && hue >= NAVY.from && hue <= NAVY.to ? 'dark navy' : null;
}

// rec: the recipe (src/recipe.js). Null, or { name, has: g of dye for 100 g of yarn now, depth: the depth that gives DEEP_G }.
export function deepHint(hex, { dyeG, yarnG, dosPct }) {
  const name = deepName(hex);
  const has = (100 * dyeG) / yarnG;
  if (!name || !(has > 0) || has >= LOW_G) return null;
  return { name, has, depth: Math.ceil((2 * dosPct * DEEP_G) / has - 1e-6) / 2 };
}
