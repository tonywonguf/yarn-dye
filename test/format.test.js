import { expect, test, describe } from 'bun:test';
const sp = (t) => t.replace(/\u00a0/g, ' ');
import { pct, deg, dec1, stockG, dyeG, wholeAmounts, deWords, deSentence, parseAmount, TRACE_SHARE, isTrace } from '../src/format.js';
import { EXPLAIN } from '../src/explain.js';
import { recipe } from '../src/recipe.js';

describe('number formats', () => {
  test('percent from fraction, whole numbers', () => {
    expect(pct(0.959)).toBe('96%');
    expect(pct(0.525)).toBe('53%');
    expect(pct(0)).toBe('0%');
    expect(pct(1)).toBe('100%');
  });
  test('degrees whole', () => {
    expect(deg(37.6)).toBe('38°');
    expect(deg(359.6)).toBe('0°');
  });
  test('one decimal', () => {
    expect(dec1(52.66)).toBe('52.7');
    expect(dec1(-0.04)).toBe('0.0');
    expect(dec1(3)).toBe('3.0');
  });
  test('a line of amounts breaks only at the dots', () => {
    expect(wholeAmounts('M 13.0\u00a0g · Y 14.0\u00a0g · K < 0.1 g')).toBe('M\u00a013.0\u00a0g · Y\u00a014.0\u00a0g · K\u00a0<\u00a00.1\u00a0g');
    expect(wholeAmounts('no dye')).toBe('no\u00a0dye');
    expect(wholeAmounts(undefined)).toBe('');
  });
  test('stock grams always one decimal', () => {
    expect(sp(stockG(14))).toBe('14.0 g');
    expect(sp(stockG(22.5))).toBe('22.5 g');
    expect(sp(stockG(0.5))).toBe('0.5 g');
    expect(sp(stockG(1450))).toBe('1450.0 g');
    expect(sp(stockG(0.04))).toBe('< 0.1 g');
    expect(sp(stockG(0.05))).toBe('0.1 g');
  });
  test('zero grams is shown as zero, not as a trace', () => {
    expect(sp(stockG(0))).toBe('0.0 g');
    expect(sp(dyeG(0))).toBe('0.00 g');
  });
  test('sentence band edges', () => {
    expect(deSentence(0.99)).toMatch(/^The same/);
    expect(deSentence(1)).toMatch(/^Very close/);
    expect(deSentence(2)).toMatch(/^Close/);
    expect(deSentence(5)).toMatch(/^Noticeably different/);
    expect(deSentence(4.99)).toMatch(/^Close/);
  });
  test('number and unit never split across lines', () => {
    for (const t of [stockG(14), stockG(0.01), dyeG(0.14), dyeG(0.001)]) expect(t).not.toMatch(/ /);
  });
  test('dye grams always two decimals', () => {
    expect(sp(dyeG(0.14))).toBe('0.14 g');
    expect(sp(dyeG(0.225))).toBe('0.23 g');
    expect(sp(dyeG(2))).toBe('2.00 g');
    expect(sp(dyeG(0.004))).toBe('< 0.01 g');
    expect(sp(dyeG(0.005))).toBe('0.01 g');
  });
});

describe('difference in words', () => {
  test('bands', () => {
    expect(deWords(0.4)).toBe('same to the eye');
    expect(deWords(1)).toBe('very close');
    expect(deWords(1.99)).toBe('very close');
    expect(deWords(2)).toBe('close');
    expect(deWords(4.99)).toBe('close');
    expect(deWords(5)).toBe('noticeably different');
    expect(deWords(7)).toBe('noticeably different');
    expect(deWords(10)).toBe('clearly different');
    expect(deWords(19.9)).toBe('clearly different');
    expect(deWords(20)).toBe('very different');
  });
  test('sentence is honest: 7 is not called close', () => {
    const s = deSentence(7);
    expect(s).toMatch(/noticeably different/i);
    expect(s).not.toMatch(/\bclose\b/i);
    expect(s).toMatch(/test skein/i);
    expect(deSentence(1.5)).toMatch(/^Very close/);
    expect(deSentence(3)).toMatch(/^Close/);
    expect(deSentence(25)).toMatch(/^Very different/);
    expect(deSentence(12)).toMatch(/^Clearly different/);
    expect(deSentence(0.5)).toMatch(/^The same to the eye/);
    expect(deSentence(3)).not.toMatch(/test skein first/);
  });
});

describe('amount parsing', () => {
  test('dot, comma, spaces', () => {
    expect(parseAmount('1.5')).toBe(1.5);
    expect(parseAmount('1,5')).toBe(1.5);
    expect(parseAmount(' 250 ')).toBe(250);
    expect(parseAmount('2.')).toBe(2);
  });
  test('a number above the highest one of the field is not taken', () => {
    expect([parseAmount('20', 20), parseAmount('20.01', 20), parseAmount('25', 20), parseAmount('25'), parseAmount('0', 20)]).toEqual([20, null, null, 25, null]);
  });
  test('a comma before three digits is not read as a decimal sign', () => {
    expect(['1,000', '12,500', '0,125', '1,25', '1.125'].map((v) => parseAmount(v))).toEqual([null, null, 0.125, 1.25, 1.125]);
  });
  test('rejects empty, zero, negative, junk', () => {
    for (const v of ['', ' ', '0', '-1', 'abc', '1.2.3', '1,2,3', 'Infinity', '1e999']) expect(parseAmount(v)).toBeNull();
  });
});

describe('trace amounts', () => {
  test('threshold is 5% of the pot', () => {
    expect(TRACE_SHARE).toBe(0.05);
    expect(isTrace(0.049, 1)).toBe(true);
    expect(isTrace(0.05, 1)).toBe(false);
    expect(isTrace(0, 0)).toBe(false);
  });
  test('pure red: black is a pinch in precise mode', () => {
    const r = recipe('#FA1212', { rounding: 'precise' });
    const k = r.channels.find((c) => c.role === 'black');
    expect(k).toBeTruthy();
    expect(isTrace(k.dyeG, r.dyeG)).toBe(true);
    for (const c of r.channels.filter((c) => c.role !== 'black')) expect(isTrace(c.dyeG, r.dyeG)).toBe(false);
  });
  test('coral golden has no pinch', () => {
    const r = recipe('#FF6F61');
    for (const c of r.channels) expect(isTrace(c.dyeG, r.dyeG)).toBe(false);
  });
});

describe('explainers', () => {
  const keys = ['hex', 'rgb', 'hsl', 'hsv', 'cmyk', 'lab', 'lch', 'name', 'dos', 'stock', 'yarn', 'rounding', 'de', 'conf', 'pinch'];
  test('every key has a title and 2 to 4 short sentences', () => {
    for (const k of keys) {
      const e = EXPLAIN[k];
      expect(e, k).toBeTruthy();
      expect(e.title.length).toBeGreaterThan(1);
      const sentences = e.body.join(' ').split(/(?<=[.!?])\s+/).filter(Boolean);
      expect(sentences.length, k).toBeGreaterThanOrEqual(2);
      expect(sentences.length, k).toBeLessThanOrEqual(4);
      for (const s of sentences) expect(s.split(/\s+/).length, `${k}: ${s}`).toBeLessThanOrEqual(25);
    }
  });
});
