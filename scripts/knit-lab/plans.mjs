// What to relax for each stitch: the drawn way of its yarn, the size of a cell and how hard the yarn is pulled.
// w and h: the cell in stitch widths (4.26 yarn radii). cols and rows: the patch that repeats. takes: yarn for one stitch, in
// stitch widths (measured on real swatches; the relaxation stops before it when the yarns touch).
import { crochet } from './topology.mjs';

export const UNIT = 4.26;
const TAU = Math.PI * 2;
// The knit loop: from the middle of the sinker on the left, up a leg, around the head, and down. side 1: knit, -1: purl.
const loop = (side) => (t) => {
  const a = t * TAU;
  const c = Math.cos(a);
  return [t + 0.19 * Math.sin(2 * a), 0.62 - 0.88 * c, side * Math.tanh(2 * (-Math.cos(2 * a) + 0.4 * c)) * 1.2];
};
const lifted = (f, lift) => (t) => { const [x, y, z] = f(t); return [x, y, z + lift(x)]; };
const ridge = (side) => (t) => { const a = t * TAU; const c = Math.cos(a); return [t + 0.17 * Math.sin(2 * a), 0.62 - 1.08 * c, side * -2.1 * c]; };

const wave1 = (c) => (x) => 0.95 * Math.sin((c + x) * Math.PI);
const wave = (c) => (x) => 1.1 * Math.sin(((c + x) / 4) * TAU);
// full: how much thicker the yarn looks than it is in the relaxation. Wool blooms: it fills the holes.
const knit = { full: 1.02, soft: 0.72, points: 20, takes: 4, vary: 0.14, noise: 0.35, bend: 0.05, steps: 900, tight: 1.05, pull: 0.6 };
const hook = { full: 1.1, soft: 0.72, vary: 0.04, bend: 0.04, steps: 900, tight: 1.1, pull: 0.8, loose: 1.12, level: 'cell', noise: 0.12 };
export const PLANS = {
  stockinette: { ...knit, w: 1, h: 0.72, cols: 8, rows: 8, level: 'half', flat: 0.2, curve: () => loop(1) },
  rib: { ...knit, full: 1.16, w: 0.78, h: 0.74, cols: 8, rows: 6, level: 'row', flat: 0.05, curve: (r, c) => lifted(loop(c % 4 < 2 ? 1 : -1), wave(c % 4)) },
  'rib-1x1': { ...knit, full: 1.16, w: 0.7, h: 0.74, cols: 8, rows: 6, level: 'row', flat: 0.05, curve: (r, c) => lifted(loop(c % 2 ? -1 : 1), wave1(c % 2)) },
  garter: { ...knit, w: 1.04, h: 0.52, cols: 6, rows: 8, level: 'cell', flat: 0.1, curve: (r) => ridge(r % 2 ? -1 : 1) },
  single: { ...hook, points: 34, w: 1.2, h: 0.92, full: 1.26, cols: 6, rows: 6, soft: 0.64, tight: 0.95, noise: 0.05, vary: 0.03, takes: 8.16, shift: (r) => r * 0.5 },
  'single-flat': { ...hook, points: 34, w: 1.2, h: 0.98, full: 1.22, cols: 6, rows: 4, soft: 0.64, tight: 0.95, noise: 0.05, vary: 0.05, takes: 8.16, turn: true, of: 'single' },
  'half-double': { ...hook, points: 44, w: 1.2, h: 1.62, cols: 6, rows: 4, takes: 12, turn: true },
  granny: { ...hook, points: 56, w: 1.12, h: 2.3, cols: 8, rows: 4, takes: 13, shift: (r) => (r % 2) * 2, cell: (c) => `granny${c % 4}` },
  double: { ...hook, points: 56, w: 1.2, h: 2.35, cols: 6, rows: 4, takes: 15.6, turn: true },
};
export function planOf(id) {
  const p = PLANS[id];
  const [w, h] = [p.w * UNIT, p.h * UNIT];
  let { curve, shift } = p;
  if (p.cell) {
    const all = Object.fromEntries([0, 1, 2, 3].map((c) => [c, crochet(p.cell(c), { W: w, H: h })]));
    curve = (r, c) => all[c % 4];
  }
  if (!curve) {
    const [front, back] = [false, true].map((b) => crochet(p.of || id, { W: w, H: h }, b));
    curve = (r) => (p.turn && r % 2 ? back : front);
    shift ||= (r) => (r % 2) * 0.5;
  }
  return { ...p, w, h, curve, shift, takes: () => p.takes * UNIT };
}
