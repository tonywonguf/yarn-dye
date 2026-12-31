// Undo of one change (src/undo.js).
import { expect, test, describe } from 'bun:test';
import { revert } from '../src/undo.js';

const it = (id, x = {}) => ({ id, name: id, note: '', ...x });
const ids = (l) => l.map((x) => x.id).join('');

describe('revert', () => {
  test('nothing else changed: the list is as before', () => {
    const before = [it('a'), it('b'), it('c')];
    for (const after of [[it('a'), it('c')], [it('b'), it('c')], [it('a'), it('b')], [it('n'), ...before], [it('a'), it('b', { note: 'x' }), it('c')], []])
      expect(revert(after, before, after)).toEqual(before);
  });
  test('an item that came from a second phone stays, after a delete, an add and an edit', () => {
    const before = [it('a'), it('b')];
    const other = it('o');
    expect(ids(revert([other, it('b')], before, [it('b')]))).toBe('aob');
    expect(ids(revert([other, it('n'), it('a'), it('b')], before, [it('n'), it('a'), it('b')]))).toBe('oab');
    const edited = [it('a', { note: 'x' }), it('b')];
    expect(revert([...edited, other], before, edited)).toEqual([it('a'), it('b'), other]);
  });
  test('an item that a second phone deleted in the meantime does not come back when the change did not touch it', () => {
    const before = [it('a'), it('b'), it('c')];
    expect(ids(revert([it('b')], before, [it('b'), it('c')]))).toBe('ab');
  });
  test('an edited item that was edited again: only the fields of the change go back', () => {
    const before = [it('a', { folderId: null, note: 'old' })];
    const after = [it('a', { folderId: 'f1', note: 'old' })];
    expect(revert([it('a', { folderId: 'f1', note: 'new' })], before, after)).toEqual([it('a', { folderId: null, note: 'new' })]);
    // the same field was changed again: the newer value stays
    expect(revert([it('a', { folderId: 'f2', note: 'new' })], before, after)).toEqual([it('a', { folderId: 'f2', note: 'new' })]);
  });
  test('a field that the change added goes away, a field that it removed comes back', () => {
    const before = [it('a', { mix: 1 })];
    const after = [it('a', { style: 's' })];
    const now = [it('a', { style: 's', note: 'n' })];
    const r = revert(now, before, after)[0];
    expect(r).toEqual(it('a', { mix: 1, note: 'n' }));
    expect('style' in r).toBe(false);
  });
  test('removed items come back in their old order, also next to each other and at the start', () => {
    const before = ['a', 'b', 'c', 'd', 'e'].map((x) => it(x));
    expect(ids(revert([it('c')], before, [it('c')]))).toBe('abcde');
    expect(ids(revert([it('e'), it('c')], before, [it('c'), it('e')]))).toBe('abecd');
    expect(ids(revert([], before, []))).toBe('abcde');
  });
  test('a removed item comes back after the nearest old neighbor that is still there', () => {
    const before = [it('a'), it('b'), it('c')];
    expect(ids(revert([it('a'), it('o')], before, [it('a'), it('b')]))).toBe('aco'); // b was deleted on a second phone
  });
  test('an item that is already back is not doubled; the inputs do not change', () => {
    const before = [it('a'), it('b')];
    const after = [it('b')];
    const now = [it('a', { note: 'again' }), it('b')];
    const copy = JSON.stringify([now, before, after]);
    expect(revert(now, before, after)).toEqual(now);
    expect(JSON.stringify([now, before, after])).toBe(copy);
  });
});
