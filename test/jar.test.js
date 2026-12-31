import { describe, expect, test } from 'bun:test';
import { LEAD, jarLayers, layerHeights, leadAt } from '../src/jar.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);

describe('layer heights', () => {
  test('follow the amounts and fill the jar', () => {
    expect(layerHeights([52, 31, 14, 3], 200, 0).map((v) => Math.round(v * 1000) / 1000)).toEqual([104, 62, 28, 6]);
  });
  test('a 1 percent dye gets the smallest height, the others share the rest by amount', () => {
    const h = layerHeights([99, 1], 200, 8);
    expect(h).toEqual([192, 8]);
    const three = layerHeights([60, 39, 1], 208, 8);
    expect(three[2]).toBe(8);
    expect(three[0] / three[1]).toBeCloseTo(60 / 39, 9);
    expect(sum(three)).toBeCloseTo(208, 9);
  });
  test('a layer that falls under the smallest height only after a first cut is raised too', () => {
    const h = layerHeights([900, 45, 1, 1, 1, 1], 200, 8);
    expect(h.slice(2)).toEqual([8, 8, 8, 8]);
    expect(h[1]).toBe(8);
    expect(sum(h)).toBe(200);
  });
  test('a layer of exactly the smallest height stays', () => {
    expect(layerHeights([192, 8], 200, 8)).toEqual([192, 8]);
  });
  test('one dye fills the jar, no dye gives no layer', () => {
    expect(layerHeights([3], 100, 8)).toEqual([100]);
    expect(layerHeights([], 100, 8)).toEqual([]);
  });
  test('a jar too low for the smallest heights, or amounts of 0, give equal layers', () => {
    expect(layerHeights([9, 1, 1, 1], 20, 8)).toEqual([5, 5, 5, 5]);
    expect(layerHeights([9, 1], 16, 8)).toEqual([8, 8]);
    expect(layerHeights([0, 0], 100, 8)).toEqual([50, 50]);
  });
});

const JAR = { top: 24, bottom: 224, min: 8 };

describe('layers of the liquid', () => {
  test('each layer starts where the one above ends, and its line starts in its middle', () => {
    expect(jarLayers([75, 25], JAR)).toEqual([
      { y: 24, h: 150, at: 99 },
      { y: 174, h: 50, at: 199 },
    ]);
  });
  test('the first layer starts at the same height for 1 to 4 dyes, and the last one ends at the bottom', () => {
    for (const amounts of [[3], [14, 15], [2, 4, 31], [1, 99, 5, 0.01]]) {
      const l = jarLayers(amounts, JAR);
      expect(l[0].y).toBe(24);
      expect(l.at(-1).y + l.at(-1).h).toBeCloseTo(224, 0);
    }
  });
  test('the height of a layer is its share of the grams, and twice the grams give the same jar', () => {
    const l = jarLayers([10, 30, 20, 40], JAR);
    expect(l.map((x) => x.h)).toEqual([20, 60, 40, 80]);
    expect(jarLayers([20, 60, 40, 80], JAR)).toEqual(l);
  });
  test('a dye that is not in the pot hides just under the border of the next one', () => {
    expect(jarLayers([0, 75, 0, 25], JAR)).toEqual([
      { y: 28, h: 0, at: 24 },
      { y: 24, h: 150, at: 99 },
      { y: 178, h: 0, at: 174 },
      { y: 174, h: 50, at: 199 },
    ]);
    // The last dye is not in the pot: its border is under the glass.
    expect(jarLayers([5, 0], JAR)[1]).toEqual({ y: 228, h: 0, at: 224 });
  });
  test('numbers have one decimal', () => {
    expect(jarLayers([1, 2], { top: 0, bottom: 100, min: 8 })).toEqual([
      { y: 0, h: 33.3, at: 16.7 },
      { y: 33.3, h: 66.7, at: 66.7 },
    ]);
  });
});

// The y of a line at one place of its way: the four y points of the curve, made higher and moved by its transform.
const curve = (transform) => {
  const [, y0, , c0, , c1, , y1] = LEAD.match(/-?[\d.]+/g).map(Number);
  const [, dy, , high] = transform.match(/-?[\d.]+/g).map(Number);
  return (t) => dy + high * ((1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * c0 + 3 * (1 - t) * t ** 2 * c1 + t ** 3 * y1);
};

describe('lines', () => {
  test('a line goes from the layer to the dot', () => {
    expect(leadAt(50, 10, 78, 90.04)).toBe('translate(50px, 10px) scale(28, 80)');
    expect(leadAt(50.26, 90, 78, 10)).toBe('translate(50.3px, 90px) scale(27.7, -80)');
    const y = curve(leadAt(50, 10, 78, 90));
    expect([y(0), y(0.5), y(1)]).toEqual([10, 50, 90]);
  });
  test('it is flat at its two ends', () => {
    const y = curve(leadAt(0, 0, 28, 100));
    expect(y(0.02)).toBeLessThan(0.5);
    expect(y(0.98)).toBeGreaterThan(99.5);
  });
  test('a line with no height is still drawn', () => {
    expect(leadAt(50, 40, 78, 40.04)).toBe('translate(50px, 40px) scale(28, 0.1)');
  });
  test('lines never cross, for 1 to 6 dyes of any amount', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    for (let run = 0; run < 400; run++) {
      const n = 1 + Math.floor(rnd() * 6);
      const amounts = Array.from({ length: n }, () => (rnd() < 0.3 ? 0.01 : rnd() * 100 + 0.01));
      let y = 0;
      const centers = amounts.map(() => (y += 50 + rnd() * 80) - 25);
      const lines = jarLayers(amounts, JAR).map((l, i) => curve(leadAt(50, l.at, 78, centers[i])));
      for (let i = 1; i < n; i++) for (let t = 0; t <= 1; t += 0.05) expect(lines[i](t)).toBeGreaterThan(lines[i - 1](t));
    }
  });
});
