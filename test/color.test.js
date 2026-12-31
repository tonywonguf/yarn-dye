import { describe, expect, test } from 'bun:test';
import * as c from '../src/color.js';
import { nearestName, NAMED } from '../src/named.js';

const coral = c.parseHex('#FF6F61');

describe('parse and format', () => {
  test('parses 6 and 3 digit hex with or without #', () => {
    expect(c.parseHex('#ff6f61')).toEqual([1, 111 / 255, 97 / 255]);
    expect(c.parseHex('F00')).toEqual([1, 0, 0]);
    expect(c.parseHex(' #000000 ')).toEqual([0, 0, 0]);
  });
  test('rejects bad hex', () => {
    for (const bad of ['', '#12', '#12345', 'zzzzzz', '#1234567', null]) expect(c.parseHex(bad)).toBeNull();
  });
  test('toHex rounds and clamps', () => {
    expect(c.toHex([1, 111 / 255, 97 / 255])).toBe('#FF6F61');
    expect(c.toHex([1.2, -0.1, 0.5])).toBe('#FF0080');
    expect(c.rgb255([0.5, 1, 0])).toEqual([128, 255, 0]);
  });
  test('clamp01', () => {
    expect(c.clamp01(-1)).toBe(0);
    expect(c.clamp01(2)).toBe(1);
    expect(c.clamp01(0.3)).toBe(0.3);
  });
});

describe('conversions for #FF6F61 (color-hex.com values)', () => {
  const d = c.describe(coral);
  test('RGB, HSL, HSV', () => {
    expect(d.rgb).toEqual([255, 111, 97]);
    expect(d.hsl[0]).toBeCloseTo(5.3165, 3);
    expect(d.hsl[1]).toBeCloseTo(1, 6);
    expect(d.hsl[2]).toBeCloseTo(0.6902, 4);
    expect(d.hsv[0]).toBeCloseTo(5.3165, 3);
    expect(d.hsv[1]).toBeCloseTo(0.6196, 4);
    expect(d.hsv[2]).toBe(1);
  });
  test('CMYK', () => {
    expect(d.cmyk[0]).toBe(0);
    expect(d.cmyk[1]).toBeCloseTo(0.5647, 4);
    expect(d.cmyk[2]).toBeCloseTo(0.6196, 4);
    expect(d.cmyk[3]).toBe(0);
  });
  test('CIELAB matches color-hex.com 64.5572, 53.9126, 35.1709 within 0.02', () => {
    expect(d.lab[0]).toBeCloseTo(64.5572, 1);
    expect(Math.abs(d.lab[1] - 53.9126)).toBeLessThan(0.02);
    expect(Math.abs(d.lab[2] - 35.1709)).toBeLessThan(0.02);
  });
  test('LCh', () => {
    expect(d.lch[1]).toBeCloseTo(64.366, 2);
    expect(d.lch[2]).toBeCloseTo(33.129, 2);
  });
});

describe('edge colors', () => {
  test('black, white and grey', () => {
    expect(c.rgbToCmyk([0, 0, 0])).toEqual([0, 0, 0, 1]);
    expect(c.rgbToCmyk([1, 1, 1])).toEqual([0, 0, 0, 0]);
    expect(c.rgbToHsl([0.5, 0.5, 0.5])).toEqual([0, 0, 0.5]);
    expect(c.rgbToHsv([0, 0, 0])).toEqual([0, 0, 0]);
    expect(c.rgbToHsv([0.4, 0.4, 0.4])).toEqual([0, 0, 0.4]);
    const w = c.rgbToLab([1, 1, 1]);
    expect(w[0]).toBeCloseTo(100, 3);
    expect(Math.abs(w[1])).toBeLessThan(0.01);
    expect(c.rgbToLab([0, 0, 0])).toEqual([0, 0, 0]);
  });
  test('hue sectors', () => {
    expect(c.rgbToHsl([0, 1, 0])[0]).toBeCloseTo(120, 6);
    expect(c.rgbToHsl([0, 0, 1])[0]).toBeCloseTo(240, 6);
    expect(c.rgbToHsl([1, 0, 1])[0]).toBeCloseTo(300, 6);
    expect(c.rgbToHsl([1, 0, 0.2])[0]).toBeCloseTo(348, 6);
    expect(c.rgbToHsl([0.2, 0.4, 0.6])[1]).toBeCloseTo(0.5, 6);
    expect(c.rgbToHsl([0.8, 0.6, 0.4])[1]).toBeCloseTo(0.5, 6);
  });
  test('dark CMYK uses K', () => {
    const k = c.rgbToCmyk([0.5, 0.25, 0]);
    expect(k[3]).toBeCloseTo(0.5, 6);
    expect(k[0]).toBeCloseTo(0, 6);
    expect(k[1]).toBeCloseTo(0.5, 6);
    expect(k[2]).toBeCloseTo(1, 6);
  });
  test('linear transfer at the knee', () => {
    expect(c.srgbToLinear(0.04)).toBeCloseTo(0.04 / 12.92, 8);
    expect(c.srgbToLinear(0.5)).toBeCloseTo(0.214041, 5);
    expect(c.linearToSrgb(0.003)).toBeCloseTo(0.003 * 12.92, 8);
    expect(c.linearToSrgb(0.214041)).toBeCloseTo(0.5, 5);
  });
  test('round trips', () => {
    for (const hex of ['#FF6F61', '#123456', '#00FF7F', '#808080', '#0A0A0A']) {
      const rgb = c.parseHex(hex);
      expect(c.toHex(c.labToRgb(c.rgbToLab(rgb)))).toBe(hex);
      expect(c.toHex(c.fromLinear(c.toLinear(rgb)))).toBe(hex);
      expect(c.toHex(c.fromLinear(c.xyzToLinear(c.linearToXyz(c.toLinear(rgb)))))).toBe(hex);
    }
  });
  test('lab of a very dark color uses the linear segment', () => {
    const lab = c.rgbToLab(c.parseHex('#050505'));
    expect(lab[0]).toBeCloseTo(1.3709, 3);
    expect(c.toHex(c.labToRgb(lab))).toBe('#050505');
  });
  test('negative hue in LCh wraps', () => {
    expect(c.labToLch([50, 10, -10])[2]).toBeCloseTo(315, 6);
  });
});

describe('CIEDE2000 (Sharma, Wu, Dalal 2005 test data)', () => {
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[50, 2.5, 0], [61, -5, 29], 22.8977],
    [[50, 2.5, 0], [56, -27, -3], 31.903],
    [[50, 2.5, 0], [58, 24, 15], 19.4535],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.263],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ];
  test.each(pairs)('%p vs %p', (a, b, want) => {
    expect(c.deltaE2000(a, b)).toBeCloseTo(want, 4);
    expect(c.deltaE2000(b, a)).toBeCloseTo(want, 4);
  });
  test('identical colors give 0', () => {
    expect(c.deltaE2000([40, 10, 10], [40, 10, 10])).toBe(0);
    expect(c.deltaEHex('#ABCDEF', '#abcdef')).toBe(0);
  });
});

describe('names', () => {
  test('exact names and nearest', () => {
    expect(nearestName(coral).name).toBe('Living Coral');
    expect(nearestName(c.parseHex('#FF7F50')).name).toBe('Coral');
    expect(nearestName(c.parseHex('#FE7F50')).name).toBe('Coral');
    expect(nearestName(c.parseHex('#000001')).name).toBe('Black');
    expect(NAMED.find((n) => n.name === 'Light Goldenrod Yellow')).toBeTruthy();
  });
});

describe('more color edges (mutation gaps)', () => {
  test('hue of pure red is 0, not 360; green sector uses b - r', () => {
    expect(c.rgbToHsl([1, 0, 0])[0]).toBe(0);
    expect(c.rgbToHsv([1, 0, 0])[0]).toBe(0);
    expect(c.rgbToHsl([0.2, 0.8, 0.4])[0]).toBeCloseTo(140, 6);
    expect(c.labToLch([50, 10, 0])[2]).toBe(0);
  });
  test('CMYK of a dark blue-ish color divides each channel by 1 - K', () => {
    const k = c.rgbToCmyk([0.1, 0.25, 0.5]);
    expect(k[0]).toBeCloseTo(0.8, 6);
    expect(k[1]).toBeCloseTo(0.5, 6);
    expect(k[2]).toBeCloseTo(0, 6);
    expect(k[3]).toBeCloseTo(0.5, 6);
  });
  // Locked values from this implementation, which matches all Sharma pairs above.
  test.each([
    [[50, -20, 0], [50, -20, 5], 3.549776], // a < 0 on the hue axis
    [[50, 0, 0], [50, 10, 10], 12.800101], // one neutral color
    [[50, 10, -2], [50, 10, 3], 3.875081], // hue mean wraps down
    [[50, 10, 2], [50, -10, -5], 27.776927], // hue mean wraps up
    [[60, 30, -5], [60, 25, 8], 8.671068],
  ])('CIEDE2000 %p vs %p', (a, b, want) => {
    const d = c.deltaE2000(a, b);
    if (want !== null) expect(d).toBeCloseTo(want, 5);
    expect(c.deltaE2000(b, a)).toBeCloseTo(d, 9);
  });
});
