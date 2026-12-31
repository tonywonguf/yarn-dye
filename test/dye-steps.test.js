import { describe, expect, test } from 'bun:test';
import { DEPTHS, STEPS, bath, showDyeMethod, stepDepth, stepYarn } from '../src/dye-steps.js';

describe('the off switch of the dye method', () => {
  test('hidden by default, shown with the switch on', () => {
    expect(showDyeMethod()).toBe(false);
    globalThis.__ydDyeMethod = 'yes';
    expect(showDyeMethod()).toBe(false);
    globalThis.__ydDyeMethod = true;
    expect(showDyeMethod()).toBe(true);
    delete globalThis.__ydDyeMethod;
  });
});

describe('the bath', () => {
  test('3 liters and 3 g citric acid for 100 g of yarn (Dharma, ProChem)', () => {
    expect(bath(100)).toEqual({ water: '3\u00a0liters', acid: '3\u00a0g' });
    expect(bath(33.333)).toEqual({ water: '1\u00a0liter', acid: '1\u00a0g' });
    expect(bath(137)).toEqual({ water: '4.11\u00a0liters', acid: '4.1\u00a0g' });
    expect(bath(8)).toEqual({ water: '0.24\u00a0liters', acid: '0.2\u00a0g' });
  });
  test('the six steps: the acid goes in after the bath is hot, beside the yarn', () => {
    expect(STEPS.map((s) => [s.text, s.time || ''])).toEqual([
      ['Soak the yarn', '30 minutes'],
      ['Add the dye', ''],
      ['Heat slowly to 85\u00a0°C', '30 minutes, and never boil it'],
      ['Pour in the citric acid', 'beside the yarn, not on it'],
      ['Keep it at 85\u00a0°C', '30 minutes, up to 60 for dark colors'],
      ['Let it cool in the pot', ''],
    ]);
  });
});

describe('less and more', () => {
  test('yarn goes by 10 g and stays above 0', () => {
    expect(stepYarn(100, 1)).toBe(110);
    expect(stepYarn(100, -1)).toBe(90);
    expect(stepYarn(12.3, -1)).toBe(2.3);
    expect(stepYarn(10, -1)).toBe(10);
    expect(stepYarn(5, -1)).toBe(5);
  });
  test('depth goes along the list, also from a typed value between two steps', () => {
    expect(stepDepth(1, 1)).toBe(1.5);
    expect(stepDepth(1, -1)).toBe(0.75);
    expect(stepDepth(1.2, 1)).toBe(1.5);
    expect(stepDepth(1.2, -1)).toBe(1);
    expect(DEPTHS.every((d, i) => !i || d > DEPTHS[i - 1])).toBe(true);
  });
  test('at the ends: no lower than 0.1, and by 1 above 6', () => {
    expect(stepDepth(0.1, -1)).toBe(0.1);
    expect(stepDepth(0.05, -1)).toBe(0.05);
    expect(stepDepth(6, 1)).toBe(7);
    expect(stepDepth(7.154, 1)).toBe(8.15);
    expect(stepDepth(7, -1)).toBe(6);
    expect([stepDepth(19, 1), stepDepth(19.5, 1), stepDepth(20, 1), stepDepth(25, 1), stepDepth(25, -1)]).toEqual([20, 20, 20, 25, 6]);
  });
});
