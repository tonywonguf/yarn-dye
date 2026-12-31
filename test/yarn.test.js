import { describe, expect, test } from 'bun:test';
import { FIBERS, WEIGHTS, fiberLabel, weightLabel, weightFromWpi, cleanFibers, cleanYarn, yarnTitle, useSkeins, upsertYarn, removeYarn } from '../src/yarn.js';
import { SEARCH_FROM, blendSum, blendText, detailLine, fiberOrder, uptake, dyeWarnings, yarnGrams, totals, lengthIn, searchYarn, suggestions, usualFibers, rangeError, yarnErrors } from '../src/yarn-view.js';

const rios = { id: 'y1', brand: 'Malabrigo', name: 'Rios', fibers: [{ id: 'sw-merino', pct: 100 }], weight: 'worsted', g: 100, len: 210, unit: 'yd', skeins: 3, notes: 'soft, for hats' };
const sock = { id: 'y2', brand: 'Knit Picks', name: 'Bare Stroll', fibers: [{ id: 'sw-merino', pct: 75 }, { id: 'nylon', pct: 25 }], weight: 'fingering', g: 100, len: 462, unit: 'yd', skeins: 5 };
const cot = { id: 'y3', brand: 'Lion', name: 'Kitchen Cotton', fibers: [{ id: 'cotton', pct: 100 }], weight: 'worsted', g: 50, len: 80, unit: 'm', skeins: 2 };

describe('tables', () => {
  test('fibers and weights', () => {
    expect(FIBERS.length).toBe(18);
    expect(WEIGHTS.map((w) => w.id)).toEqual(['lace', 'fingering', 'sport', 'dk', 'worsted', 'aran', 'bulky', 'super-bulky', 'jumbo']);
    expect(fiberLabel('bamboo')).toBe('bamboo viscose');
    expect(fiberLabel('qiviut')).toBe('qiviut');
    expect(weightLabel('dk')).toBe('DK');
    expect(weightLabel('nope')).toBe('');
  });
  test('weight from wraps per inch', () => {
    expect(weightFromWpi(22)).toBe('lace');
    expect(weightFromWpi(18)).toBe('lace');
    expect(weightFromWpi(17)).toBe('fingering');
    expect(weightFromWpi(14)).toBe('fingering');
    expect(weightFromWpi(12)).toBe('sport');
    expect(weightFromWpi(11)).toBe('dk');
    expect(weightFromWpi(9)).toBe('worsted');
    expect(weightFromWpi(8)).toBe('aran');
    expect(weightFromWpi(7)).toBe('bulky');
    expect(weightFromWpi(5)).toBe('super-bulky');
    expect(weightFromWpi(3)).toBe('jumbo');
    expect(weightFromWpi(0)).toBe('');
    expect(weightFromWpi(NaN)).toBe('');
  });
});

describe('cleaning', () => {
  test('fibers: known ids, whole percents, duplicates summed, at most 6', () => {
    expect(cleanFibers(null)).toEqual([]);
    expect(cleanFibers([{ id: 'wool', pct: 60.4 }, { id: 'wool', pct: 20 }, { id: 'x', pct: 20 }, { id: 'silk', pct: 0 }, { id: 'silk', pct: 101 }, { id: 'nylon', pct: 'a' }, null])).toEqual([{ id: 'wool', pct: 80 }]);
    expect(cleanFibers([{ id: 'wool', pct: 1 }, { id: 'silk', pct: 100 }])).toEqual([{ id: 'wool', pct: 1 }, { id: 'silk', pct: 100 }]);
    expect(cleanFibers([{ id: 'wool', pct: 70 }, { id: 'wool', pct: 70 }])).toEqual([{ id: 'wool', pct: 100 }]);
    const seven = ['wool', 'silk', 'nylon', 'alpaca', 'mohair', 'yak', 'angora'].map((id) => ({ id, pct: 10 }));
    expect(cleanFibers(seven).length).toBe(6);
  });
  test('yarn: needs an id and a brand or name; clamps numbers', () => {
    expect(cleanYarn(null)).toBe(null);
    expect(cleanYarn({ id: '' , name: 'a' })).toBe(null);
    expect(cleanYarn({ id: 5, name: 'a' })).toBe(null);
    expect(cleanYarn({ id: 'a', brand: '  ', name: '' })).toBe(null);
    const y = cleanYarn({ id: 'a', brand: ' Brand ', fibers: [{ id: 'wool', pct: 100 }], weight: 'huge', wpi: 99, g: 100.04, len: 210.6, unit: 'feet', skeins: -1, photo: 'yes', notes: 'x'.repeat(600) });
    expect(y).toEqual({ id: 'a', brand: 'Brand', name: '', fibers: [{ id: 'wool', pct: 100 }], weight: '', wpi: null, g: 100, len: 211, unit: 'yd', skeins: 0, photo: false, notes: 'x'.repeat(500) });
    const z = cleanYarn({ ...rios, unit: 'm', wpi: 9, skeins: 2.555, photo: true, g: 0.05, len: 0.5 });
    expect(z.unit).toBe('m');
    expect(z.wpi).toBe(9);
    expect(z.skeins).toBe(2.56);
    expect(z.photo).toBe(true);
    expect(z.g).toBe(null);
    expect(z.len).toBe(null);
    expect(z.weight).toBe('worsted');
    expect(cleanYarn({ id: 'a', name: 'n', skeins: 1000 }).skeins).toBe(0);
    expect(cleanYarn({ id: 'a', name: 'n', skeins: 999, g: 5000, len: 20000, wpi: 60 })).toMatchObject({ skeins: 999, g: 5000, len: 20000, wpi: 60 });
    expect(cleanYarn({ id: 'a', name: 'n', g: 5001, len: 20001, wpi: 0.5 })).toMatchObject({ g: null, len: null, wpi: null });
    expect(cleanYarn({ id: 'a', name: 'n', g: 0.1, len: 1, wpi: 1 })).toMatchObject({ g: 0.1, len: 1, wpi: 1 });
    expect(cleanYarn({ id: 'a', name: 'n'.repeat(70), brand: 'b'.repeat(50) })).toMatchObject({ name: 'n'.repeat(60), brand: 'b'.repeat(40) });
  });
});

describe('text', () => {
  test('blend and title', () => {
    expect(blendSum(sock.fibers)).toBe(100);
    expect(blendText(sock.fibers)).toBe('75% superwash merino, 25% nylon');
    expect(yarnTitle(rios)).toBe('Malabrigo Rios');
    expect(yarnTitle({ brand: '', name: 'Mystery' })).toBe('Mystery');
  });
});

describe('dye warnings', () => {
  test('uptake shares', () => {
    expect(uptake(sock.fibers)).toEqual({ good: 0, fast: 100, none: 0 });
    expect(uptake([{ id: 'wool', pct: 50 }, { id: 'cotton', pct: 30 }, { id: 'nylon', pct: 20 }])).toEqual({ good: 50, fast: 20, none: 30 });
    expect(uptake([{ id: 'unknown', pct: 40 }])).toEqual({ good: 40, fast: 0, none: 0 });
  });
  test('good fibers: no warning', () => {
    expect(dyeWarnings([{ id: 'merino', pct: 70 }, { id: 'silk', pct: 30 }])).toEqual([]);
    expect(dyeWarnings([])).toEqual([]);
  });
  test('all cotton: will not color', () => {
    expect(dyeWarnings(cot.fibers)).toEqual([{ level: 'none', text: 'Acid dye will not color this yarn. Cotton needs a fiber-reactive dye instead.' }]);
    expect(dyeWarnings([{ id: 'cotton', pct: 60 }, { id: 'linen', pct: 40 }])[0]).toEqual({ level: 'none', text: 'Acid dye will not color this yarn. Cotton and linen need a fiber-reactive dye instead.' });
  });
  test('part cotton: lighter, heathered', () => {
    const w = dyeWarnings([{ id: 'wool', pct: 50 }, { id: 'cotton', pct: 30 }, { id: 'acrylic', pct: 20 }]);
    expect(w).toEqual([{ level: 'part', text: 'About 50% of this yarn is cotton and acrylic, which acid dye does not color. Expect a lighter, heathered result.' }]);
  });
  test('superwash and nylon: fast', () => {
    expect(dyeWarnings(sock.fibers)).toEqual([{ level: 'fast', text: 'Superwash merino and nylon take acid dye fast. Add the dye slowly and stir, or it can go on uneven.' }]);
    expect(dyeWarnings([{ id: 'nylon', pct: 20 }, { id: 'wool', pct: 80 }])[0].text).toBe('Nylon takes acid dye fast. Add the dye slowly and stir, or it can go on uneven.');
    const three = dyeWarnings([{ id: 'sw-wool', pct: 40 }, { id: 'sw-merino', pct: 40 }, { id: 'nylon', pct: 20 }])[0].text;
    expect(three.startsWith('Superwash wool, superwash merino and nylon take')).toBe(true);
  });
  test('both kinds', () => {
    const w = dyeWarnings([{ id: 'cotton', pct: 50 }, { id: 'nylon', pct: 50 }]);
    expect(w.map((x) => x.level)).toEqual(['part', 'fast']);
  });
});

describe('amounts', () => {
  test('grams for skeins', () => {
    expect(yarnGrams(rios, 2)).toBe(200);
    expect(yarnGrams(rios, 1.5)).toBe(150);
    expect(yarnGrams({ g: 33.33 }, 3)).toBe(100);
    expect(yarnGrams({ g: null }, 2)).toBe(null);
    expect(yarnGrams(rios, 0)).toBe(null);
    expect(yarnGrams(null, 2)).toBe(null);
  });
  test('totals', () => {
    expect(totals([rios, sock, cot])).toEqual({ skeins: 10, grams: 900 });
    expect(totals([{ skeins: 1.5, g: null }, { skeins: 0.25, g: 10.4 }])).toEqual({ skeins: 1.75, grams: 3 });
    expect(totals([])).toEqual({ skeins: 0, grams: 0 });
  });
  test('length in yd or m', () => {
    expect(lengthIn(rios, 'yd')).toBe(210);
    expect(lengthIn(rios, 'm')).toBe(192);
    expect(lengthIn(cot, 'yd')).toBe(87);
    expect(lengthIn(cot, 'm')).toBe(80);
    expect(lengthIn({ len: null, unit: 'yd' }, 'm')).toBe(null);
  });
});

describe('search', () => {
  const all = [rios, sock, cot].map(cleanYarn);
  test('words must all match', () => {
    expect(searchYarn(all, '').length).toBe(3);
    expect(searchYarn(all, 'MERINO').map((y) => y.id)).toEqual(['y1', 'y2']);
    expect(searchYarn(all, 'merino nylon').map((y) => y.id)).toEqual(['y2']);
    expect(searchYarn(all, 'hats').map((y) => y.id)).toEqual(['y1']);
    expect(searchYarn(all, 'worsted').map((y) => y.id)).toEqual(['y1', 'y3']);
    expect(searchYarn(all, 'lion').map((y) => y.id)).toEqual(['y3']);
    expect(searchYarn(all, 'stroll').map((y) => y.id)).toEqual(['y2']);
    expect(searchYarn(all, 'zebra')).toEqual([]);
  });
  test('no search text shows all', () => {
    expect(searchYarn(all, undefined).length).toBe(3);
    expect(searchYarn(all, 'cotton').map((y) => y.id)).toEqual(['y3']);
    expect(searchYarn(all, 'malabrigo worsted').map((y) => y.id)).toEqual(['y1']);
  });
  test('the search shows from 9 yarns', () => {
    expect(SEARCH_FROM).toBe(9);
  });
  test('suggestions: most used first, then a to z', () => {
    const ys = [{ brand: 'Malabrigo' }, { brand: 'Knit Picks' }, { brand: 'Malabrigo' }, { brand: '' }, { brand: 'Cascade' }];
    expect(suggestions(ys, 'brand')).toEqual(['Malabrigo', 'Cascade', 'Knit Picks']);
  });
});

describe('list changes', () => {
  const all = [rios, sock].map(cleanYarn);
  test('use skeins, never below zero', () => {
    expect(useSkeins(all, 'y1', 2)[0].skeins).toBe(1);
    expect(useSkeins(all, 'y1', 5)[0].skeins).toBe(0);
    expect(useSkeins(all, 'y1', 0.5)[0].skeins).toBe(2.5);
    expect(useSkeins(all, 'y1', 2)[1]).toBe(all[1]);
    expect(useSkeins(all, 'nope', 1)).toBe(all);
    expect(useSkeins(all, 'y1', 0)).toBe(all);
    expect(useSkeins(all, 'y1', -1)).toBe(all);
  });
  test('upsert and remove', () => {
    const a = upsertYarn(all, { ...rios, skeins: 7 });
    expect(a.length).toBe(2);
    expect(a[0].skeins).toBe(7);
    const b = upsertYarn(all, cot);
    expect(b.map((y) => y.id)).toEqual(['y1', 'y2', 'y3']);
    expect(b[2].unit).toBe('m');
    expect(upsertYarn(all, { id: 'bad' })).toBe(all);
    expect(removeYarn(b, 'y2').map((y) => y.id)).toEqual(['y1', 'y3']);
  });
});

describe('the limits of the form are the limits of the shelf', () => {
  test('a number inside the limits has no error, and the shelf keeps it', () => {
    for (const [k, vals] of [['g', [0.1, 100, 5000]], ['len', [1, 200, 20000]], ['wpi', [1, 14, 60]], ['skeins', [0, 1.5, 999]]]) {
      for (const v of vals) expect([k, v, rangeError(k, v), cleanYarn({ id: 'a', name: 'b', [k]: v })[k]]).toEqual([k, v, '', v]);
      expect(rangeError(k, null)).toBe('');
    }
  });
  test('a number outside says the limits', () => {
    expect(rangeError('skeins', 1000)).toBe('Skeins on hand must be from 0 to 999.');
    expect(rangeError('skeins', -1)).toBe('Skeins on hand must be from 0 to 999.');
    expect(rangeError('g', 0.05)).toBe('Grams per skein must be from 0.1 to 5000.');
    expect(rangeError('len', 0.5)).toBe('Length must be from 1 to 20000.');
    expect(rangeError('wpi', 61)).toBe('Wraps per inch must be from 1 to 60.');
  });
});

describe('the short yarn form', () => {
  const ids = (blend) => usualFibers(blend).map((f) => f.id);
  test('shows the four usual fibers, in the order of the full list', () => {
    expect(ids([])).toEqual(['merino', 'wool', 'sw-merino', 'nylon']);
  });
  test('a fiber of the blend always shows', () => {
    expect(ids([{ id: 'cotton', pct: 50 }, { id: 'merino', pct: 50 }])).toEqual(['merino', 'wool', 'sw-merino', 'nylon', 'cotton']);
  });
  test('the fibers that the user sees keep their place when more come', () => {
    const shown = ids([]);
    const all = fiberOrder(shown, FIBERS);
    expect(all.slice(0, 4)).toEqual(shown);
    expect([...all].sort()).toEqual(FIBERS.map((x) => x.id).sort());
    expect(fiberOrder(shown, [{ id: 'yak' }, { id: 'wool' }])).toEqual([...shown, 'yak']);
  });
  const f = { wpi: '', len: '', unit: 'yd', weight: '', notes: '' };
  test('the line of the fold says what is inside when nothing is filled in', () => {
    expect(detailLine(f, false)).toBe('photo, weight, length, notes');
    expect(detailLine({ ...f, wpi: ' ', len: '  ', notes: ' \n' }, false)).toBe('photo, weight, length, notes');
  });
  test('the line of the fold says what is filled in', () => {
    expect(detailLine({ ...f, weight: 'fingering', len: ' 462 ' }, false)).toBe('fingering · 462 yd');
    expect(detailLine({ wpi: '14', len: '400', unit: 'm', weight: 'dk', notes: 'x' }, true)).toBe('photo · DK · 14 wraps · 400 m · notes');
    expect(detailLine(f, true)).toBe('photo');
  });
});

describe('the mistakes in the yarn form', () => {
  const f = { brand: 'Lion', name: 'Wool', fibers: [], g: '', len: '', wpi: '' };
  const n = { g: null, len: null, wpi: null, skeins: 1 };
  test('a good form has none', () => {
    expect(yarnErrors(f, n)).toEqual([]);
    expect(yarnErrors({ ...f, brand: ' ' }, n)).toEqual([]);
    expect(yarnErrors({ ...f, name: '' }, n)).toEqual([]);
    expect(yarnErrors({ ...f, fibers: [{ id: 'silk', pct: 100 }], g: '100', len: '200', wpi: '14' }, { g: 100, len: 200, wpi: 14, skeins: 0 })).toEqual([]);
  });
  test('each mistake names its field, in the order of the form', () => {
    const bad = yarnErrors({ brand: ' ', name: '', fibers: [{ id: 'silk', pct: 50 }, { id: 'nylon', pct: 0 }], g: 'x', len: 'x', wpi: 'x' }, { g: null, len: null, wpi: null, skeins: null });
    expect(bad).toEqual([
      { field: 'name', text: 'Give it a brand or a name.' },
      { field: 'blend', text: 'The blend is at 50%. Make it add up to 100%.' },
      { field: 'pct', text: 'Give each fiber a percent, or tap it again to take it out.' },
      { field: 'g', text: 'Grams per skein must be a number above 0.' },
      { field: 'len', text: 'Length must be a number above 0.' },
      { field: 'wpi', text: 'Wraps per inch must be a number above 0.' },
      { field: 'skeins', text: 'Skeins on hand must be a number, like 2 or 1.5.' },
    ]);
  });
  test('a fiber with 0 percent is a mistake although the blend is 100', () => {
    expect(yarnErrors({ ...f, fibers: [{ id: 'silk', pct: 100 }, { id: 'nylon', pct: 0 }] }, n).map((e) => e.field)).toEqual(['pct']);
    expect(yarnErrors({ ...f, fibers: [{ id: 'silk', pct: 99 }, { id: 'nylon', pct: 1 }] }, n)).toEqual([]);
  });
  test('a number outside the limits names its field one time', () => {
    const out = yarnErrors({ ...f, g: '9000', len: '30000', wpi: '61' }, { g: 9000, len: 30000, wpi: 61, skeins: 1000 });
    expect(out.map((e) => e.field)).toEqual(['g', 'len', 'wpi', 'skeins']);
    expect(out[0].text).toBe(rangeError('g', 9000));
    expect(yarnErrors({ ...f, g: '0' }, { ...n, g: 0 }).map((e) => [e.field, e.text])).toEqual([
      ['g', 'Grams per skein must be a number above 0.'],
      ['g', 'Grams per skein must be from 0.1 to 5000.'],
    ]);
  });
});
