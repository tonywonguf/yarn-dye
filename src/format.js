// One number format per kind, used on every screen (see DESIGN.md "Numbers").
//  percents and degrees: whole numbers
//  CIELAB and LCh: one decimal
//  stock grams: one decimal; dye grams: two decimals (a kitchen scale reads 0.01 g)

export const pct = (x01) => `${Math.round(x01 * 100)}%`;
export const deg = (h) => `${Math.round(h) % 360}°`;
export const dec1 = (x) => {
  const r = Math.round(x * 10) / 10;
  return (r === 0 ? 0 : r).toFixed(1); // r === 0 is also true for -0
};
// A no-break space keeps a number and its unit on one line.
const NB = '\u00a0';
// A line of amounts ("M 13.0 g · Y 14.0 g") breaks only at the dots, never between a dye letter and its grams.
// It works on the stored text, so entries of older versions are correct too.
export const wholeAmounts = (t) => String(t || '').split(' · ').map((x) => x.replace(/ /g, NB)).join(' · ');
export const stockG = (g) => (g > 0 && g < 0.05 ? `<${NB}0.1${NB}g` : `${g.toFixed(1)}${NB}g`);
export const dyeG = (g) => (g > 0 && g < 0.005 ? `<${NB}0.01${NB}g` : `${(Math.round(g * 100 + 1e-9) / 100).toFixed(2)}${NB}g`);

// CIEDE2000 difference in words. Bands follow common use: under 1 is not visible,
// under 2 needs a close look, under 5 is a small shift, 10 and up is a different shade.
const BANDS = [
  [1, 'same to the eye'],
  [2, 'very close'],
  [5, 'close'],
  [10, 'noticeably different'],
  [20, 'clearly different'],
];
export function deWords(dE) {
  for (const [lim, w] of BANDS) if (dE < lim) return w;
  return 'very different';
}
export function deSentence(dE) {
  const w = deWords(dE);
  if (dE < 1) return 'The same to the eye as your target.';
  if (dE < 2) return 'Very close to your target.';
  if (dE < 5) return 'Close to your target, a small shift at most.';
  const cap = w[0].toUpperCase() + w.slice(1);
  return `${cap} from your target. Dye a small test skein first.`;
}

// A typed amount: accepts "1.5" and "1,5". Returns null when it is not a number above 0, and for "1,000", which can be 1 or 1000.
export function parseAmount(text, max = Infinity) {
  if (/^\s*0*[1-9]\d*,\d{3}\s*$/.test(text)) return null;
  const t = String(text).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 && n <= max ? n : null;
}

// A dye line under 5% of the dye in the pot is "a pinch": it moves the color very little.
export const TRACE_SHARE = 0.05;
export const isTrace = (g, totalG) => totalG > 0 && g / totalG < TRACE_SHARE;
