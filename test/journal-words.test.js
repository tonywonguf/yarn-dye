import { test, expect } from 'bun:test';
import { colorCount, journalSub, isSynced, EMPTY_HINT, BIN_HINT } from '../src/journal-words.js';

test('color count: one and many', () => {
  expect(colorCount(0)).toBe('0 colors');
  expect(colorCount(1)).toBe('1 color');
  expect(colorCount(2)).toBe('2 colors');
  expect(colorCount(4)).toBe('4 colors');
});

test('count line: synced only when signed in with sync on', () => {
  expect(journalSub(4, true)).toBe('4 colors · saved and synced');
  expect(journalSub(4, false)).toBe('4 colors · saved on this phone');
  expect(journalSub(1, false)).toBe('1 color · saved on this phone');
});

test('isSynced: only signed in, sync on, a sync completed and the last try did not fail', () => {
  const done = { busy: false, last: 1700000000000, error: false };
  expect(isSynced({ id: 'u' }, { syncOn: true }, done)).toBe(true);
  expect(isSynced({ id: 'u' }, { syncOn: true }, { ...done, busy: true })).toBe(true); // no change of words while it syncs
  expect(isSynced(null, { syncOn: true }, done)).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: false }, done)).toBe(false);
  expect(isSynced({ id: 'u' }, {}, done)).toBe(false);
  expect(isSynced({ id: 'u' }, null, done)).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: 'yes' }, done)).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: true }, { ...done, last: 0 })).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: true }, { ...done, error: 'offline' })).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: true }, { ...done, error: 'busy' })).toBe(false);
  expect(isSynced({ id: 'u' }, { syncOn: true })).toBe(false);
});

test('hints name what the user sees', () => {
  expect(EMPTY_HINT).toContain('Get the recipe');
  expect(EMPTY_HINT).not.toContain('bookmark');
  expect(BIN_HINT).toBe('A bin keeps colors together: for a project, a season, or the colors of one skein.');
});
