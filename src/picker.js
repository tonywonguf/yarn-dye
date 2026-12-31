// Math for the yarn-ball color picker. Pure functions, no DOM.
// State: { h: 0..360, s: 0..100, l: 0..100 } in HSL (the space the hue ring shows).
import { parseHex, toHex, rgbToHsl } from './color.js';

export const L_MIN = 8;
export const L_MAX = 92;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const wrapHue = (h) => ((h % 360) + 360) % 360;

export function hslToRgb(h, s, l) {
  const S = s / 100;
  const L = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
export const hslToHex = ({ h, s, l }) => toHex(hslToRgb(wrapHue(h), clamp(s, 0, 100), clamp(l, 0, 100)));

// Hex to picker state. A grey keeps the hue it had, so the bead does not jump to red.
export function hexToHsl(hex, prevHue = 0) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [h, s, l] = rgbToHsl(rgb);
  return { h: s === 0 ? prevHue : Math.round(h * 10) / 10, s: Math.round(s * 1000) / 10, l: Math.round(l * 1000) / 10 };
}

// Angle on the ring (0 = top, clockwise) from a point relative to the center.
export function angleAt(dx, dy) {
  return wrapHue((Math.atan2(dx, -dy) * 180) / Math.PI);
}
// Point on a circle of radius r for an angle (0 = top, clockwise).
export function pointAt(deg, r) {
  const a = (deg * Math.PI) / 180;
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
}

// Shade pad on the ball: left soft, right bright (saturation); up lighter, down deeper (lightness).
export function shadeAt(dx, dy, r) {
  const fx = clamp(dx / r, -1, 1);
  const fy = clamp(dy / r, -1, 1);
  return { s: Math.round(((fx + 1) / 2) * 100), l: Math.round(L_MAX - ((fy + 1) / 2) * (L_MAX - L_MIN)) };
}
export function shadePoint(s, l, r) {
  return { x: (clamp(s, 0, 100) / 50 - 1) * r, y: ((L_MAX - clamp(l, L_MIN, L_MAX)) / (L_MAX - L_MIN)) * 2 * r - r };
}

// Keyboard: arrows on the ring turn the hue, on the ball change the shade. Shift takes big steps.
export function keyStep(state, target, key, big = false) {
  const n = big ? 10 : 2;
  if (target === 'hue') {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 6, PageDown: -6 }[key];
    if (d === undefined) return null;
    return { ...state, h: wrapHue(Math.round(state.h) + d * (big ? 15 : 5)) };
  }
  if (key === 'ArrowUp') return { ...state, l: clamp(state.l + n, L_MIN, L_MAX) };
  if (key === 'ArrowDown') return { ...state, l: clamp(state.l - n, L_MIN, L_MAX) };
  if (key === 'ArrowRight') return { ...state, s: clamp(state.s + n, 0, 100) };
  if (key === 'ArrowLeft') return { ...state, s: clamp(state.s - n, 0, 100) };
  return null;
}

// Shared with the first page: normalizeHex, contrast, inks, recent colors (src/ink.js).
export { normalizeHex, contrast, INK, CREAM, inkOn, pushRecent, uniqueColors } from './ink.js';
