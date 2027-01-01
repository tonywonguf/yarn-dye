import { expect, test, describe } from 'bun:test';
import { fitLong, cropRect, norm, encodeUnder, hashBytes, PHOTO_MAX, CROP_BYTES } from '../src/photo.js';
import { makeZip, readZip, crc32 } from '../src/zip.js';
import * as F from '../src/folders.js';
import { migrateJournal } from '../src/colorway.js';

describe('photo geometry', () => {
  test('fitLong keeps aspect, never scales up', () => {
    expect(fitLong(4032, 3024)).toEqual({ w: 2048, h: 1536 });
    expect(fitLong(3024, 4032)).toEqual({ w: 1536, h: 2048 });
    expect(fitLong(640, 480)).toEqual({ w: 640, h: 480 });
    expect(fitLong(2048, 10)).toEqual({ w: 2048, h: 10 });
    expect(fitLong(5000, 1, 100)).toEqual({ w: 100, h: 1 });
    expect(PHOTO_MAX).toBe(2048);
  });
  test('cropRect: square around the tap, inside the image', () => {
    expect(cropRect(320, 240, 640, 480)).toEqual({ sx: 248, sy: 168, side: 144 });
    expect(cropRect(0, 0, 640, 480)).toEqual({ sx: 0, sy: 0, side: 144 });
    expect(cropRect(640, 480, 640, 480)).toEqual({ sx: 496, sy: 336, side: 144 });
    expect(cropRect(50, 50, 100, 100).side).toBe(64);
    expect(cropRect(10, 10, 40, 30)).toEqual({ sx: 0, sy: 0, side: 30 });
  });
  test('norm stores fractions, clamped', () => {
    expect(norm(320, 120, 640, 480)).toEqual({ x: 0.5, y: 0.25 });
    expect(norm(-5, 999, 640, 480)).toEqual({ x: 0, y: 1 });
    expect(norm(1, 1, 3, 3)).toEqual({ x: 0.3333, y: 0.3333 });
  });
  test('encodeUnder: first quality under budget; JPEG when WebP is not written', async () => {
    const calls = [];
    const sizes = { 0.85: 90000, 0.75: 70000, 0.62: 50000 };
    const enc = async (type, q) => (calls.push([type, q]), { type, size: sizes[q] ?? 10 });
    expect(await encodeUnder(enc, CROP_BYTES)).toEqual({ type: 'image/webp', size: 50000 });
    expect(calls.length).toBe(3);
    const noWebp = async (type, q) => ({ type: type === 'image/webp' ? 'image/png' : type, size: q * 100000 });
    expect(await encodeUnder(noWebp, 60000)).toEqual({ type: 'image/jpeg', size: 50000 });
    const big = async (type, q) => ({ type, size: 1e9 });
    expect((await encodeUnder(big, 10)).type).toBe('image/webp'); // best effort: smallest WebP
    expect(await encodeUnder(async () => null, 10)).toBeNull();
    // Exactly at the budget is fine.
    const exact = async (type, q) => ({ type, size: q === 0.85 ? 61440 : 1 });
    expect(await encodeUnder(exact, CROP_BYTES)).toEqual({ type: 'image/webp', size: 61440 });
  });
  test('budgets', async () => {
    const P = await import('../src/photo.js');
    expect([P.PHOTO_MAX, P.PHOTO_BYTES, P.CROP_SIZE, P.CROP_BYTES]).toEqual([2048, 614400, 256, 61440]);
  });
  test('hashBytes is stable and short', async () => {
    const a = await hashBytes(new Uint8Array([1, 2, 3]));
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(await hashBytes(new Uint8Array([1, 2, 3]))).toBe(a);
    expect(await hashBytes(new Uint8Array([1, 2, 4]))).not.toBe(a);
  });
});

describe('zip', () => {
  test('crc32 known value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
  test('round trip with unicode names and binary data', () => {
    const files = [
      { name: 'journal.json', data: new TextEncoder().encode('{"a":1}') },
      { name: 'photos/ä é.webp', data: new Uint8Array([0, 255, 1, 2, 3]) },
      { name: 'empty', data: new Uint8Array() },
    ];
    const z = makeZip(files);
    const back = readZip(z);
    expect(back.map((f) => f.name)).toEqual(files.map((f) => f.name));
    back.forEach((f, i) => expect([...f.data]).toEqual([...files[i].data]));
    expect(readZip(z.subarray(0))).toHaveLength(3);
  });
  test('rejects junk and corrupt data', () => {
    expect(() => readZip(new Uint8Array(30))).toThrow('not a zip');
    const z = makeZip([{ name: 'a', data: new Uint8Array([1, 2, 3]) }]);
    z[31] ^= 0xff; // flip a data byte
    expect(readZip(z)[0].bad).toBe(true);
    const far = makeZip([{ name: 'a', data: new Uint8Array([1]) }]);
    new DataView(far.buffer).setUint32(far.length - 22 - 47 + 42, 0xfffffff0, true); // the place of the data is outside the file
    expect(readZip(far)[0].bad).toBe(true);
    const z2 = makeZip([{ name: 'a', data: new Uint8Array([1]) }]);
    const dir = z2.length - 22 - 47;
    z2[dir] = 0;
    expect(() => readZip(z2)).toThrow('directory');
    const z3 = makeZip([{ name: 'a', data: new Uint8Array([1]) }]);
    z3[z3.length - 22 - 47 + 10] = 8; // deflate
    expect(() => readZip(z3)).toThrow('compressed');
  });
});

describe('folders', () => {
  const base = () => {
    let f = [];
    f = F.addFolder(f, 'Winter', null, 'w');
    f = F.addFolder(f, ' socks  yarn ', 'w', 's');
    f = F.addFolder(f, 'Spring', null, 'p');
    return f;
  };
  test('add, clean names, children, path', () => {
    const f = base();
    expect(f.find((x) => x.id === 's').name).toBe('socks yarn');
    expect(F.childrenOf(f, null).map((x) => x.id)).toEqual(['w', 'p']);
    expect(F.childrenOf(f, 'w').map((x) => x.id)).toEqual(['s']);
    expect(F.pathOf(f, 's').map((x) => x.id)).toEqual(['w', 's']);
    expect(F.cleanName('   ')).toBe('new bin');
    expect(F.cleanName('x'.repeat(60))).toHaveLength(40);
    expect(F.addFolder(f, 'x', 'missing', 'z')).toBe(f);
  });
  test('depth limit', () => {
    let f = [];
    let parent = null;
    for (let i = 0; i < F.MAX_DEPTH; i++) {
      f = F.addFolder(f, 'd' + i, parent, 'd' + i);
      parent = 'd' + i;
    }
    expect(f).toHaveLength(F.MAX_DEPTH);
    expect(F.addFolder(f, 'too deep', parent, 'x')).toBe(f);
    expect(F.depthOf(f, 'd0')).toBe(1);
    expect(F.depthOf(f, null)).toBe(0);
  });
  test('rename and move; no move into itself or below itself', () => {
    let f = base();
    f = F.renameFolder(f, 'p', 'Spring 2027');
    expect(f.find((x) => x.id === 'p').name).toBe('Spring 2027');
    expect(F.moveFolder(f, 'w', 's')).toBe(f);
    expect(F.moveFolder(f, 'w', 'w')).toBe(f);
    expect(F.moveFolder(f, 'w', 'nope')).toBe(f);
    expect(F.moveFolder(f, 'nope', null)).toBe(f);
    const g = F.moveFolder(f, 'w', 'p');
    expect(F.pathOf(g, 's').map((x) => x.id)).toEqual(['p', 'w', 's']);
    expect(F.moveFolder(g, 'w', null).find((x) => x.id === 'w').parent).toBeNull();
  });
  test('move refuses to go past the depth limit', () => {
    let f = [];
    let parent = null;
    for (let i = 0; i < F.MAX_DEPTH - 1; i++) {
      f = F.addFolder(f, 'd' + i, parent, 'd' + i);
      parent = 'd' + i;
    }
    f = F.addFolder(f, 'a', null, 'a');
    f = F.addFolder(f, 'b', 'a', 'b');
    expect(F.moveFolder(f, 'a', parent)).toBe(f); // 5 + 2 > 6
    expect(F.moveFolder(f, 'b', parent)).not.toBe(f); // 5 + 1 = 6
  });
  test('delete moves subfolders and colors up; nothing is lost', () => {
    const f = base();
    const entries = [{ id: 'e1', folderId: 'w' }, { id: 'e2', folderId: 's' }, { id: 'e3', folderId: null }];
    const r = F.deleteFolder(f, entries, 'w');
    expect(r.folders.map((x) => x.id)).toEqual(['s', 'p']);
    expect(r.folders.find((x) => x.id === 's').parent).toBeNull();
    expect(r.entries.find((e) => e.id === 'e1').folderId).toBeNull();
    expect(r.entries.find((e) => e.id === 'e2').folderId).toBe('s');
    const r2 = F.deleteFolder(f, entries, 's');
    expect(r2.entries.find((e) => e.id === 'e2').folderId).toBe('w');
    expect(F.deleteFolder(f, entries, 'nope')).toEqual({ folders: f, entries });
  });
  test('move entries and count with subfolders', () => {
    const f = base();
    let entries = [{ id: 'e1', folderId: null }, { id: 'e2', folderId: 's' }];
    entries = F.moveEntry(entries, 'e1', 'w');
    expect(entries[0].folderId).toBe('w');
    expect(F.moveEntry(entries, 'e1', undefined)[0].folderId).toBeNull();
    expect(F.countIn(f, entries, 'w')).toBe(2);
    expect(F.countIn(f, entries, 's')).toBe(1);
    expect(F.countIn(f, entries, 'p')).toBe(0);
    expect(F.isInside(f, 's', 'w')).toBe(true);
    expect(F.isInside(f, 'w', 's')).toBe(false);
  });
});

import { createMedia, memoryAdapter, photoKey, thumbKey, cardKey, yarnKey } from '../src/media.js';
describe('media store', () => {
  const blob = (bytes, type = 'image/webp') => new Blob([new Uint8Array(bytes)], { type });
  test('same photo is stored once; crops per entry; usage', async () => {
    const ad = memoryAdapter();
    const m = createMedia(ad);
    const a = await m.putPhoto(blob([1, 2, 3, 4]));
    const b = await m.putPhoto(blob([1, 2, 3, 4]));
    const c = await m.putPhoto(blob([9, 9]));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    await m.putCrop('e1', 'thumb', blob([5]));
    await m.putCrop('e1', 'card', blob([6, 6]));
    expect((await m.keys()).sort()).toEqual([cardKey('e1'), photoKey(a), photoKey(c), thumbKey('e1')].sort());
    expect((await m.get(cardKey('e1'))).size).toBe(2);
    expect(await m.usage()).toEqual({ bytes: 4 + 2 + 1 + 2, photos: 2, crops: 2 });
  });
  test('gc keeps what entries use and removes the rest', async () => {
    const ad = memoryAdapter();
    const m = createMedia(ad);
    const p1 = await m.putPhoto(blob([1]));
    const p2 = await m.putPhoto(blob([2]));
    await m.putCrop('e1', 'thumb', blob([3]));
    await m.putCrop('gone', 'thumb', blob([4]));
    await m.putCrop('gone', 'card', blob([4]));
    await m.put('other:x', blob([1]));
    for (const k of ['bphoto:h1', 'bthumb:b1', 'bcard:b1']) await m.put(k, blob([5]));
    const removed = await m.gc([{ id: 'e1', photoId: p1 }, { id: 'e2' }]);
    expect(removed).toBe(3);
    expect((await m.keys()).sort()).toEqual(['bcard:b1', 'bphoto:h1', 'bthumb:b1', 'other:x', photoKey(p1), thumbKey('e1')].sort());
    expect(p2).toBeTruthy();
  });
  test('gc removes photos of yarn that is gone, only when it gets the yarn list', async () => {
    const m = createMedia(memoryAdapter());
    await m.put(yarnKey('y1'), blob([1]));
    await m.put(yarnKey('y2'), blob([2]));
    expect(await m.gc([])).toBe(0);
    expect(await m.gc([], ['y1'])).toBe(1);
    expect(await m.keys()).toEqual([yarnKey('y1')]);
    expect(await m.gc([], [])).toBe(1);
  });
});

import { buildExport, importText, mergeImport, parseImport } from '../src/archive.js';
describe('export and import', () => {
  const state = { journal: [{ id: 'e1', hex: '#FF6F61', photoId: 'p1' }], folders: [{ id: 'f', name: 'Winter', parent: null }], shelf: [{ id: 'j' }], yarn: [{ id: 'y1', name: 'Rios' }] };
  const files = [
    { key: 'photo:p1', type: 'image/webp', bytes: new Uint8Array([1, 2]) },
    { key: 'thumb:e1', type: 'image/jpeg', bytes: new Uint8Array([3]) },
    { key: 'yarn:y1', type: 'image/webp', bytes: new Uint8Array([4]) },
    { key: 'bphoto:h1', type: 'image/webp', bytes: new Uint8Array([6]) },
    { key: 'bthumb:b-1-x', type: 'image/jpeg', bytes: new Uint8Array([7]) },
    { key: 'bcard:b-1-x', type: 'image/webp', bytes: new Uint8Array([8]) },
  ];
  test('round trip', () => {
    const z = buildExport(state, files, new Date('2026-12-19T00:00:00Z'));
    const { doc, files: back } = parseImport(z);
    // An entry from before colorways gains a solid colorway on import; every other field stays.
    expect(doc).toEqual({ ...state, journal: migrateJournal(state.journal), colors: [], recipes: [], batches: [] });
    expect(doc.journal[0].colorway.style).toBe('solid');
    expect(back.map((f) => [f.key, f.type, [...f.bytes]])).toEqual([
      ['photo:p1', 'image/webp', [1, 2]],
      ['thumb:e1', 'image/jpeg', [3]],
      ['yarn:y1', 'image/webp', [4]],
      ['bphoto:h1', 'image/webp', [6]],
      ['bthumb:b-1-x', 'image/jpeg', [7]],
      ['bcard:b-1-x', 'image/webp', [8]],
    ]);
    const { yarn, ...old } = state;
    expect(parseImport(buildExport(old, [])).doc.yarn).toEqual([]);
  });
  test('refuses other files with a clear message', async () => {
    const { makeZip } = await import('../src/zip.js');
    const enc = new TextEncoder();
    expect(() => parseImport(new Uint8Array([1, 2, 3]))).toThrow('not a journal export');
    expect(() => parseImport(makeZip([{ name: 'x.txt', data: enc.encode('hi') }]))).toThrow('no journal.json');
    expect(() => parseImport(makeZip([{ name: 'journal.json', data: enc.encode('{bad') }]))).toThrow('damaged');
    expect(() => parseImport(makeZip([{ name: 'journal.json', data: enc.encode('{"app":"other","journal":[]}') }]))).toThrow('not a journal export');
    expect(() => parseImport(makeZip([{ name: 'journal.json', data: enc.encode('{"app":"yarn-dye","journal":{}}') }]))).toThrow('not a journal export');
    const odd = parseImport(makeZip([{ name: 'journal.json', data: enc.encode('{"app":"yarn-dye","journal":[]}') }, { name: 'media/../evil.webp', data: new Uint8Array([1]) }, { name: 'media/photo:a.png', data: new Uint8Array([1]) }]));
    expect(odd.files).toEqual([]);
    expect(odd.doc).toEqual({ journal: [], folders: [], shelf: null, yarn: [], colors: [], recipes: [], batches: [] });
  });
  test('leaves out an entry with no color, as the load of the journal does', () => {
    const z = buildExport({ ...state, journal: [...state.journal, { id: 'e2', hex: 'nope' }, { id: 'e3' }, { hex: '#FF6F61' }, null, 5] }, []);
    expect(parseImport(z).doc.journal.map((e) => e.id)).toEqual(['e1']);
  });
  test('colors round trip; an old export has none; a stale export does not replace a renamed color', () => {
    const sea = { id: 'k-1-aaaaaa', name: 'Sea Glass', lab: [71.42, -18.3, 4.11], tol: 3, conf: 'high', note: '', createdAt: '2026-12-20T16:00:00.000Z' };
    const z = buildExport({ ...state, colors: [sea, { id: 'bad' }] }, []);
    expect(parseImport(z).doc.colors).toEqual([sea]);
    expect(parseImport(buildExport(state, [])).doc.colors).toEqual([]);
    const r = mergeImport({ colors: [{ ...sea, name: 'Harbor' }] }, { colors: [sea, { ...sea, id: 'k-2-bbbbbb' }, null, { id: 7 }] });
    expect(r.next.colors.map((c) => [c.id, c.name])).toEqual([[sea.id, 'Harbor'], ['k-2-bbbbbb', 'Sea Glass']]);
    expect([r.added.colors, r.kept]).toEqual([1, 1]);
  });
});

describe('import on a phone with later work', () => {
  const KINDS = ['journal', 'folders', 'shelf', 'yarn', 'colors', 'recipes', 'batches'];
  test('each kind: their item stays, a new item comes in, an equal item is not counted', () => {
    for (const k of KINDS) {
      const mine = [{ id: 'a', v: 'mine' }, { id: 'b', v: 1 }];
      const r = mergeImport({ [k]: mine }, { [k]: [{ id: 'b', v: 1 }, { id: 'a', v: 'old' }, { id: 'c', v: 1 }] });
      expect(r.next).toEqual({ [k]: [...mine, { id: 'c', v: 1 }] });
      expect([r.added[k], r.kept]).toEqual([1, 1]);
    }
  });
  test('nothing new: no list changes', () => {
    expect(mergeImport({ journal: [{ id: 'a' }] }, { journal: [{ id: 'a' }], shelf: null })).toEqual({ next: {}, added: Object.fromEntries(KINDS.map((k) => [k, 0])), kept: 0 });
    expect(mergeImport({ journal: [{ id: 'a', v: 1 }] }, { journal: [{ id: 'a', v: 2 }] })).toMatchObject({ next: {}, kept: 1 });
  });
  test('a jar of the first shelf takes the copy of the file, a jar that the user changed does not', () => {
    const first = [{ id: 'j1', role: 'cyan' }, { id: 'j2', role: 'black' }];
    const mine = [first[0], { id: 'j2', role: 'yellow' }];
    const file = [{ id: 'j1', role: 'magenta' }, { id: 'j2', role: 'black' }];
    const r = mergeImport({ shelf: mine }, { shelf: file }, first);
    expect(r).toMatchObject({ next: { shelf: [file[0], mine[1]] }, kept: 1 });
    expect(r.added.shelf).toBe(1);
    // Only jars have a first copy.
    expect(mergeImport({ yarn: [first[0]] }, { yarn: [file[0]] }, first)).toMatchObject({ next: {}, kept: 1 });
  });
  test('the message', () => {
    expect(importText({ journal: 1 }, 0, 0)).toBe('Imported 1 color.');
    expect(importText({ journal: 2, folders: 1, shelf: 0 }, 1, 1)).toBe('Imported 2 colors, 1 bin and 1 image. 1 item on this phone stayed as it is.');
    expect(importText({ folders: 2, shelf: 2, yarn: 2, colors: 2, recipes: 2, batches: 2 }, 2, 3)).toBe('Imported 2 bins, 2 jars, 2 yarns, 2 named colors, 2 recipes, 2 lots and 2 images. 3 items on this phone stayed as they are.');
    expect(importText({ shelf: 1, yarn: 1, colors: 1, recipes: 1, batches: 1 }, 0, 0)).toBe('Imported 1 jar, 1 yarn, 1 named color, 1 recipe and 1 lot.');
    expect(importText({}, 0, 2)).toBe('Nothing new in this file. 2 items on this phone stayed as they are.');
    expect(importText({}, 0, 0)).toBe('Everything in this file is on this phone already.');
  });
});

describe('a damaged or made export', () => {
  const state = { journal: [{ id: 'a', hex: '#112233' }], folders: [], shelf: [] };
  const photo = (k, n = 50) => ({ key: k, type: 'image/webp', bytes: new Uint8Array(n).fill(7) });
  test('one wrong bit in a photo loses that photo only', () => {
    const z = buildExport(state, [photo('photo:a'), photo('photo:b')]);
    z[z.findIndex((x, i) => x === 7 && z[i + 1] === 7 && z[i + 2] === 7)] ^= 1;
    const { doc, files, damaged } = parseImport(z);
    expect([doc.journal.map((e) => e.id), files.map((f) => f.key), damaged]).toEqual([['a'], ['photo:b'], 1]);
    expect(importText({ journal: 1 }, 1, 0, 0, 1)).toBe('Imported 1 color and 1 image. 1 image in this file is damaged.');
    expect(importText({}, 0, 0, 0, 2)).toBe('Nothing new is on this phone. 2 images in this file are damaged.');
  });
  test('one wrong bit in the journal says that the journal is damaged', () => {
    const z = buildExport(state, []);
    z[60] ^= 1;
    expect(() => parseImport(z)).toThrow('The journal in this zip is damaged.');
  });
  test('entries that share their data cannot fill the memory', () => {
    const files = [{ name: 'journal.json', data: new TextEncoder().encode('{"app":"yarn-dye","journal":[]}') }, { name: 'media/photo:0.webp', data: new Uint8Array(5000) }];
    const z = makeZip([...files, ...[1, 2, 3].map((n) => ({ name: `media/photo:${n}.webp`, data: new Uint8Array() }))]);
    const v = new DataView(z.buffer);
    const entry = 46 + 'media/photo:0.webp'.length;
    const first = z.length - 22 - 4 * entry;
    for (const n of [1, 2, 3]) for (const at of [16, 20, 24, 42]) v.setUint32(first + n * entry + at, v.getUint32(first + at, true), true);
    expect(() => parseImport(z)).toThrow('not a journal export');
  });
  test('a color that is not text does not come in, and does not stay in the storage', async () => {
    const z = buildExport({ ...state, journal: [...state.journal, { id: 'n', hex: 123456 }] }, []);
    expect(parseImport(z).doc.journal.map((e) => e.id)).toEqual(['a']);
    const { createStore } = await import('../src/store.js');
    const kept = { 'yd.v1.journal': JSON.stringify([{ id: 'a', hex: '#112233' }, { id: 'n', hex: 123456 }]) };
    const store = createStore({ getItem: (k) => kept[k] ?? null, setItem: () => {}, removeItem: () => {} });
    expect(store.loadJournal().map((e) => e.id)).toEqual(['a']);
  });
  test('the colors are in the journal before the first photo is stored', async () => {
    const { importZip } = await import('../src/ui/ops.js');
    const log = [];
    const media = { get: async () => undefined, put: async (k) => log.push(k), usage: async () => ({}) };
    const set = (name) => () => log.push(name);
    const z = buildExport(state, [photo('photo:a')]);
    await importZip({ media, cur: { journal: [], folders: [], shelf: [], yarn: [] }, setJournal: set('journal'), setShelf: set('shelf'), setToast: (t) => log.push(t.text), setStorage: () => {}, backupLater: () => {} }, new Blob([z]));
    expect(log).toEqual(['journal', 'photo:a', 'Imported 1 color and 1 image.']);
  });
});

describe('media change events', () => {
  test('listeners hear puts until they unsubscribe', async () => {
    const { createMedia, memoryAdapter } = await import('../src/media.js');
    const m = createMedia(memoryAdapter());
    const heard = [];
    const off = m.onChange((k) => heard.push(k));
    await m.put('thumb:a', new Blob(['1'], { type: 'image/webp' }));
    await m.putCrop('b', 'card', new Blob(['2'], { type: 'image/webp' }));
    const id = await m.putPhoto(new Blob(['3'], { type: 'image/webp' }));
    await m.putPhoto(new Blob(['3'], { type: 'image/webp' }));
    off();
    await m.put('thumb:c', new Blob(['4'], { type: 'image/webp' }));
    expect(heard).toEqual(['thumb:a', 'card:b', 'photo:' + id]);
  });
});

// The export must open in any unzip tool, and stored zips from other tools must import.
describe('zip format against Python zipfile', () => {
  const { spawnSync } = require('node:child_process');
  const { writeFileSync, readFileSync, mkdtempSync } = require('node:fs');
  const { join } = require('node:path');
  const dir = mkdtempSync('/tmp/zipt-');
  test('an empty zip round-trips', async () => {
    const { makeZip, readZip } = await import('../src/zip.js');
    expect(readZip(makeZip([]))).toEqual([]);
  });
  test('python reads our zip, headers and all', async () => {
    const { makeZip } = await import('../src/zip.js');
    const enc = new TextEncoder();
    const big = new Uint8Array(70000).map((_, i) => (i * 7) & 255);
    writeFileSync(join(dir, 'ours.zip'), makeZip([{ name: 'journal.json', data: enc.encode('{"a":1}') }, { name: 'média/photo:x.webp', data: big }]));
    const py = `import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
out=[]
for i in z.infolist():
  out.append([i.filename,i.file_size,i.compress_type,i.flag_bits,i.create_version,i.extract_version,i.header_offset,len(z.read(i))])
with open(sys.argv[1],'rb') as f: raw=f.read()
import struct
lh=struct.unpack('<IHHHHHIIIHH',raw[:30])
print(json.dumps({'files':out,'local':lh,'comment':z.comment.decode()}))`;
    const r = spawnSync('python3', ['-I', '-c', py, join(dir, 'ours.zip')], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    const j = JSON.parse(r.stdout);
    expect(j.files).toEqual([
      ['journal.json', 7, 0, 0x800, 20, 20, 0, 7],
      ['média/photo:x.webp', 70000, 0, 0x800, 20, 20, 30 + 12 + 7, 70000],
    ]);
    expect(j.local.slice(0, 4)).toEqual([0x04034b50, 20, 0x800, 0]);
    // Local header: CRC, sizes and name length (tools that stream the zip read these).
    const { crc32 } = await import('../src/zip.js');
    expect(j.local.slice(6)).toEqual([crc32(enc.encode('{"a":1}')), 7, 7, 12, 0]);
  });
  test('we read a stored zip made by python with extras and comments', async () => {
    const { readZip } = await import('../src/zip.js');
    const py = `import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_STORED) as z:
  z.comment=b'made by python'
  for n,d in [('a.txt',b'hello'),('b/c.bin',bytes(range(256))*3)]:
    i=zipfile.ZipInfo(n); i.extra=b'\\x99\\x99\\x04\\x00abcd'; i.comment=b'entry note'
    z.writestr(i,d)`;
    const r = spawnSync('python3', ['-I', '-c', py, join(dir, 'py.zip')], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    const files = readZip(new Uint8Array(readFileSync(join(dir, 'py.zip'))));
    expect(files.map((f) => [f.name, f.data.length])).toEqual([
      ['a.txt', 5],
      ['b/c.bin', 768],
    ]);
    expect(new TextDecoder().decode(files[0].data)).toBe('hello');
    expect(files[1].data[257]).toBe(1);
  });
});
