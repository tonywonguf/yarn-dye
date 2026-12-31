// The picks that a recipe card saved by itself (src/kept.js): which entry belongs to the open card.
import { describe, expect, test } from 'bun:test';
import { corrected, endPick, holdKept, keptEntry, pickState, savesItself, startPick } from '../src/kept.js';

const pick = (hex, canvas = {}, x = 10) => ({ hex, source: 'photo', ref: { canvas, tap: { x, y: 20 } } });
const saved = (color, entry) => {
  Object.assign(startPick(color), { id: entry.id, done: true });
  endPick(color, entry);
  return color;
};
const A = { id: 'a', hex: '#FF6F61', note: '' };

describe('the entry of the open card', () => {
  test('of a pick, and of the same pick with a link or a name', () => {
    const color = saved(pick('#FF6F61'), A);
    expect(keptEntry(color, '#FF6F61', [A])).toBe(A);
    expect(keptEntry({ ...color, of: color, linkId: 'k' }, '#FF6F61', [A])).toBe(A);
  });
  test('none: before the save, after the entry went, for the card of another color, with no color', () => {
    const color = pick('#FF6F61');
    expect(keptEntry(color, '#FF6F61', [A])).toBeNull();
    startPick(color);
    expect(keptEntry(color, '#FF6F61', [A])).toBeNull();
    saved(color, A);
    expect(keptEntry(color, '#FF6F61', [])).toBeNull();
    expect(keptEntry(color, '#000000', [A])).toBeNull();
    expect(keptEntry(null, '#FF6F61', [A])).toBeNull();
  });
  test('after a reload the history entry has its id, and the rest of its state stays', () => {
    const state = holdKept({ n: 4, jars: null }, 'a');
    expect(state).toEqual({ n: 4, jars: null, kept: 'a' });
    expect(holdKept(null, 'a')).toEqual({ kept: 'a' });
    expect(holdKept('x', 'a')).toEqual({ kept: 'a' });
    expect(keptEntry(null, '#FF6F61', [A], state)).toBe(A);
    expect(keptEntry({ hex: '#FF6F61', source: 'link' }, '#FF6F61', [A], state)).toBe(A);
    expect(keptEntry(null, '#000000', [A], state)).toBeNull(); // the address has another color now
    expect(keptEntry(null, '#FF6F61', [{ ...A, id: 'b' }], state)).toBeNull();
  });
  test('the pick of now goes before the id in the history entry', () => {
    const B = { ...A, id: 'b' };
    expect(keptEntry(saved(pick('#FF6F61'), B), '#FF6F61', [A, B], { kept: 'a' })).toBe(B);
  });
});

describe('the same photo', () => {
  test('the same color is the same pick; another color or another photo is not', () => {
    const canvas = {};
    const first = saved(pick('#FF6F61', canvas), A);
    expect(pickState(pick('#FF6F61', canvas, 99))).toBe(pickState(first));
    expect(pickState(pick('#FF6F60', canvas))).toBeNull();
    expect(pickState(pick('#FF6F61'))).toBeNull();
    expect(pickState({ hex: '#FF6F61', source: 'typed' })).toBeNull();
    expect(pickState({ hex: '#FF6F61', source: 'photo', ref: null })).toBeNull();
    expect(pickState(null)).toBeNull();
  });
  test('corrected: the same spot, and nothing in the entry changed', () => {
    const canvas = {};
    saved(pick('#F67368', canvas), A);
    const now = pick('#FF6D63', canvas);
    expect(corrected(now, [A])).toBe(A);
    expect(corrected(now, [{ ...A }])).toEqual(A); // a sync gives a new object
    expect(corrected(now, [{ ...A, note: 'hat' }])).toBeNull();
    expect(corrected(now, [])).toBeNull();
    expect(corrected(pick('#FF6D63', canvas, 11), [A])).toBeNull();
    expect(corrected({ ...now, ref: { canvas, tap: { x: 10, y: 21 } } }, [A])).toBeNull();
    expect(corrected(pick('#FF6D63'), [A])).toBeNull();
    expect(corrected({ hex: '#FF6D63', source: 'photo', ref: null }, [A])).toBeNull();
  });
  test('a save that failed leaves nothing behind', () => {
    const canvas = {};
    const color = pick('#FF6F61', canvas);
    startPick(color);
    endPick(color, undefined);
    expect(pickState(pick('#FF6F61', canvas))).toBeNull();
    endPick({ hex: '#FF6F61', ref: null }, A); // no photo: nothing to hold
  });
});

test('only the card of a new pick from a photo saves itself', () => {
  expect(savesItself(pick('#FF6F61'), null)).toBe(true);
  expect(savesItself(pick('#FF6F61'), 'sea')).toBe(false);
  expect(savesItself({ hex: '#FF6F61', source: 'typed' }, null)).toBe(false);
  expect(savesItself(null, null)).toBe(false);
});
