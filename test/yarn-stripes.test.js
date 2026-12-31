// How wide a stripe gets, against five knitters who measured the yarn of one round.
// All of them knit a sock with 64 stitches in fingering yarn.
import { describe, expect, test } from 'bun:test';
import { buildItem, gaugeOf } from '../src/knit/build.js';
import { MODULES } from '../src/knit/data/index.js';
import { registry } from '../src/knit/schema.js';

const INCH = 2.54;
// round: cm of yarn for one round. color, rounds: a color with this length made so many rounds.
const MEASURED = [
  { who: 'knitter 1', round: 24 * INCH, color: 72 * INCH, rounds: 3 },
  { who: 'knitter 1, the narrow stripe', round: 24 * INCH, color: 48 * INCH, rounds: 2 },
  { who: 'knitter 2', round: 24 * INCH, color: 96 * INCH, rounds: 4 },
  { who: 'knitter 3', round: 28 * INCH, color: 112 * INCH, rounds: 4 },
  { who: 'knitter 4', round: 80, color: 1050, rounds: 13 },
  { who: 'knitter 5', round: 32.5 * INCH, color: 480 * INCH, rounds: 15 },
];
const lib = registry(MODULES);
const sock = lib.yarns.get('sock');
const STITCHES = 64;

// A tube of 64 stitches and the yarn that it takes, from the builder of the app.
function yarnOf(rounds, gauge = gaugeOf(sock)) {
  const wide = STITCHES * gauge.w;
  const h = (lib.stitches.get('stockinette').shape.h / lib.stitches.get('stockinette').shape.w) * gauge.w;
  const item = { slots: [{ id: 'main', label: 'sock' }], view: { az: 0, el: 0 }, pieces: ({ flat }) => [flat({ stitch: 'stockinette', slot: 0, wide: () => wide, high: rounds * h, surface: (u, v) => [u * wide, v * rounds * h, 0], back: false })] };
  return buildItem(item, lib.stitches, gauge).runs[0];
}

describe('stripes', () => {
  const round = yarnOf(20) / 20;
  test('one round of a sock takes as much yarn as knitters measure: in the range of all five, and 8 percent from their mean', () => {
    const all = [...new Set(MEASURED.map((m) => m.who.split(',')[0]))].map((who) => MEASURED.find((m) => m.who === who).round);
    expect(round).toBeGreaterThan(Math.min(...all));
    expect(round).toBeLessThan(Math.max(...all));
    const mean = all.reduce((a, b) => a + b) / all.length;
    expect(Math.abs(round / mean - 1)).toBeLessThan(0.08);
  });
  test.each(MEASURED)('$who: a color for $rounds rounds', ({ color, rounds, round: theirs }) => {
    // With their own measured round the number is theirs. With the estimate it is less than one round off for narrow stripes, and
    // 15 percent for wide ones.
    expect(Math.abs(color / theirs - rounds)).toBeLessThan(0.35);
    expect(Math.abs(color / round - rounds)).toBeLessThan(Math.max(1, rounds * 0.15));
  });
  test('work with fewer stitches in 10 cm takes more yarn for each stitch', () => {
    const g = gaugeOf(sock);
    expect(yarnOf(10, { ...g, w: g.w * 1.2 }) / yarnOf(10, g)).toBeCloseTo(1.2, 5);
  });
});
