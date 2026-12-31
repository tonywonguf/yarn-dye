// Cut ends of yarn that stand up from the fabric: a pompom, a fringe, a mane. Each end leans its own way and opens at its tip.
import { drawn } from '../../engine/shape.js';
import { prng } from '../../../sketch.js';

export const LONG = 8; // yarn radii
const COLS = 9;
const ROWS = 9;
const shape = drawn({
  cols: COLS, rows: ROWS, points: 7, w: 1.3, h: 1.3, free: true,
  at: (r, c) => {
    const rnd = prng(r * 31 + c * 7 + 5);
    const [x, y, dx, dy, wave] = [0.5 + (rnd() - 0.5) * 0.9, 0.5 + (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 3.4, (rnd() - 0.5) * 3.4, rnd() * 6];
    const long = LONG * (0.7 + rnd() * 0.4);
    // It is cut: thin where the knot holds it, a little open at the tip, and flat at the end.
    return { at: (t) => [x + dx * t * t + 0.22 * t * Math.sin(wave + t * 3), y + dy * t * t + 0.22 * t * Math.cos(wave + t * 4), long * t - 1], thick: (t) => 0.46 + 0.24 * t * t };
  },
});
export default { id: 'tuft', label: 'cut ends', craft: 'any', shape, uses: LONG / 4.26, deep: 0.6 };
