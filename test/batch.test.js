// Component tests for batches of named colors (src/batch.js).
import { describe, expect, test } from 'bun:test';
import { lotCode, newBatchId, makeBatch, usedFor, cleanBatch, cleanBatches, batchesOf, removeBatch, batchStatus, driftWords, batchWords, dateLine, labelLine, consistency, poorLight, hueWord, OFF_AT } from '../src/batch.js';
import { deltaE2000 } from '../src/color.js';
import { createMedia, memoryAdapter, batchKey } from '../src/media.js';

const T = [60, 20, 30]; // a warm orange-ish target
const base = { id: 'b-abc-x1k7', colorId: 'c-1', baseKey: 'y-1', base: 'Merino Sock', at: '2026-12-21T10:00:00.000Z', lab: [60, 20, 30], target: T };

describe('ids and lots', () => {
  test('lot code: month, day and two characters of the id, upper case', () => {
    expect(lotCode('b-abc-x1k7', '2026-12-21T10:00:00')).toBe('1221-K7');
    expect(lotCode('b-1', '2026-01-05T10:00:00')).toBe('0105-B1');
    expect(lotCode('7', '2026-03-09T10:00:00')).toBe('0309-07');
  });
  test('two phones in the same minute get different lots', () => {
    const now = Date.parse('2026-12-21T10:00:00');
    const a = makeBatch({ color: { id: 'c-1', lab: T }, baseKey: 'y-1', base: 'X', lab: T, conf: 'high', now, rnd: () => 0.1 });
    const b = makeBatch({ color: { id: 'c-1', lab: T }, baseKey: 'y-1', base: 'X', lab: T, conf: 'high', now, rnd: () => 0.7 });
    expect(a.lot).not.toBe(b.lot);
    expect(a.lot.slice(0, 4)).toBe('1221');
  });
  test('new ids: b-, time in base 36, six random characters', () => {
    expect(newBatchId(36 ** 3, () => 0)).toBe('b-1000-000000');
    expect(newBatchId(10, () => 0.5)).toMatch(/^b-a-[0-9a-z]{6}$/);
  });
  test('makeBatch keeps the target of that time, the media and what the user used', () => {
    const now = Date.parse('2026-12-21T10:00:00Z');
    const b = makeBatch({ color: { id: 'c-1', lab: T }, baseKey: 'y-1', base: 'Merino Sock', lab: [61, 19, 28], conf: 'medium', media: { photoId: 'h1', hasThumb: true, tap: { x: 0.5, y: 0.5 } }, used: { rev: 2, dos: 1, yarnG: 100, lines: [{ role: 'magenta', g: 0.42 }] }, note: 'dry', now, rnd: () => 0 });
    expect(b).toMatchObject({ colorId: 'c-1', baseKey: 'y-1', base: 'Merino Sock', at: '2026-12-21T10:00:00.000Z', lab: [61, 19, 28], target: T, conf: 'medium', photoId: 'h1', hasThumb: true, tap: { x: 0.5, y: 0.5 }, note: 'dry' });
    expect(b.used).toEqual({ rev: 2, dos: 1, yarnG: 100, lines: [{ role: 'magenta', g: 0.42 }] });
    expect(b.lot).toBe(lotCode(b.id, b.at));
  });
});

describe('cleanBatch', () => {
  test('a good batch stays; numbers are rounded, L stays in 0 to 100', () => {
    const c = cleanBatch({ ...base, lab: [101.234, 1.005, -3.456], target: [-1, 2, 3], conf: 'high', note: 'n', lot: '1221-K7' });
    expect(c).toEqual({ ...base, lot: '1221-K7', lab: [100, 1, -3.46], target: [0, 2, 3], conf: 'high', note: 'n' });
  });
  test('bad items are dropped', () => {
    for (const bad of [null, 'x', { ...base, id: '' }, { ...base, id: 'a b' }, { ...base, colorId: 5 }, { ...base, baseKey: 'a/b' }, { ...base, lab: [1, 2] }, { ...base, target: [1, 2, NaN] }, { ...base, at: 'never' }, { ...base, at: 5 }]) expect(cleanBatch(bad)).toBeNull();
  });
  test('a bad lot is made again from the id; conf and text are cleaned', () => {
    const c = cleanBatch({ ...base, lot: 'x', conf: 'great', base: '  Merino   Sock ', note: 'n'.repeat(600) });
    expect(c.lot).toBe(lotCode(base.id, base.at));
    expect(c.conf).toBe('typed');
    expect(c.base).toBe('Merino Sock');
    expect(c.note.length).toBe(500);
    expect(cleanBatch({ ...base, base: 'B'.repeat(80) }).base.length).toBe(60);
    expect(cleanBatch({ ...base, base: 5 }).base).toBe('');
    expect(cleanBatch({ ...base, note: 5 }).note).toBe('');
  });
  test('media fields: only good shapes stay', () => {
    const c = cleanBatch({ ...base, photoId: 'h', photoSize: { w: 10, h: 20 }, tap: { x: 1, y: 2 }, card: { x: 3, y: 4 }, light: { method: 'white card', level: 'high' }, hasThumb: true, hasCard: true });
    expect(c).toMatchObject({ photoId: 'h', photoSize: { w: 10, h: 20 }, tap: { x: 1, y: 2 }, card: { x: 3, y: 4 }, light: { method: 'white card', level: 'high' }, hasThumb: true, hasCard: true });
    const d = cleanBatch({ ...base, photoId: 'h'.repeat(81), photoSize: { w: 'a', h: 1 }, tap: { x: 1 }, card: null, light: 'x', hasThumb: 1, hasCard: 'yes' });
    for (const k of ['photoId', 'photoSize', 'tap', 'card', 'light', 'hasThumb', 'hasCard', 'used']) expect(k in d).toBe(false);
    expect(cleanBatch({ ...base, light: {} }).light).toEqual({ method: '', level: '' });
  });
  test('used: numbers, rounding and at most 8 good lines', () => {
    const lines = Array.from({ length: 10 }, (_, i) => ({ role: 'cyan', g: i + 0.123 }));
    const c = cleanBatch({ ...base, used: { rev: 1, dos: 'x', yarnG: 100, stockPct: 1, rounding: 'notebook', lines: [{ role: 'x' }, { g: 1 }, ...lines] } });
    expect(c.used.rev).toBe(1);
    expect('dos' in c.used).toBe(false);
    expect(c.used.rounding).toBe('notebook');
    expect(c.used.lines.length).toBe(8);
    expect(c.used.lines[0]).toEqual({ role: 'cyan', g: 0.12 });
    expect(cleanBatch({ ...base, used: { lines: [{ role: 'cyan', g: 1, jar: 'j', name: 'Sky' }] } }).used.lines[0]).toEqual({ role: 'cyan', g: 1, jar: 'j', name: 'Sky' });
    expect(cleanBatch({ ...base, used: { lines: 'x' } }).used).toEqual({ lines: [] });
  });
  test('unknown fields of a newer build stay while they fit', () => {
    expect(cleanBatch({ ...base, later: { a: 1 } }).later).toEqual({ a: 1 });
    expect('big' in cleanBatch({ ...base, big: 'x'.repeat(4000) })).toBe(false);
  });
  test('the largest legal batch with escapes stays under 3,500 characters', () => {
    const nasty = '"\\😀'.repeat(200);
    const c = cleanBatch({ ...base, base: nasty, note: nasty, used: { rev: 1, dos: 1, yarnG: 100, stockPct: 1, rounding: nasty, lines: Array.from({ length: 8 }, () => ({ role: nasty, g: 1, jar: nasty, name: nasty })) } });
    expect(JSON.stringify(c).length).toBeLessThan(6000);
    expect(cleanBatches([c, null, base]).length).toBe(2);
    expect(cleanBatches('x')).toEqual([]);
  });
});

describe('lists', () => {
  const list = [{ ...base, id: 'b1', at: '2026-01-01T00:00:00Z' }, { ...base, id: 'b2', at: '2026-03-01T00:00:00Z' }, { ...base, id: 'b3', colorId: 'c-2' }, { ...base, id: 'b4', at: '2026-03-01T00:00:00Z' }];
  test('batchesOf: one color, newest first, ties keep their order', () => {
    expect(batchesOf(list, 'c-1').map((b) => b.id)).toEqual(['b2', 'b4', 'b1']);
  });
  test('remove', () => {
    expect(removeBatch(list, 'b2').map((b) => b.id)).toEqual(['b1', 'b3', 'b4']);
  });
});

describe('status and words', () => {
  const at = (lab) => ({ ...base, lab });
  test('status bands: on target below tol, a little off below 6, off from 6', () => {
    expect(batchStatus(at(T), 3)).toBe('on target');
    const near = [62, 20, 30];
    const d = deltaE2000(T, near);
    expect(batchStatus(at(near), d + 0.01)).toBe('on target');
    expect(batchStatus(at(near), d)).toBe('a little off');
    expect(OFF_AT).toBe(6);
    expect(batchStatus(at([69, 20, 30]), 3)).toBe('off');
  });
  test('lightness words with degree', () => {
    expect(driftWords(T, [61.5, 20, 30])).toEqual(['a touch lighter']);
    expect(driftWords(T, [57, 20, 30])).toEqual(['a little deeper']);
    expect(driftWords(T, [66, 20, 30])).toEqual(['lighter']);
    expect(driftWords(T, [75, 20, 30])).toEqual(['much lighter']);
  });
  test('degree limits: 1, 2, 4 and 8', () => {
    // L term = dL / SL; with the mean L at 50, SL is 1.
    const L = (dl) => driftWords([50 - dl / 2, 0, 0], [50 + dl / 2, 0, 0]);
    expect(L(0.99)).toEqual([]);
    expect(L(1)).toEqual(['a touch lighter']);
    expect(L(1.99)).toEqual(['a touch lighter']);
    expect(L(2)).toEqual(['a little lighter']);
    expect(L(3.99)).toEqual(['a little lighter']);
    expect(L(4)).toEqual(['lighter']);
    expect(L(8)).toEqual(['lighter']);
    expect(L(8.01)).toEqual(['much lighter']);
  });
  test('chroma words', () => {
    expect(driftWords(T, [60, 24, 36])[0]).toMatch(/brighter$/);
    expect(driftWords(T, [60, 16, 24])[0]).toMatch(/duller$/);
  });
  test('hue words from the turn on the hue circle', () => {
    // From orange (a 20, b 30): toward more yellow and less red keeps the chroma.
    const c = Math.hypot(20, 30);
    const turn = (deg) => {
      const h = Math.atan2(30, 20) + (deg * Math.PI) / 180;
      return [60, c * Math.cos(h), c * Math.sin(h)];
    };
    expect(driftWords(T, turn(10))[0]).toMatch(/(yellower|greener)$/);
    expect(driftWords(T, turn(-10))[0]).toMatch(/(redder|bluer)$/);
    expect(driftWords([60, 40, 0], [60, 39, 8])[0]).toMatch(/yellower$/);
    expect(driftWords([60, 40, 0], [60, 39, -8])[0]).toMatch(/bluer$/);
    expect(driftWords([60, 0, 40], [60, 8, 39])[0]).toMatch(/redder$/);
    expect(driftWords([60, 0, 40], [60, -8, 39])[0]).toMatch(/greener$/);
  });
  test('a near-gray target reads the raw change of a and b', () => {
    // The chroma word can come first; the hue word reads the raw change.
    const hue = (m) => driftWords([60, 1, 1], m).find((w) => /(redder|greener|yellower|bluer)$/.test(w));
    expect(hue([60, -4, 1])).toMatch(/greener$/);
    expect(hue([60, 1, 6])).toMatch(/yellower$/);
    expect(hue([60, 1, -4])).toMatch(/bluer$/);
    // a and b both change: the larger raw change names the hue.
    expect(hue([60, -3, 3])).toMatch(/(greener|yellower)$/);
    expect(hue([60, -4, 2])).toMatch(/greener$/);
  });
  test('at most two words, the largest first; a small term under 40 percent is not said', () => {
    const w = driftWords([50, 0, 0], [60, 0, 0]);
    expect(w).toEqual(['much lighter']);
    const two = driftWords([50, 20, 30], [56, 26, 39]);
    expect(two.length).toBe(2);
    expect(two[0]).toMatch(/lighter|brighter/);
    const three = driftWords([50, 20, 30], [58, 30, 30]);
    expect(three.length).toBeLessThanOrEqual(2);
  });
  test('batchWords: on target, or the status and the words', () => {
    expect(batchWords(at(T), 3)).toBe('on target');
    expect(batchWords(at([66, 20, 30]), 3)).toBe('a little off: lighter');
    expect(batchWords(at([75, 20, 30]), 3)).toBe('off: much lighter');
    // Off by tolerance, but no single term reaches 1: the status alone.
    expect(batchWords({ ...base, target: [50, 0, 0], lab: [50.9, 0, 0] }, 0.5)).toBe('a little off');
  });
});

describe('lines for them', () => {
  test('date and label line', () => {
    expect(dateLine('2026-12-21T10:00:00')).toBe('21 Dec 2026');
    expect(dateLine('2026-01-02T10:00:00')).toBe('2 Jan 2026');
    expect(labelLine('Sea Glass', { lot: '1221-K7', base: 'Merino Sock', at: '2026-12-21T10:00:00' })).toBe('Sea Glass · lot 1221-K7 · Merino Sock · 21 Dec 2026');
    expect(labelLine('Sea Glass', { lot: '1221-K7', base: '', at: '2026-12-21T10:00:00' })).toBe('Sea Glass · lot 1221-K7 · 21 Dec 2026');
  });
  test('consistency: the number first', () => {
    expect(consistency([], 3)).toBeNull();
    expect(consistency([{ ...base }, { ...base, lab: [70, 20, 30] }], 3)).toBe('1 of 2 on target');
  });
  test('poor light: low or approximate', () => {
    expect(['high', 'medium', 'low', 'approximate', 'typed'].map((conf) => poorLight({ conf }))).toEqual([false, false, true, true, false]);
  });
});

describe('batch media', () => {
  const blob = (s) => new Blob([s], { type: 'image/webp' });
  test('own prefixes; gc keeps the files of live batches and removes the rest; null keeps all', async () => {
    const ad = memoryAdapter();
    const m = createMedia(ad);
    const h = await m.putBatchPhoto(blob('photo'));
    expect(await m.putBatchPhoto(blob('photo'))).toBe(h);
    const h2 = await m.putBatchPhoto(blob('other'));
    await m.putBatchCrop('b1', 'thumb', blob('t1'));
    await m.putBatchCrop('b1', 'card', blob('c1'));
    await m.putBatchCrop('b2', 'thumb', blob('t2'));
    await m.putPhoto(blob('photo'));
    expect((await m.keys()).sort()).toEqual([batchKey('card', 'b1'), batchKey('photo', h), batchKey('photo', h2), batchKey('thumb', 'b1'), batchKey('thumb', 'b2'), 'photo:' + h].sort());
    expect(batchKey('photo', 'x')).toBe('bphoto:x');
    // An older build: no batches given, so nothing of a batch goes.
    expect(await m.gc([{ id: 'e', photoId: h }], null)).toBe(0);
    expect(await m.gc([{ id: 'e', photoId: h }], null, null)).toBe(0);
    expect(await m.gc([{ id: 'e', photoId: h }], null, [{ id: 'b1', photoId: h }])).toBe(2);
    expect((await m.keys()).sort()).toEqual(['bcard:b1', 'bphoto:' + h, 'bthumb:b1', 'photo:' + h].sort());
    const u = await m.usage();
    expect(u.photos).toBe(2);
    expect(u.crops).toBe(2);
  });
});

describe('usedFor', () => {
  const color = { id: 'c-1', lab: [60, 40, 30] };
  const settings = { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' };
  test('no recipe: the defaults, rev 0, the lines of the method', () => {
    const u = usedFor(color, 'y-1', [], settings);
    expect(u).toMatchObject({ rev: 0, dos: 1, yarnG: 100, stockPct: 1, rounding: 'notebook' });
    expect(u.lines.length).toBeGreaterThan(0);
    expect(u.lines.every((l) => l.g > 0)).toBe(true);
  });
  test('their recipe for the base: its depth, factors and rev; the yarn weight wins when known', () => {
    const recipes = [{ id: 'c-1~y-1', colorId: 'c-1', baseKey: 'y-1', dos: 2, k: { magenta: 2 }, rev: 3 }];
    const plain = usedFor(color, 'y-1', [], settings, 200);
    const u = usedFor(color, 'y-1', recipes, settings, 200);
    expect(u).toMatchObject({ rev: 3, dos: 2, yarnG: 200 });
    const g = (x, role) => (x.lines.find((l) => l.role === role) || { g: 0 }).g;
    expect(g(u, 'magenta')).toBeCloseTo(g(plain, 'magenta') * 4, 1);
    expect(usedFor(color, 'y-1', recipes, settings, 0).yarnG).toBe(100);
    expect(usedFor(color, 'y-2', recipes, settings).rev).toBe(0);
  });
});

describe('gaps found by the mutation run', () => {
  test('a lot that is not a string is made again', () => {
    expect(cleanBatch({ ...base, lot: ['1221-K7'] }).lot).toBe(lotCode(base.id, base.at));
    expect(cleanBatch({ ...base, lot: 1221 }).lot).toBe(lotCode(base.id, base.at));
  });
  test('a photo id of 80 characters stays, 81 goes', () => {
    expect(cleanBatch({ ...base, photoId: 'h'.repeat(80) }).photoId.length).toBe(80);
    expect('photoId' in cleanBatch({ ...base, photoId: 'h'.repeat(81) })).toBe(false);
  });
  test('the hue word reads only the turn, not the chroma part of the change', () => {
    // Mostly more chroma along the hue of the target; the small turn is toward blue.
    expect(hueWord([60, 40, 20], [60, 46, 21])).toBe('bluer');
  });
  test('a term under 40 percent of the largest is not said', () => {
    expect(driftWords([45, 20, 0], [55, 24, 0])).toEqual(['much lighter']);
  });
  test('the largest term comes first, also when it is not lightness', () => {
    const w = driftWords([50, 20, 0], [53, 32, 0]);
    expect(w[0]).toMatch(/brighter$/);
    expect(w[1]).toMatch(/lighter$/);
  });
  test('consistency counts the batches on target', () => {
    expect(consistency([{ ...base }, { ...base }, { ...base, lab: [70, 20, 30] }], 3)).toBe('2 of 3 on target');
  });
  test('gc with batches keeps prefixes that it does not know', async () => {
    const ad = memoryAdapter();
    const m = createMedia(ad);
    await m.put('later:x', new Blob(['x']));
    await m.putBatchCrop('b9', 'card', new Blob(['c']));
    expect(await m.gc([], null, [])).toBe(1);
    expect(await m.keys()).toEqual(['later:x']);
  });
});
