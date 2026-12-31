// The yarn preview is made of data modules (src/knit/data). A new fiber, yarn, stitch or item is plain data, and the engine takes
// it as it is. A wrong module says in words what is wrong.
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { withoutComments } from '../scripts/structure.mjs';
import { MODULES } from '../src/knit/data/index.js';
import { ANSWERS, GRAYS, SIZES } from '../src/knit/data/answers.js';
import FIRST from '../src/knit/data/first.js';
import { absorbance, linearHex } from '../src/knit/dye.js';
import { drawn } from '../src/knit/engine/shape.js';
import { answerWish } from '../src/knit/prepare.js';
import { problems, registry, skeinFrom } from '../src/knit/schema.js';

const lib = registry(MODULES);
const LINES = [{ hex: '#E5197E', dosPct: 1 }];
const recipe = (more = {}) => ({ yarn: 'merino-dk', style: 'solid', seed: 3, parts: [{ share: 1, lines: LINES }], ...more });

describe('the modules of the app', () => {
  test.each(Object.keys(MODULES))('%s: each one has the right shape', (kind) => {
    expect(MODULES[kind].length).toBeGreaterThan(7);
    expect(MODULES[kind].flatMap((m) => problems(kind, m))).toEqual([]);
  });
  test('each file in a folder is in the list', () => {
    for (const [kind, list] of Object.entries(MODULES)) {
      const files = readdirSync(new URL(`../src/knit/data/${kind}`, import.meta.url)).filter((f) => !f.startsWith('_'));
      expect(files.map((f) => f.replace('.js', '')).sort()).toEqual(list.map((m) => m.id).sort());
    }
  });
  test('what one module names is there: the fibers of a yarn, the values of an option', () => {
    for (const y of lib.yarns.values()) {
      for (const f of y.fibers) expect([y.id, lib.fibers.has(f.id)]).toEqual([y.id, true]);
      expect(y.fibers.reduce((a, f) => a + f.pct, 0)).toBe(100);
    }
    for (const it of lib.items.values()) for (const o of Object.values(it.options || {})) expect([it.id, o.list.includes(o.start)]).toEqual([it.id, true]);
  });
  test('the measured answers: one light for each gray, more light for a lighter gray', () => {
    expect(Object.keys(ANSWERS).filter((id) => !lib.stitches.has(id))).toEqual([]);
    for (const id of ['stockinette', 'rib', 'garter', 'single', 'double', 'granny', 'tuft']) expect(Object.keys(ANSWERS)).toContain(id);
    for (const { live, bare, still } of Object.values(ANSWERS)) {
      for (const mode of [live, bare, still]) expect(mode).toHaveLength(SIZES.length);
      for (const list of [GRAYS, ...live, ...bare, ...still]) {
        expect(list).toHaveLength(GRAYS.length);
        list.forEach((x, i) => expect(x).toBeGreaterThan(i ? list[i - 1] : 0));
      }
    }
    SIZES.forEach((x, i) => expect(x).toBeGreaterThan(i ? SIZES[i - 1] : 0));
  });
  test('the sizes of the first pictures: known items, and parts from 0 to 1', () => {
    for (const [id, size] of Object.entries(FIRST)) {
      expect([id, lib.items.has(id), size.length]).toEqual([id, true, 2]);
      for (const x of size) expect(x > 0 && x <= 1.2).toBe(true);
    }
  });
});

describe('one of each: a new module works with no change in the engine', () => {
  const QIVIUT = { id: 'qiviut', label: 'qiviut', base: '#B9A591', frost: 0.03, keep: 0.8, uneven: 1, sheen: { strength: 0.1, rough: 0.4, shift: 0.1 }, edge: 0.5, streak: 0.8, halo: { density: 1, length: 0.6, curl: 1 } };
  const LACE = { id: 'qiviut-lace', label: 'qiviut lace', weight: 'lace', fibers: [{ id: 'qiviut', pct: 100 }], plies: 2, twist: 2, depth: 0.7, radius: 0.05, per100: 700 };
  const MOSS = {
    id: 'moss', label: 'moss', craft: 'knit', uses: 4,
    shape: drawn({ cols: 2, rows: 2, points: 12, w: 4.26, h: 3.2, at: (r, c) => ({ at: (t) => [t, 0.5 + 0.4 * Math.sin(t * Math.PI), ((r + c) % 2 ? -1 : 1) * Math.sin(t * Math.PI * 2)] }) }),
  };
  const end = (y) => ({ form: 'flat', stitch: 'moss', slot: 'ends', wide: { is: 'width' }, high: 4, place: { at: [0, y, 0] } });
  const SCARF = {
    id: 'scarf', label: 'scarf', craft: 'knit',
    slots: [{ id: 'middle', label: 'scarf' }, { id: 'ends', label: 'ends' }, { id: 'pin', label: 'pin', fixed: '#C04030', size: 0.6, gloss: 1 }],
    options: { width: { label: 'width', unit: 'cm', list: [12, 18], start: 18, from: 5, to: 40 } },
    parts: [end(-17), { form: 'flat', stitch: 'moss', slot: 'middle', wide: { is: 'width' }, high: 30 }, end(17), { form: 'round', stitch: 'bead', slot: 'pin', profile: [[0.6, -0.6], [0.6, 0.6]], place: { at: [0, 0, 1] } }],
    view: { az: 0, el: 1 },
  };
  const more = registry({ ...MODULES, fibers: [...MODULES.fibers, QIVIUT], yarns: [...MODULES.yarns, LACE], stitches: [...MODULES.stitches, MOSS], items: [...MODULES.items, SCARF] });
  const skeins = [recipe({ yarn: 'qiviut-lace' }), recipe({ yarn: 'qiviut-lace', parts: [{ share: 1, color: '#2B6E6A' }] })];
  const made = answerWish(more, { item: 'scarf', skeins });
  const moss = made.groups.find((g) => g.stitch === 'moss');

  test('the fiber gives its color and its halo to a skein', () => {
    const s = skeinFrom(more, skeins[0]);
    expect(s.yarn.label).toBe('qiviut lace');
    expect(s.fiber.halo.length).toBeCloseTo(0.6, 9);
    expect(s.fiber.keep).toBeCloseTo(0.8, 9);
    s.fiber.base.forEach((x, i) => expect(x).toBeCloseTo(linearHex('#B9A591')[i], 9));
  });
  test('the item has the new stitch in its full size, and it says its gauge', () => {
    expect(made.item).toBe('scarf');
    expect(made.coarse).toBe(1);
    expect(moss.dims.r).toBeCloseTo(0.05, 9);
    const columns = Math.round(18 / moss.dims.w);
    const rows = [4, 30, 4].map((cm) => Math.round(cm / moss.dims.h));
    expect(moss.packed.n).toBe(columns * (rows[0] + rows[1] + rows[2]));
    expect(moss.dims.h / moss.dims.w).toBeCloseTo(3.2 / 4.26, 9);
    expect(Math.abs(made.per10 - 10 / moss.dims.w)).toBeLessThanOrEqual(0.25);
    expect(made.hi[1] - made.lo[1]).toBeGreaterThan(37.5);
    expect(made.hi[1] - made.lo[1]).toBeLessThan(38.5);
    expect(made.hi[0] - made.lo[0]).toBeGreaterThan(17.5);
  });
  test('the points of the new stitch come with the answer, one time', () => {
    expect(Object.keys(made.tables).sort()).toEqual(['bead', 'moss']);
    expect(made.tables.moss).toMatchObject({ cols: 2, rows: 2, points: 12, free: false });
    expect(made.tables.moss.data.every(Number.isFinite)).toBe(true);
    expect(Object.keys(answerWish(more, { item: 'scarf', skeins }, ['moss']).tables)).toEqual(['bead']);
    expect(Object.keys(answerWish(more, { item: 'scarf', skeins }, ['moss', 'bead', 'rib']).tables)).toEqual([]);
  });
  test('both colors and the pin have their own picture, and only the two yarns take wool', () => {
    expect(made.picture.layers).toBe(3);
    expect(made.runs[0] / made.runs[1]).toBeCloseTo(30 / 8, 1);
    expect(made.runs[0] / 100).toBeGreaterThan(80);
    const { data, w, h } = made.picture;
    const color = (layer) => Array.from(data.slice(layer * w * h * 4, layer * w * h * 4 + 3));
    expect(color(0)[0]).toBeGreaterThan(color(0)[1] + 40); // pink
    expect(color(1)[1]).toBeGreaterThan(color(1)[0] + 40); // teal
    expect(color(2)).toEqual([0xc0, 0x40, 0x30]);
  });
  test('their choice for an option goes to each part that asks for it', () => {
    const slim = answerWish(more, { item: 'scarf', skeins, choice: { width: 9 } });
    const n = slim.groups.find((g) => g.stitch === 'moss').packed.n;
    expect(n / moss.packed.n).toBeCloseTo(0.5, 1);
  });
  test('an item that is gone gives the first item of the list', () => {
    expect(answerWish(lib, { item: 'gone', skeins: [recipe()] }).item).toBe([...lib.items.keys()][0]);
  });
});

test('no file of the engine names a fiber, a yarn, a stitch or an item', () => {
  const ids = new Set(Object.values(MODULES).flatMap((list) => list.map((m) => m.id)));
  const dir = new URL('../src/knit/engine/', import.meta.url);
  const files = readdirSync(dir);
  expect(files.length).toBeGreaterThan(10);
  const found = files.flatMap((f) => [...withoutComments(readFileSync(new URL(f, dir), 'utf8')).matchAll(/'([\w-]+)'/g)].filter(([, word]) => ids.has(word)).map(([, word]) => `${f}: ${word}`));
  expect(found).toEqual([]);
});

describe('a wrong module says in words what is wrong', () => {
  const merino = lib.fibers.get('merino');
  const sock = lib.yarns.get('sock');
  const rib = lib.stitches.get('rib');
  const swatch = lib.items.get('swatch-knit');
  const [part] = swatch.parts;
  test.each([
    ['fibers', { ...merino, base: 'white' }, '"base" must be a color like #F4EDE0'],
    ['fibers', { ...merino, base: '#F4EDE0F' }, '"base" must be a color'],
    ['fibers', { ...merino, base: 'x#F4EDE0' }, '"base" must be a color'],
    ['fibers', { ...merino, keep: 9 }, '"keep" must be a number from 0 to 1.5'],
    ['fibers', { ...merino, keep: '1' }, '"keep" must be a number'],
    ['fibers', { ...merino, keep: Number.NaN }, '"keep" must be a number'],
    ['fibers', { ...merino, keep: undefined }, '"keep" must be a number'],
    ['fibers', { ...merino, halo: { density: 1, length: 9, curl: 0 } }, '"halo" "length" must be a number from 0 to 3'],
    ['fibers', { ...merino, halo: null }, '"halo" must be an object'],
    ['fibers', { ...merino, halo: 'long' }, '"halo" must be an object'],
    ['fibers', { ...merino, id: 7 }, '"id" must be a text'],
    ['yarns', { ...sock, held: 9 }, '"held" must be a number from 1 to 4'],
    ['yarns', { ...sock, fibers: [] }, '"fibers" must be a list with at least 1'],
    ['yarns', { ...sock, fibers: 'wool' }, '"fibers" must be a list'],
    ['yarns', { ...sock, fibers: [{ id: 'merino', pct: 50 }, { id: 'silk', pct: 0 }] }, '"fibers" item 1 "pct" must be a number from 1 to 100'],
    ['placements', { ...lib.placements.get('solid'), method: 'magic' }, '"method" must be one of: immersion, paint, sprinkle, sections, before-spinning'],
    ['placements', { ...lib.placements.get('solid'), field: 1 }, '"field" must be a function'],
    ['placements', { ...lib.placements.get('solid'), byPly: 'yes' }, '"byPly" must be one of: true, false'],
    ['stitches', { ...rib, shape: { ...rib.shape, points: 1 } }, '"shape" "points" must be a number from 2 to 200'],
    ['stitches', { ...rib, craft: 'sewn' }, '"craft" must be one of: knit, crochet, any'],
    ['stitches', { ...rib, pick: 'first' }, '"pick" must be a function'],
    ['items', { ...swatch, label: '' }, '"label" must be a text'],
    ['items', { ...swatch, craft: 'any' }, '"craft" must be one of: knit, crochet'],
    ['items', { ...swatch, pieces: [] }, '"pieces" must be a function'],
    ['items', { ...swatch, slots: [] }, '"slots" must be a list with at least 1'],
    ['items', { ...swatch, slots: [swatch.slots[0], { id: 'x' }] }, '"slots" item 1 "label" must be a text'],
    ['items', { ...swatch, slots: [{ id: 'x', label: 'x', fixed: 'red' }] }, '"slots" item 0 "fixed" must be a color'],
    ['items', { ...swatch, order: -1 }, '"order" must be a number'],
    ['items', { ...swatch, parts: [{ ...part, form: 'cube' }] }, '"parts" item 0 "form" must be one of: flat, round'],
    ['items', { ...swatch, parts: [{ ...part, stitch: undefined }] }, '"parts" item 0 "stitch" must be a text'],
    ['items', { ...swatch, options: { width: { label: 'width', list: [], start: 1 } } }, '"options" "width" "list" must be a list with at least 1'],
    ['items', { ...swatch, options: { width: { label: 'width', list: [1] } } }, '"options" "width" "start" must be there'],
    ['items', { ...swatch, options: 4 }, '"options" must be an object'],
    ['items', { ...swatch, view: { az: 0, el: 0, at: [1, 2] } }, '"view" "at" must be a list with at least 3'],
  ])('%s %#', (kind, m, says) => {
    const all = problems(kind, m);
    expect(all).toHaveLength(1);
    expect(all[0]).toContain(`${kind} "${m.id}": `);
    expect(all[0]).toContain(says);
  });
  test('the ends of a range are good', () => {
    for (const keep of [0, 1.5]) expect(problems('fibers', { ...merino, keep })).toEqual([]);
    for (const held of [1, 4, undefined]) expect(problems('yarns', { ...sock, held })).toEqual([]);
    expect(problems('items', { ...swatch, parts: [{ ...part, stitch: 'rib' }] })).toEqual([]);
  });
  test('each problem of a module is in the list, and no module at all is one for each rule', () => {
    expect(problems('fibers', { ...merino, keep: 9, frost: -1 })).toHaveLength(2);
    expect(problems('yarns', undefined).length).toBeGreaterThan(5);
    expect(problems('hats', {})).toEqual(['"hats" is not a kind of module']);
  });
  test('the registry stops at a wrong module and at two of the same id, and keeps the order of the lists', () => {
    expect(() => registry({ fibers: [{ ...merino, base: 'x' }] })).toThrow('fibers "merino": "base"');
    expect(() => registry({ fibers: [merino, merino] })).toThrow('two fibers have the same id');
    const some = [{ ...merino, id: 'c' }, { ...merino, id: 'b', order: 501 }, { ...merino, id: 'a', order: 3 }, { ...merino, id: 'd', order: 499 }, { ...merino, id: 'e', order: 0 }];
    expect([...registry({ fibers: some }).fibers.keys()]).toEqual(['e', 'a', 'd', 'c', 'b']);
    expect(problems('items', { ...lib.items.get('beanie'), stands: false, closed: false, stuffed: false })).toEqual([]);
    expect([...lib.items.keys()].slice(0, 3)).toEqual(['swatch-knit', 'swatch-crochet', 'beanie']);
  });
});

describe('from a wish to a skein', () => {
  test('an id that is gone falls back, so an old link still opens', () => {
    const s = skeinFrom(lib, recipe({ yarn: 'gone', style: 'gone' }));
    expect(s.yarn).toBe([...lib.yarns.values()][0]);
    expect(s.placement.id).toBe('solid');
    expect(s.touch).toEqual({});
    expect(s.seed).toBe(3);
  });
  test('their own yarn goes first. The dyes of a part add up', () => {
    const own = { ...lib.yarns.get('sock'), id: 'own-1', label: 'mine' };
    const lines = [...LINES, { hex: '#FFC20E', dosPct: 2 }];
    const s = skeinFrom(lib, recipe({ own, style: 'kettle', parts: [{ share: 2, lines }], touch: { level: 0.5 } }));
    expect(s.yarn).toBe(own);
    expect(s.placement.id).toBe('kettle');
    expect(s.touch.level).toBe(0.5);
    expect(s.parts[0].share).toBe(2);
    expect(s.parts[0].k).toEqual(absorbance(lines));
    expect(s.parts[0].lines.map((l) => [l.hex, l.amount])).toEqual([['#E5197E', 1], ['#FFC20E', 2]]);
    s.parts[0].lines.reduce((a, l) => a.map((x, i) => x + l.k[i]), [0, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo(s.parts[0].k[i], 9));
  });
});
