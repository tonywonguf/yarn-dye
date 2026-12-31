// Bin count, source entry, the copy, and the new bin in one step.
import { expect, test, describe } from 'bun:test';
import { binsOf, binWords, sourceOf, copyToBin, setLink, linkOf, usesOf, viewOf, hexOf } from '../src/owncolor.js';
import { addIntoNewBin, MAX_DEPTH } from '../src/folders.js';
import { colorwayOf } from '../src/colorway.js';

const sea = { id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const HEX = '#9FD4C1';
const solid = (id, folderId, savedAt, extra = {}) =>
  setLink({ id, name: 'teal', hex: HEX, folderId, savedAt, mix: 'B 1 g', settings: { yarnG: 100 }, colorway: { style: 'solid', parts: [{ id: 'q7', hex: HEX, dos: 1, share: 100 }] }, ...extra }, 'q7', sea.id, HEX);
const kettle = (id, folderId) =>
  setLink({ id, hex: '#112233', folderId, savedAt: '2026-12-19', colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#112233', dos: 1, share: 50 }, { id: 'b', hex: HEX, dos: 2, share: 50 }] } }, 'b', sea.id, HEX);
const folders = [{ id: 'f1', name: 'spring', parent: null }, { id: 'f2', name: 'best', parent: null }, { id: 'f3', name: 'inner', parent: 'f1' }];

describe('binsOf and binWords', () => {
  test('distinct bins of linked entries; no bin and gone bins do not count', () => {
    const j = [solid('e1', 'f1', '1'), solid('e2', 'f1', '2'), solid('e3', null, '3'), solid('e4', 'gone', '4'), { id: 'e5', hex: HEX, folderId: 'f2' }];
    expect(binsOf(j, sea.id, folders).map((f) => f.id)).toEqual(['f1']);
    expect(binsOf([...j, kettle('e6', 'f3')], sea.id, folders).map((f) => f.id)).toEqual(['f1', 'f3']);
    expect(binsOf(j, 'other', folders)).toEqual([]);
    expect(binsOf(j, sea.id, undefined)).toEqual([]);
  });
  test('a link that is no longer valid does not count', () => {
    const stale = { ...solid('e1', 'f2', '1'), colorway: { style: 'solid', parts: [{ id: 'q7', hex: '#000000', dos: 1, share: 100 }] } };
    expect(binsOf([stale], sea.id, folders)).toEqual([]);
  });
  test('words', () => {
    expect(binWords(0)).toBe('not in a bin yet');
    expect(binWords(1)).toBe('in 1 bin');
    expect(binWords(2)).toBe('in 2 bins');
  });
});

describe('sourceOf', () => {
  test('newest solid entry with a photo first, then newest solid', () => {
    const a = solid('a', null, '2026-12-01', { photoId: 'p1' });
    const b = solid('b', null, '2026-12-05');
    const c = solid('c', null, '2026-12-03', { photoId: 'p2' });
    expect(sourceOf([a, b, c], sea).id).toBe('c');
    expect(sourceOf([b, solid('d', null, '2026-12-02')], sea).id).toBe('b');
    expect(sourceOf([solid('d', null, '2026-12-02'), b], sea).id).toBe('b');
    expect(sourceOf([solid('x', null, '2026-12-09'), solid('y', null, '2026-12-09')], sea).id).toBe('x');
  });
  test('a colorway part is not a source; no linked entry gives null', () => {
    expect(sourceOf([kettle('k', null)], sea)).toBe(null);
    expect(sourceOf([], sea)).toBe(null);
  });
});

describe('copyToBin', () => {
  const now = Date.parse('2026-12-20T10:00:00.000Z');
  test('from a source: new id, the bin, a fresh date, no note; recipe, photo and link stay', () => {
    const src = solid('e1', 'f1', '2026-12-01', { photoId: 'ph', hasThumb: true, note: 'dip twice', tap: { x: 1, y: 2 } });
    const c = copyToBin(src, sea, 'f2', { id: 'n1', now });
    expect(c).toEqual({ ...src, id: 'n1', folderId: 'f2', savedAt: '2026-12-20T10:00:00.000Z', note: '' });
    expect(usesOf([c], sea.id)).toHaveLength(1);
    expect(src.folderId).toBe('f1');
    expect(copyToBin(src, sea, undefined, { id: 'n2', now }).folderId).toBe(null);
  });
  test('with no source: the anchor, the base fields, a valid link', () => {
    const c = copyToBin(null, sea, 'f1', { id: 'n1', now, base: { mix: 'Y 2 g', settings: { yarnG: 50 }, conf: null } });
    expect(c.hex).toBe(hexOf(sea));
    expect(c.name).toBe('Sea Glass');
    expect(c.mix).toBe('Y 2 g');
    expect(c.settings).toEqual({ yarnG: 50 });
    expect(c.folderId).toBe('f1');
    expect(c.note).toBe('');
    expect(c.savedAt).toBe('2026-12-20T10:00:00.000Z');
    const p = colorwayOf(c).parts[0];
    expect(linkOf(c, p)).toEqual({ id: sea.id, hex: hexOf(sea).toUpperCase() });
    expect(viewOf(c, [sea]).color.id).toBe(sea.id);
    expect(copyToBin(null, sea, null, { id: 'n3', now }).id).toBe('n3');
  });
});

describe('addIntoNewBin', () => {
  test('makes the bin and adds the entry made for it, in front', () => {
    const r = addIntoNewBin(folders, [{ id: 'x' }], (bin) => ({ id: 'n', folderId: bin }), ' fair  ', 'f9');
    expect(r.bin).toEqual({ id: 'f9', name: 'fair', parent: null });
    expect(r.folders).toHaveLength(4);
    expect(r.entries.map((e) => e.id)).toEqual(['n', 'x']);
    expect(r.entry).toEqual({ id: 'n', folderId: 'f9' });
    expect(addIntoNewBin(folders, [], (bin) => ({ id: 'n', folderId: bin }), 'in', 'f8', 'f1').bin.parent).toBe('f1');
  });
  test('null when the bin cannot be made or no entry comes', () => {
    expect(addIntoNewBin(folders, [], () => ({ id: 'n' }), 'x', 'f9', 'nope')).toBe(null);
    expect(addIntoNewBin(folders, [], () => null, 'x', 'f9')).toBe(null);
    const deep = Array.from({ length: MAX_DEPTH }, (_, i) => ({ id: 'd' + i, name: 'd', parent: i ? 'd' + (i - 1) : null }));
    expect(addIntoNewBin(deep, [], () => ({ id: 'n' }), 'x', 'f9', 'd' + (MAX_DEPTH - 1))).toBe(null);
  });
});
