import { expect, test, describe } from 'bun:test';
import { readFileSync } from 'node:fs';
import { appCss } from './app-css.js';

// The page behind a sheet stays readable. The numbers come from the tokens.
const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');
const app = appCss;
const hex = (name) => {
  const m = css.match(new RegExp(`--${name}: #([0-9a-f]{6})`));
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};
const [, r, g, b, a] = css.match(/--scrim: rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/).map(Number);
const under = (c) => c.map((v, i) => v * (1 - a) + [r, g, b][i] * a);
const lum = (c) => {
  const [x, y, z] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};
const contrast = (c, d) => {
  const [hi, lo] = [lum(c), lum(d)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
};

describe('scrim of a sheet', () => {
  for (const text of ['ink', 'ink-2', 'warn', 'bad'])
    for (const page of ['paper', 'card'])
      test(`${text} on ${page} stays at 4.5 to 1 behind the scrim`, () => {
        expect(contrast(under(hex(text)), under(hex(page)))).toBeGreaterThanOrEqual(4.5);
      });
  test('the scrim still sets the page apart from the sheet', () => {
    expect(contrast(under(hex('paper')), hex('card'))).toBeGreaterThanOrEqual(1.5);
  });
  test('a sheet leaves at least 38 percent of the screen to the page', () => {
    expect(app).toMatch(/--sheet-max: min\(62dvh, /);
  });
});
