import { expect, test } from 'bun:test';
import { moveIntoNewBin, MAX_DEPTH } from '../src/folders.js';

const entries = [
  { id: 'c1', folderId: null },
  { id: 'c2', folderId: 'f1' },
];
const folders = [{ id: 'f1', name: 'Blues', parent: null }];

test('new bin from the move sheet: makes the bin and moves the color in one step', () => {
  const r = moveIntoNewBin(folders, entries, 'c1', '  Gifts  ', 'f9');
  expect(r.bin).toEqual({ id: 'f9', name: 'Gifts', parent: null });
  expect(r.folders).toHaveLength(2);
  expect(r.entries.find((e) => e.id === 'c1').folderId).toBe('f9');
  expect(r.entries.find((e) => e.id === 'c2').folderId).toBe('f1');
  // The inputs are left alone, so Undo can put them back.
  expect(folders).toHaveLength(1);
  expect(entries[0].folderId).toBe(null);
});

test('new bin: an empty name still makes a named bin', () => {
  const r = moveIntoNewBin(folders, entries, 'c1', '', 'f9');
  expect(r.bin.name.length).toBeGreaterThan(0);
});

test('new bin inside a parent bin', () => {
  const r = moveIntoNewBin(folders, entries, 'c2', 'Light blues', 'f9', 'f1');
  expect(r.bin.parent).toBe('f1');
  expect(r.entries.find((e) => e.id === 'c2').folderId).toBe('f9');
});

test('new bin: unknown color or a parent too deep gives null', () => {
  expect(moveIntoNewBin(folders, entries, 'nope', 'Gifts', 'f9')).toBe(null);
  const deep = Array.from({ length: MAX_DEPTH }, (_, i) => ({ id: 'd' + i, name: 'd' + i, parent: i ? 'd' + (i - 1) : null }));
  expect(moveIntoNewBin(deep, entries, 'c1', 'Too deep', 'f9', 'd' + (MAX_DEPTH - 1))).toBe(null);
  expect(moveIntoNewBin(folders, entries, 'c1', 'Lost', 'f9', 'missing')).toBe(null);
});
