import { describe, expect, test } from 'bun:test';
import { blend, tint } from '../src/tint.js';

const PINK = '#EE0088';
const RED = '#A01848';
const LEMON = '#FFFF00';
const at = (opacity, still = false) => ({ shown: () => opacity, still });
const never = { shown: () => { throw new Error('no read of the page'); }, still: false };

describe('blend: one color over another', () => {
  test('nothing of it, half of it, all of it', () => {
    expect(blend('#000000', '#FF8001', 0)).toBe('#000000');
    expect(blend('#204060', '#406080', 0.5)).toBe('#305070');
    expect(blend('#000000', '#FF8001', 1)).toBe('#ff8001');
  });
  test('each of the three parts has its own place, with two digits', () => {
    expect(blend('#0A0B0C', '#0A0B0C', 0.3)).toBe('#0a0b0c');
    expect(blend('#FF0000', '#000000', 0.99)).toBe('#030000');
  });
});

describe('tint: the color of a part of the jar', () => {
  const first = tint(null, 'a', PINK, never);
  test('the first color is there at once', () => {
    expect(first).toEqual({ id: 'a', hex: PINK, from: PINK, n: 0 });
  });
  test('the same dye again gives the same object, and no new fade', () => {
    expect(tint(first, 'a', PINK, never)).toBe(first);
  });
  test('another dye fades in over the color that the user saw', () => {
    expect(tint(first, 'b', RED, at(1))).toEqual({ id: 'b', hex: RED, from: PINK.toLowerCase(), n: 1 });
  });
  test('a pick in the middle of a fade goes on from the color of that moment', () => {
    const second = tint(first, 'b', RED, at(1));
    const third = tint(second, 'c', LEMON, at(0.5));
    expect(third).toEqual({ id: 'c', hex: LEMON, from: blend(PINK, RED, 0.5), n: 2 });
    // Back to the color that fades out: also from where it is.
    expect(tint(third, 'b', RED, at(0)).from).toBe(blend(PINK, RED, 0.5));
  });
  test('two jars of one color: another dye, with a fade that shows nothing', () => {
    expect(tint(first, 'b', PINK, at(1))).toEqual({ id: 'b', hex: PINK, from: PINK.toLowerCase(), n: 1 });
  });
  test('the same jar with another color fades too (the user changed the swatch of their jar)', () => {
    expect(tint(first, 'a', RED, at(1))).toMatchObject({ hex: RED, from: PINK.toLowerCase(), n: 1 });
  });
  test('reduced motion: the new color is below too, so nothing fades', () => {
    expect(tint(first, 'b', RED, { ...never, still: true })).toEqual({ id: 'b', hex: RED, from: RED, n: 1 });
  });
  test('a dye that leaves the pot keeps its color, and the next one has its color at once', () => {
    const gone = tint(first, null, undefined, never);
    expect(gone).toEqual({ id: null, hex: PINK, from: PINK, n: 0 });
    expect(tint(gone, 'b', RED, never)).toEqual({ id: 'b', hex: RED, from: RED, n: 1 });
  });
  test('a part that never had a dye', () => {
    const none = tint(null, null, undefined, never);
    expect(none).toEqual({ id: null, hex: undefined, from: undefined, n: 0 });
    expect(tint(none, null, undefined, never)).toBe(none);
    expect(tint(none, 'a', PINK, never)).toMatchObject({ hex: PINK, from: PINK });
  });
});
