// The bath and the steps of the recipe card, and the less and more buttons of yarn and depth.
import { MAX_DOS } from './colorway.js';

// The values of Dharma, Jacquard and ProChem, for wool.
// They are not a tested method, so the card does not show them. To show them, set DYE_METHOD to
// true. Tests show the block with the global __ydDyeMethod.
const DYE_METHOD = false;
export const showDyeMethod = () => DYE_METHOD || globalThis.__ydDyeMethod === true;
const WATER_L_PER_G = 0.03; // 3 liters for 100 g
const ACID_G_PER_G = 0.03; // 3 g citric acid for 100 g
export const STEPS = [
  { text: 'Soak the yarn', time: '30 minutes' },
  { text: 'Add the dye' },
  { text: 'Heat slowly to 85\u00a0°C', time: '30 minutes, and never boil it' },
  { text: 'Pour in the citric acid', time: 'beside the yarn, not on it' },
  { text: 'Keep it at 85\u00a0°C', time: '30 minutes, up to 60 for dark colors' },
  { text: 'Let it cool in the pot' },
];

const trim = (x, places) => String(+x.toFixed(places));

export function bath(yarnG) {
  const liters = trim(yarnG * WATER_L_PER_G, 2);
  return { water: `${liters}\u00a0${liters === '1' ? 'liter' : 'liters'}`, acid: `${trim(yarnG * ACID_G_PER_G, 1)}\u00a0g` };
}

const YARN_STEP = 10;
export function stepYarn(g, dir) {
  const next = Math.round((g + dir * YARN_STEP) * 100) / 100;
  return next > 0 ? next : g;
}

// Depth of shade, in the steps that a dyer uses; above the list it goes up by 1, to MAX_DOS.
export const DEPTHS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6];
export function stepDepth(pct, dir) {
  if (dir < 0) return DEPTHS.findLast((d) => d < pct) ?? pct;
  return DEPTHS.find((d) => d > pct) ?? Math.max(pct, Math.min(MAX_DOS, Math.round((pct + 1) * 100) / 100));
}
