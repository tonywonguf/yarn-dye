import { describe, expect, test } from 'bun:test';
import { recipe } from '../src/recipe.js';

const byRole = (r) => Object.fromEntries(r.channels.map((c) => [c.role, c]));

describe("golden: #FF6F61, 100 g, 1% DOS, 1% stock", () => {
  const r = recipe('#FF6F61');
  test('CMYK 0/56/61/0 and L 70, S 100', () => {
    expect(r.cmyk).toEqual([0, 56, 61, 0]);
    expect(r.total).toBe(117);
    expect(r.lPct).toBe(70);
    expect(r.loadPct).toBe(30);
    expect(r.sPct).toBe(100);
    expect(r.strengthPct).toBe(30);
  });
  test('shares 47.86% and 52.14%', () => {
    const c = byRole(r);
    expect(c.magenta.share * 100).toBeCloseTo(47.86, 2);
    expect(c.yellow.share * 100).toBeCloseTo(52.14, 2);
  });
  test('1.0 g total, 0.30 g used, 0.14 g magenta and 0.16 g yellow, 14 g and 16 g of stock', () => {
    expect(r.totalDyeG).toBe(1);
    expect(r.usedDyeG).toBeCloseTo(0.3, 10);
    const c = byRole(r);
    expect(c.magenta.dyeG).toBe(0.14);
    expect(c.yellow.dyeG).toBe(0.16);
    expect(c.magenta.stockG).toBeCloseTo(14, 9);
    expect(c.yellow.stockG).toBeCloseTo(16, 9);
    expect(r.channels.map((x) => x.role)).toEqual(['magenta', 'yellow']);
    expect(r.dyeG).toBeCloseTo(0.3, 10);
    expect(r.stockG).toBeCloseTo(30, 9);
  });
});

describe('precise math', () => {
  const r = recipe('#FF6F61', { rounding: 'precise' });
  test('keeps full precision', () => {
    const c = byRole(r);
    expect(r.loadPct).toBeCloseTo(30.98, 2);
    expect(r.lPct).toBeCloseTo(69.02, 2);
    expect(c.magenta.dyeG).toBeCloseTo(0.14772, 5);
    expect(c.yellow.dyeG).toBeCloseTo(0.16208, 5);
    expect(c.magenta.stockG).toBeCloseTo(14.772, 3);
  });
});

describe('options', () => {
  test('yarn weight, DOS and stock scale the grams', () => {
    const r = recipe('#FF6F61', { yarnG: 250, dosPct: 2, stockPct: 0.5 });
    const c = byRole(r);
    expect(r.totalDyeG).toBe(5);
    expect(c.magenta.dyeG).toBe(0.72);
    expect(c.yellow.dyeG).toBe(0.78);
    expect(c.magenta.stockG).toBeCloseTo(144, 6);
  });
  test('accepts an rgb triple', () => {
    expect(recipe([1, 111 / 255, 97 / 255]).channels.length).toBe(2);
  });
  test('throws on a bad color', () => {
    expect(() => recipe('nope')).toThrow('bad color');
  });
  test('zero stock gives zero stock grams, not infinity', () => {
    const r = recipe('#FF6F61', { stockPct: 0 });
    expect(r.channels[0].stockG).toBe(0);
  });
});

describe('greys, white and black', () => {
  test('white needs no dye', () => {
    const r = recipe('#FFFFFF');
    expect(r.channels).toEqual([]);
    expect(r.dyeG).toBe(0);
  });
  test('grey still gets black at the full load', () => {
    const r = recipe('#808080');
    expect(r.sPct).toBe(0);
    expect(r.channels.map((c) => c.role)).toEqual(['black']);
    expect(r.loadPct).toBe(49);
    expect(r.channels[0].dyeG).toBe(0.49);
    expect(r.greyAdjusted).toBe(true);
  });
  test('black is full black', () => {
    const r = recipe('#000000');
    expect(r.channels).toEqual([expect.objectContaining({ role: 'black', dyeG: 1, share: 1 })]);
  });
  test('dark brown mixes chroma at load x S and black at load', () => {
    const r = recipe('#5B3A29', { rounding: 'precise' });
    const c = byRole(r);
    expect(c.black.dyeG).toBeGreaterThan(0);
    const ratio = c.magenta.dyeG / c.magenta.share / (c.black.dyeG / c.black.share);
    expect(ratio).toBeCloseTo(r.sPct / 100, 6);
    expect(r.greyAdjusted).toBe(true);
  });
  test('a fully saturated color is not marked grey adjusted', () => {
    expect(recipe('#FF0000').greyAdjusted).toBe(false);
    expect(recipe('#800000').greyAdjusted).toBe(false);
  });
});

describe('notebook rounding rule', () => {
  test('floors exact whole values without float error', () => {
    // #FF0000: L 50 exactly, load 50, CMYK 0/100/100/0
    const r = recipe('#FF0000');
    expect(r.loadPct).toBe(50);
    expect(r.cmyk).toEqual([0, 100, 100, 0]);
    expect(byRole(r).magenta.dyeG).toBe(0.25);
  });
  test('saturation is rounded to a whole percent', () => {
    const r = recipe('#C08080');
    expect(Number.isInteger(r.sPct)).toBe(true);
    expect(r.sPct).toBe(Math.round(((192 - 128) / 255 / (1 - Math.abs(2 * (320 / 510) - 1))) * 100));
  });
});


describe('a small pot in the notebook', () => {
  const stock = (r) => r.channels.map((c) => [c.role, +c.stockG.toFixed(1)]);
  test('at 1% depth a test skein of 10 g gets a tenth of the recipe for 100 g', () => {
    for (const hex of ['#FF6F61', '#F3D3D6', '#6E7FD6', '#D8F1DB']) {
      const big = recipe(hex);
      const small = recipe(hex, { yarnG: 10 });
      expect(small.channels.map((c) => c.role)).toEqual(big.channels.map((c) => c.role));
      small.channels.forEach((c, i) => expect(c.dyeG).toBeCloseTo(big.channels[i].dyeG / 10, 9));
    }
    expect(stock(recipe('#FF6F61', { yarnG: 10 }))).toEqual([['magenta', 1.4], ['yellow', 1.6]]);
  });
  test('a low depth keeps its dyes too', () => {
    expect(stock(recipe('#FF6F61', { dosPct: 0.1 }))).toEqual([['magenta', 1.4], ['yellow', 1.6]]);
  });
  test('no yarn gives no dye', () => {
    expect(recipe('#FF6F61', { yarnG: 0 }).channels).toEqual([]);
  });
});

describe('grey flag edges', () => {
  test('white is not grey adjusted', () => {
    expect(recipe('#FFFFFF').greyAdjusted).toBe(false);
  });
});
