// The hint for black and dark navy (src/deep.js).
import { describe, expect, test } from 'bun:test';
import { deepHint } from '../src/deep.js';
import { recipe } from '../src/recipe.js';

const at = (hex, dosPct = 1, yarnG = 100) => deepHint(hex, recipe(hex, { yarnG, dosPct, stockPct: 1, rounding: 'notebook' }));
const name = (hex) => at(hex)?.name ?? null;

describe('which colors are deep', () => {
  test('black', () => {
    for (const hex of ['#000000', '#0A0A0A', '#111111', '#1C1C1C', '#14110F']) expect(name(hex), hex).toBe('black');
  });
  test('dark navy', () => {
    for (const hex of ['#1B2A49', '#0B1F3A', '#14213D', '#000080', '#101C3A']) expect(name(hex), hex).toBe('dark navy');
  });
  test('no hint for the other dark colors', () => {
    const others = {
      charcoal: '#333333', 'dark charcoal': '#222222', 'dark brown': '#4A3B33', chocolate: '#3B2414', burgundy: '#5C1A1B',
      'forest green': '#0B3D2E', 'dark purple': '#2E1A47', 'dark teal': '#0F3B40', 'royal blue': '#27408B', denim: '#2F4A6D', slate: '#2F3E4E',
    };
    for (const [what, hex] of Object.entries(others)) expect(name(hex), what).toBeNull();
  });
  test('navy goes from hue 200 to 250: dark teal and dark violet are outside', () => {
    expect(name('#002030')).toBe('dark navy'); // hue 200
    expect(name('#00222F')).toBeNull(); // hue 197
    expect(name('#0A0E30')).toBe('dark navy'); // hue 234
    expect(name('#0A0030')).toBeNull(); // hue 252
  });
  test('no hint for normal colors', () => {
    for (const hex of ['#FF6F61', '#FFFFFF', '#5E7F5A', '#0000FF', '#808080', '#FFD700']) expect(name(hex), hex).toBeNull();
  });
});

describe('the dye in the pot', () => {
  test('black at 1% has 1 g for 100 g of yarn, and 4% gives the 4 g of the dye makers', () => {
    expect(at('#000000')).toEqual({ name: 'black', has: 1, depth: 4 });
    expect(at('#000000', 4)).toBeNull();
  });
  test('navy needs a higher depth, because the method takes a part of it', () => {
    const navy = at('#1B2A49');
    expect(navy.has).toBeCloseTo(0.55, 1);
    expect(navy.depth).toBe(7.5);
    // 4% is not enough for navy: the hint stays.
    expect(at('#1B2A49', 4).depth).toBe(7.5);
    expect(at('#1B2A49', 7.5)).toBeNull();
  });
  test('the weight of the yarn does not change the hint', () => {
    expect(at('#000000', 1, 400)).toEqual(at('#000000', 1, 100));
  });
  test('near enough from 3.5 g', () => {
    expect(at('#000000', 3.4).depth).toBe(4);
    expect(at('#000000', 3.5)).toBeNull();
  });
  test('the depth is a half percent that gives 4 g and not a full gram more, from any start', () => {
    for (const hex of ['#000000', '#1C1C1C', '#1B2A49', '#000080', '#0B1F3A', '#101C3A'])
      for (const dos of [0.1, 0.5, 1, 1.5, 2, 3]) {
        const { depth } = at(hex, dos);
        expect(depth * 2, `${hex} ${dos}`).toBe(Math.round(depth * 2));
        const got = recipe(hex, { yarnG: 100, dosPct: depth, stockPct: 1, rounding: 'notebook' }).dyeG;
        expect(got, `${hex} ${dos}`).toBeGreaterThan(3.95);
        expect(got, `${hex} ${dos}`).toBeLessThan(5);
        expect(at(hex, depth), `${hex} ${dos}`).toBeNull();
      }
  });
  test('no hint without dye in the pot', () => {
    expect(deepHint('#000000', { dyeG: 0, yarnG: 100, dosPct: 0 })).toBeNull();
  });
});
