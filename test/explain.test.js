// The numbers in the help texts are the numbers of the method: "Depth of shade" and
// "Notebook or precise". The grid holds 35,937 colors; a run over all 16.7 million gave the same limits.
import { beforeAll, describe, expect, test } from 'bun:test';
import { EXPLAIN } from '../src/explain.js';
import { recipe } from '../src/recipe.js';

// color: a hex, or red, green and blue from 0 to 255.
const at = (color, rounding = 'notebook', yarnG = 100, dosPct = 1) => recipe(typeof color === 'string' ? color : color.map((v) => v / 255), { yarnG, dosPct, stockPct: 1, rounding });
const text = (key) => EXPLAIN[key].body.join(' ');
const grid = [];
for (let r = 0; r <= 256; r += 8) for (let g = 0; g <= 256; g += 8) for (let b = 0; b <= 256; b += 8) grid.push([r, g, b].map((v) => Math.min(v, 255)));

// The largest change of one dye between the two roundings, in g of 1% stock.
const gap = (rgb, ...pot) => {
  const [a, b] = [at(rgb, 'notebook', ...pot), at(rgb, 'precise', ...pot)];
  return Math.max(...b.channels.map((c) => Math.abs(c.stockG - (a.channels.find((x) => x.role === c.role)?.stockG ?? 0))));
};

describe('Depth of shade', () => {
  test('says what 1% gives: 1 g for black only, and 0.30 g for coral', () => {
    expect(text('dos')).toContain('Only black gets the full 1 g of dye for 100 g of yarn at 1%.');
    expect(at([0, 0, 0]).dyeG).toBe(1);
    expect(text('dos')).toContain('coral gets 0.30 g');
    expect(at('#FF6F61').dyeG.toFixed(2)).toBe('0.30');
  });
  test('less for lighter and softer colors, and never more than the full depth', () => {
    expect(at('#FFB3AB').dyeG).toBeLessThan(at('#FF6F61').dyeG);
    expect(at('#C98F88').dyeG).toBeLessThan(at('#C9392C').dyeG);
    const full = grid.filter((c) => at(c).dyeG > 0.995);
    expect(full.length).toBeGreaterThan(0);
    for (const c of full) expect(Math.max(...c), String(c)).toBeLessThan(8);
  });
});

describe('Notebook or precise', () => {
  let gaps;
  beforeAll(() => (gaps = grid.map((c) => gap(c)).sort((a, b) => a - b)));

  test('coral is 14 g and 16 g in the notebook', () => {
    expect(text('rounding')).toContain('#FF6F61 gives 14 g and 16 g');
    expect(at('#FF6F61').channels.map((c) => +c.stockG.toFixed(6)).sort((a, b) => a - b)).toEqual([14, 16]);
  });
  test('up to about 2 g of stock at 100 g and 1%, and most dyes by much less', () => {
    expect(text('rounding')).toContain('With 100 g of yarn at 1%, that changes a dye by up to about 2 g of 1% stock, and usually much less.');
    expect(gaps.at(-1)).toBeGreaterThan(1.7);
    expect(gaps.at(-1)).toBeLessThan(2.1);
    expect(gaps[gaps.length >> 1]).toBeLessThan(1);
  });
  test('more yarn or a deeper shade makes the difference larger', () => {
    expect(text('rounding')).toContain('More yarn or a deeper shade makes the difference larger.');
    expect(gap([0x31, 0xef, 0xf2])).toBeCloseTo(2.06, 1);
    for (const pot of [[400, 1], [100, 4]]) {
      const more = grid.map((c) => gap(c, ...pot)).sort((a, b) => a - b);
      expect(more.at(-1)).toBeGreaterThan(2.5 * gaps.at(-1));
      expect(more[more.length >> 1]).toBeGreaterThan(2.5 * gaps[gaps.length >> 1]);
    }
  });
});
