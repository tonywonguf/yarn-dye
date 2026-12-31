import { expect, test } from 'bun:test';
import { recipeId, clampK, depthFits, cleanK, cleanRecipe, cleanRecipes, recipeFor, keepRecipe, sameRecipe, stepK, kWords, basesOf, uptakeClass, uptakeLine, K_MIN, K_MAX } from '../src/recipes.js';
import { recipe } from '../src/recipe.js';
import { createStore, KINDS2 } from '../src/store.js';
import { createData } from '../src/data.js';
import { buildExport, mergeImport, parseImport } from '../src/archive.js';

const R = (o = {}) => ({ id: 'k-1~y-1', colorId: 'k-1', baseKey: 'y-1', base: 'Merino Sock', dos: 1.5, k: { magenta: 1.1 }, rev: 2, ...o });
const mem = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('recipe id joins the color id and the base key', () => {
  expect(recipeId('k-1', 'y-9')).toBe('k-1~y-9');
});

test('factors: clamped to 0.5..2, rounded to 0.01, a factor of 1 and unknown roles dropped', () => {
  expect(clampK(0.1)).toBe(K_MIN);
  expect(clampK(5)).toBe(K_MAX);
  expect(clampK(0.5)).toBe(0.5);
  expect(clampK(2)).toBe(2);
  expect(clampK(1.234)).toBe(1.23);
  expect(clampK('x')).toBe(1);
  expect(clampK(NaN)).toBe(1);
  expect(cleanK({ cyan: 1, magenta: 1.1, green: 1.5, black: 9 })).toEqual({ magenta: 1.1, black: 2 });
  expect(cleanK(null)).toEqual({});
  expect(cleanK('x')).toEqual({});
  expect(cleanK({ yellow: undefined })).toEqual({});
});

test('cleanRecipe keeps a good recipe and refuses a bad one', () => {
  expect(cleanRecipe(R())).toEqual(R());
  expect(cleanRecipe(null)).toBe(null);
  expect(cleanRecipe('x')).toBe(null);
  expect(cleanRecipe(R({ id: 'k-1~y-2' }))).toBe(null);
  expect(cleanRecipe(R({ colorId: 5 }))).toBe(null);
  expect(cleanRecipe(R({ colorId: 'k 1', id: 'k 1~y-1' }))).toBe(null);
  expect(cleanRecipe(R({ baseKey: '', id: 'k-1~' }))).toBe(null);
  expect(cleanRecipe(R({ baseKey: 7 }))).toBe(null);
  expect(cleanRecipe(R({ dos: 0 }))).toBe(null);
  expect(cleanRecipe(R({ dos: 0.01 }))).not.toBe(null);
  expect(cleanRecipe(R({ dos: 20 }))).not.toBe(null);
  expect(cleanRecipe(R({ dos: 20.5 }))).toBe(null);
  expect(cleanRecipe(R({ dos: '1' }))).toBe(null);
  const long = 'x'.repeat(81);
  expect(cleanRecipe(R({ colorId: long, id: long + '~y-1' }))).toBe(null);
});

test('cleanRecipe: base trimmed to 60, rev a whole number, from optional, unknown fields kept while they fit', () => {
  const c = cleanRecipe(R({ base: '  Merino   ' + 'x'.repeat(80), rev: 1.5, from: 'b-1', future: { a: 1 }, big: 'y'.repeat(4000) }));
  expect(c.base.length).toBe(60);
  expect(c.base.startsWith('Merino x')).toBe(true);
  expect(c.rev).toBe(0);
  expect(c.from).toBe('b-1');
  expect(c.future).toEqual({ a: 1 });
  expect(c.big).toBeUndefined();
  expect(cleanRecipe(R({ rev: -1 })).rev).toBe(0);
  expect(cleanRecipe(R({ rev: 3 })).rev).toBe(3);
  expect(cleanRecipe(R({ base: 5 })).base).toBe('');
  expect(cleanRecipe(R({ from: 'x'.repeat(81) })).from).toBeUndefined();
  expect(cleanRecipe(R({ from: 3 })).from).toBeUndefined();
  expect(cleanRecipe(R({ dos: 1.234 })).dos).toBe(1.23);
  expect(cleanRecipes([R(), null, R({ dos: -1 })])).toEqual([R()]);
  expect(cleanRecipes('x')).toEqual([]);
});

test('recipeFor: the stored recipe, else their default depth and all factors 1', () => {
  const list = [R()];
  expect(recipeFor('k-1', 'y-1', list, { dosPct: 2 })).toEqual({ dos: 1.5, k: { magenta: 1.1 }, jars: null, rev: 2, stored: true });
  expect(recipeFor('k-1', 'y-2', list, { dosPct: 2 })).toEqual({ dos: 2, k: {}, jars: null, rev: 0, stored: false });
  expect(recipeFor('k-1', null, list, { dosPct: 2 }).stored).toBe(false);
  expect(recipeFor(null, 'y-1', list, {}).stored).toBe(false);
  expect(recipeFor('k-1', 'y-2', list).dos).toBe(1);
  // A copy: changing the result does not change the stored recipe.
  recipeFor('k-1', 'y-1', list).k.magenta = 2;
  expect(list[0].k.magenta).toBe(1.1);
});

test('keepRecipe adds, changes with rev + 1, and keeps the list when nothing changed', () => {
  const a = keepRecipe([], { colorId: 'k-1', baseKey: 'y-1', base: 'Merino Sock', dos: 1.5, k: { magenta: 1.1 } });
  expect(a).toEqual([R({ rev: 1 })]);
  const b = keepRecipe(a, { colorId: 'k-1', baseKey: 'y-1', dos: 1.6, k: { magenta: 1.1 } });
  expect(b[0].rev).toBe(2);
  expect(b[0].dos).toBe(1.6);
  expect(b[0].base).toBe('Merino Sock');
  expect(keepRecipe(b, { colorId: 'k-1', baseKey: 'y-1', dos: 1.6, k: { magenta: 1.1 } })).toBe(b);
  const c = keepRecipe(b, { colorId: 'k-1', baseKey: 'y-2', base: 'DK', dos: 1, k: {} });
  expect(c.length).toBe(2);
  expect(c[0]).toBe(b[0]);
  expect(keepRecipe(c, { colorId: 'k 1', baseKey: 'y-1', dos: 1, k: {} })).toBe(c);
  const d = keepRecipe(c, { colorId: 'k-1', baseKey: 'y-2', dos: 1, k: {}, from: 'b-7' });
  expect(d[1].from).toBe('b-7');
  expect(d[1].rev).toBe(2);
  const e = keepRecipe([], { colorId: 'k-1', baseKey: 'y-1', dos: 1, k: {} });
  expect('from' in e[0]).toBe(false);
  expect(e[0].base).toBe('');
});

test('depthFits: the depths that a kept recipe can have', () => {
  const fits = [0.01, 1, 20];
  for (const dos of [0, 0.009, 0.01, 1, 20, 20.01, 25, NaN, Infinity, '2', undefined]) {
    expect(depthFits(dos)).toBe(fits.includes(dos));
    expect(keepRecipe([], { colorId: 'k-1', baseKey: 'y-1', dos, k: {} }).length).toBe(fits.includes(dos) ? 1 : 0);
  }
});

test('sameRecipe compares depth, base, factors and source', () => {
  expect(sameRecipe(R(), R())).toBe(true);
  expect(sameRecipe(R(), R({ dos: 1.6 }))).toBe(false);
  expect(sameRecipe(R(), R({ base: 'x' }))).toBe(false);
  expect(sameRecipe(R(), R({ k: { magenta: 1.2 } }))).toBe(false);
  expect(sameRecipe(R(), R({ from: 'b-1' }))).toBe(false);
  expect(sameRecipe(R({ k: { magenta: 1 } }), R({ k: {} }))).toBe(true);
});

test('stepK: 5 percent per tap, stops at 0.5 and 2, a factor back at 1 is dropped', () => {
  expect(stepK({}, 'magenta', 1)).toEqual({ magenta: 1.05 });
  expect(stepK({}, 'magenta', -1)).toEqual({ magenta: 0.95 });
  expect(stepK({ magenta: 1.05 }, 'magenta', -1)).toEqual({});
  expect(stepK({ cyan: 2 }, 'cyan', 1)).toEqual({ cyan: 2 });
  expect(stepK({ cyan: 0.5 }, 'cyan', -1)).toEqual({ cyan: 0.5 });
  const k = { yellow: 1.1 };
  stepK(k, 'yellow', 1);
  expect(k).toEqual({ yellow: 1.1 });
  let f = {};
  for (let i = 0; i < 4; i++) f = stepK(f, 'black', 1);
  expect(f.black).toBe(1.2);
});

test('kWords says the change as a percent', () => {
  expect(kWords(1)).toBe('');
  expect(kWords(1.1)).toBe('+10%');
  expect(kWords(0.95)).toBe('−5%');
  expect(kWords(1.004)).toBe('');
});

test('basesOf lists the other bases of one color', () => {
  const list = [R(), R({ id: 'k-1~y-2', baseKey: 'y-2' }), R({ id: 'k-2~y-1', colorId: 'k-2' })];
  expect(basesOf('k-1', list).map((r) => r.baseKey)).toEqual(['y-1', 'y-2']);
  expect(basesOf('k-1', list, 'y-1').map((r) => r.baseKey)).toEqual(['y-2']);
});

test('uptake class and the uptake line', () => {
  expect(uptakeClass(null)).toBe('good');
  expect(uptakeClass({ good: 100, fast: 0, none: 0 })).toBe('good');
  expect(uptakeClass({ good: 25, fast: 75, none: 0 })).toBe('fast');
  expect(uptakeClass({ good: 50, fast: 50, none: 0 })).toBe('good');
  expect(uptakeClass({ good: 0, fast: 0, none: 100 })).toBe('none');
  expect(uptakeClass({ good: 40, fast: 0, none: 60 })).toBe('none');
  expect(uptakeClass({ good: 50, fast: 0, none: 50 })).toBe('good');
  expect(uptakeClass({ good: 0, fast: 50, none: 50 })).toBe('none');
  expect(uptakeClass({ good: 0, fast: 60, none: 40 })).toBe('fast');
  expect(uptakeLine('good', 'good', 'X')).toBe('');
  expect(uptakeLine('good', 'fast', 'Superwash')).toBe('Superwash takes dye faster. Dye one skein first and tune this recipe.');
  expect(uptakeLine('fast', 'good', 'Merino')).toBe('Merino takes dye slower. Dye one skein first and tune this recipe.');
  expect(uptakeLine('good', 'none', 'Cotton')).toBe('Cotton does not take acid dye.');
  expect(uptakeLine('none', 'good', '')).toBe('This yarn takes dye in another way. Dye one skein first and tune this recipe.');
});

test('the method with factors: each dye line times its factor, before the notebook rounding', () => {
  const base = recipe('#FF6F61', { yarnG: 100, dosPct: 1 });
  const k = recipe('#FF6F61', { yarnG: 100, dosPct: 1, k: { magenta: 1.1 } });
  const m0 = base.channels.find((c) => c.role === 'magenta').dyeG;
  const m1 = k.channels.find((c) => c.role === 'magenta').dyeG;
  const raw = recipe('#FF6F61', { yarnG: 100, dosPct: 1, rounding: 'notebook' });
  // The factor works on the unrounded grams: round2(raw grams x 1.1), not round2(rounded grams x 1.1).
  const pr = recipe('#FF6F61', { yarnG: 100, dosPct: 1, rounding: 'precise', k: { magenta: 1.1 } });
  expect(m1).toBeGreaterThan(m0);
  expect(Math.abs(m1 - m0 * 1.1)).toBeLessThan(0.011);
  expect(pr.channels.find((c) => c.role === 'magenta').dyeG).toBeCloseTo(recipe('#FF6F61', { rounding: 'precise' }).channels.find((c) => c.role === 'magenta').dyeG * 1.1, 9);
  expect(raw).toEqual(base);
  expect(k.channels.find((c) => c.role === 'yellow').dyeG).toBe(base.channels.find((c) => c.role === 'yellow').dyeG);
  expect(k.dyeG).toBeCloseTo(base.dyeG - m0 + m1, 9);
  expect(recipe('#FF6F61', { k: null })).toEqual(base);
  expect(recipe('#FF6F61', { k: { magenta: 'x' } })).toEqual(base);
});

test('store: recipes save, load clean, and stamp in yd.v1.sync2', () => {
  expect(KINDS2).toEqual(['color', 'recipe', 'batch']);
  const s = mem();
  const st = createStore(s);
  const list = [R(), { bad: 1 }];
  createData({ store: st, now: () => 1000 }).put('recipe', list);
  expect(st.loadRecipes()).toEqual([R()]);
  expect(st.loadMeta2().recipe['k-1~y-1'].t).toBe(1000);
  expect(s.m.has('yd.v1.recipes')).toBe(true);
  expect(JSON.parse(s.m.get('yd.v1.sync') || '{}').recipe).toBeUndefined();
});

test('export and import carry recipes; a recipe on this phone stays as it is', () => {
  const zip = buildExport({ journal: [], folders: [], shelf: [], yarn: [], colors: [], recipes: [R()] }, []);
  const back = parseImport(zip);
  expect(back.doc.recipes).toEqual([R()]);
  expect(mergeImport({ recipes: [R({ dos: 2 })] }, back.doc)).toMatchObject({ next: {}, kept: 1 });
});

test('mutation gaps: an 80-character source id stays; a keep keeps the fields that a newer build added', () => {
  expect(cleanRecipe(R({ from: 'x'.repeat(80) })).from).toBe('x'.repeat(80));
  const a = keepRecipe([R({ future: { tag: 1 } })], { colorId: 'k-1', baseKey: 'y-1', dos: 2, k: {} });
  expect(a[0].future).toEqual({ tag: 1 });
  expect(a[0].rev).toBe(3);
});

test('a recipe keeps their mix: a new mix is a new revision, the same one is no change, none removes it', () => {
  const jars = { magenta: 'Jacquard 643', yellow: 'Jacquard 601' };
  const base = { colorId: 'k-1', baseKey: 'y-1', base: 'Sock', dos: 1, k: {} };
  const a = keepRecipe([], { ...base, jars });
  expect(a[0].jars).toEqual(jars);
  expect(recipeFor('k-1', 'y-1', a, {}).jars).toEqual(jars);
  expect(keepRecipe(a, { ...base, jars: { yellow: 'Jacquard 601', magenta: 'Jacquard 643' } })).toBe(a);
  const b = keepRecipe(a, { ...base, jars: { ...jars, yellow: 'Jacquard 640' } });
  expect([b[0].rev, b[0].jars.yellow]).toEqual([2, 'Jacquard 640']);
  const c = keepRecipe(b, { ...base, jars: null });
  expect(c[0].rev).toBe(3);
  expect('jars' in c[0]).toBe(false);
});

test('a damaged mix in a recipe is dropped, the recipe stays', () => {
  expect('jars' in cleanRecipes([R({ jars: 'x' })])[0]).toBe(false);
  expect(cleanRecipes([R({ jars: { magenta: 'Jacquard 643', red: 1 } })])[0].jars).toEqual({ magenta: 'Jacquard 643' });
});
