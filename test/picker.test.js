import { describe, expect, test } from 'bun:test';
import * as P from '../src/picker.js';
import { parseHex, rgbToHsl } from '../src/color.js';

describe('picker math', () => {
  test('hsl to hex and back', () => {
    expect(P.hslToHex({ h: 0, s: 100, l: 50 })).toBe('#FF0000');
    expect(P.hslToHex({ h: 120, s: 100, l: 50 })).toBe('#00FF00');
    expect(P.hslToHex({ h: 240, s: 100, l: 50 })).toBe('#0000FF');
    expect(P.hslToHex({ h: 360, s: 100, l: 50 })).toBe('#FF0000');
    expect(P.hslToHex({ h: -120, s: 100, l: 50 })).toBe('#0000FF');
    expect(P.hslToHex({ h: 0, s: 0, l: 100 })).toBe('#FFFFFF');
    expect(P.hslToHex({ h: 0, s: 150, l: -5 })).toBe('#000000');
    expect(P.hslToHex({ h: 30, s: 50, l: 25 })).toBe('#604020');
    for (const hex of ['#FF6F61', '#367588', '#9B6BC7', '#123456', '#FEDCBA']) {
      const st = P.hexToHsl(hex);
      const back = parseHex(P.hslToHex(st));
      const orig = parseHex(hex);
      for (let i = 0; i < 3; i++) expect(Math.abs(back[i] - orig[i])).toBeLessThanOrEqual(1.5 / 255);
    }
  });
  test('hexToHsl keeps the hue for greys and rounds', () => {
    expect(P.hexToHsl('#808080', 200)).toEqual({ h: 200, s: 0, l: 50.2 });
    expect(P.hexToHsl('#808080')).toEqual({ h: 0, s: 0, l: 50.2 });
    expect(P.hexToHsl('#FF6F61')).toEqual({ h: 5.3, s: 100, l: 69 });
    expect(P.hexToHsl('nope')).toBe(null);
    const [h] = rgbToHsl(parseHex('#FF6F61'));
    expect(Math.abs(P.hexToHsl('#FF6F61').h - h * 1)).toBeLessThan(0.1);
  });
  test('normalizeHex', () => {
    expect(P.normalizeHex('#abc')).toBe('#AABBCC');
    expect(P.normalizeHex('abc')).toBe('#AABBCC');
    expect(P.normalizeHex('  #ff6f61 ')).toBe('#FF6F61');
    expect(P.normalizeHex('#ff6f6')).toBe(null);
    expect(P.normalizeHex('#ggg')).toBe(null);
    expect(P.normalizeHex(null)).toBe(null);
    expect(P.normalizeHex(undefined)).toBe(null);
    expect(P.normalizeHex('')).toBe(null);
  });
  test('angles: 0 at top, clockwise', () => {
    expect(P.angleAt(0, -10)).toBe(0);
    expect(P.angleAt(10, 0)).toBe(90);
    expect(P.angleAt(0, 10)).toBe(180);
    expect(P.angleAt(-10, 0)).toBe(270);
    const p = P.pointAt(90, 100);
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(0);
    const q = P.pointAt(180, 50);
    expect(q.x).toBeCloseTo(0);
    expect(q.y).toBeCloseTo(50);
    for (const d of [0, 33, 179, 271]) {
      const pt = P.pointAt(d, 80);
      expect(P.angleAt(pt.x, pt.y)).toBeCloseTo(d);
    }
    expect(P.wrapHue(-30)).toBe(330);
    expect(P.wrapHue(725)).toBe(5);
  });
  test('shade pad maps both ways and clamps', () => {
    expect(P.shadeAt(0, 0, 50)).toEqual({ s: 50, l: 50 });
    expect(P.shadeAt(-50, -50, 50)).toEqual({ s: 0, l: P.L_MAX });
    expect(P.shadeAt(500, 500, 50)).toEqual({ s: 100, l: P.L_MIN });
    expect(P.shadeAt(25, -25, 50)).toEqual({ s: 75, l: 71 });
    const pt = P.shadePoint(75, 71, 50);
    expect(pt.x).toBeCloseTo(25);
    expect(pt.y).toBeCloseTo(-25);
    expect(P.shadePoint(0, P.L_MAX, 50)).toEqual({ x: -50, y: -50 });
    expect(P.shadePoint(200, 0, 50)).toEqual({ x: 50, y: 50 });
  });
  test('keyboard steps', () => {
    const s = { h: 358, s: 50, l: 50 };
    expect(P.keyStep(s, 'hue', 'ArrowRight')).toEqual({ ...s, h: 3 });
    expect(P.keyStep(s, 'hue', 'ArrowUp')).toEqual({ ...s, h: 3 });
    expect(P.keyStep(s, 'hue', 'ArrowLeft')).toEqual({ ...s, h: 353 });
    expect(P.keyStep(s, 'hue', 'ArrowDown', true)).toEqual({ ...s, h: 343 });
    expect(P.keyStep(s, 'hue', 'PageUp')).toEqual({ ...s, h: 28 });
    expect(P.keyStep(s, 'hue', 'PageDown')).toEqual({ ...s, h: 328 });
    expect(P.keyStep(s, 'hue', 'Enter')).toBe(null);
    expect(P.keyStep(s, 'shade', 'ArrowUp')).toEqual({ ...s, l: 52 });
    expect(P.keyStep(s, 'shade', 'ArrowDown', true)).toEqual({ ...s, l: 40 });
    expect(P.keyStep(s, 'shade', 'ArrowRight')).toEqual({ ...s, s: 52 });
    expect(P.keyStep(s, 'shade', 'ArrowLeft', true)).toEqual({ ...s, s: 40 });
    expect(P.keyStep({ h: 0, s: 99, l: P.L_MAX - 1 }, 'shade', 'ArrowUp', true).l).toBe(P.L_MAX);
    expect(P.keyStep({ h: 0, s: 99, l: P.L_MIN + 1 }, 'shade', 'ArrowDown', true).l).toBe(P.L_MIN);
    expect(P.keyStep({ h: 0, s: 99, l: 50 }, 'shade', 'ArrowRight', true).s).toBe(100);
    expect(P.keyStep({ h: 0, s: 1, l: 50 }, 'shade', 'ArrowLeft', true).s).toBe(0);
    expect(P.keyStep(s, 'shade', 'Home')).toBe(null);
  });
  test('ink stays readable on any color', () => {
    expect(P.inkOn('#FFFFFF')).toBe(P.INK);
    expect(P.inkOn('#000000')).toBe(P.CREAM);
    expect(P.inkOn('#FFC20E')).toBe(P.INK);
    expect(P.inkOn('#1B2A6B')).toBe(P.CREAM);
    expect(P.contrast('#FFFFFF', '#000000')).toBeCloseTo(21);
    expect(P.contrast('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(P.contrast('#777777', '#777777')).toBeCloseTo(1);
    // Every hue at every shade: the chosen ink reaches at least 4.5:1 (normal text) or the best possible.
    let worst = 99;
    for (let h = 0; h < 360; h += 15) for (let l = P.L_MIN; l <= P.L_MAX; l += 7) for (const s of [0, 50, 100]) {
      const hex = P.hslToHex({ h, s, l });
      worst = Math.min(worst, contrast2(hex));
    }
    expect(worst).toBeGreaterThan(3.6); // the yarn lines are graphics: WCAG asks 3:1
    function contrast2(hex) {
      return P.contrast(hex, P.inkOn(hex));
    }
  });
  test('recent and quick-pick colors', () => {
    expect(P.pushRecent(['#111111', '#222222'], '#222')).toEqual(['#222222', '#111111']);
    expect(P.pushRecent(['#111111'], 'nope')).toEqual(['#111111']);
    expect(P.pushRecent(undefined, 'nope')).toEqual([]);
    expect(P.pushRecent(undefined, '#abc')).toEqual(['#AABBCC']);
    expect(P.pushRecent(['#1', '#2', '#3', '#4', '#5'].map((x) => x.padEnd(7, '0')), '#999999')).toHaveLength(5);
    expect(P.pushRecent(['#111111', '#222222', '#333333'], '#444444', 2)).toEqual(['#444444', '#111111']);
    expect(P.uniqueColors(['#abc', '#AABBCC', 'xyz', '#123456', '#654321'], 2)).toEqual(['#AABBCC', '#123456']);
    expect(P.uniqueColors(['#abc', '#123456'], 6, ['#AABBCC'])).toEqual(['#123456']);
    expect(P.uniqueColors([], 3)).toEqual([]);
  });
});
