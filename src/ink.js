// Small color helpers that the first page needs: typed hex, contrast and ink, recent colors.
// The color wheel math stays in src/picker.js, which loads with the profile page.
import { parseHex, toHex } from './color.js';

// Typed text to #RRGGBB, or null. Takes #RGB, #RRGGBB, with or without #, any case, spaces around.
export function normalizeHex(text) {
  const rgb = parseHex(String(text ?? '').trim());
  return rgb ? toHex(rgb) : null;
}

// WCAG contrast ratio and the ink that reads best on a color: their dark ink, or cream.
const lum = (rgb) => {
  const c = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export function contrast(a, b) {
  const [x, y] = [lum(parseHex(a)), lum(parseHex(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const INK = '#2B2A33';
export const CREAM = '#FBF7F0';
export const inkOn = (hex) => (contrast(hex, INK) >= contrast(hex, CREAM) ? INK : CREAM);

// Last 5 colors, newest first, no repeats.
export function pushRecent(list, hex, max = 5) {
  const h = normalizeHex(hex);
  if (!h) return list || [];
  return [h, ...(list || []).filter((x) => x !== h)].slice(0, max);
}

// Colors for the quick picks: unique, valid, in order, at most n.
export function uniqueColors(hexes, n = 6, skip = []) {
  const seen = new Set(skip);
  const out = [];
  for (const x of hexes) {
    const h = normalizeHex(x);
    if (h && !seen.has(h)) {
      seen.add(h);
      out.push(h);
      if (out.length === n) break;
    }
  }
  return out;
}
