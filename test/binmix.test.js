// Bin style, the mix of linked entries, cleaning, zip merge, copies.
import { expect, test, describe } from 'bun:test';
import { binStyle, isMixed, floorShares, cleanMix, cleanFolder, cleanFolders, ITEM_MAX } from '../src/binclean.js';
import { mixOf, isSolidEntry, mixParts, addLink, replaceLink, removeLink, moveLink, setLinkShare, setEntryDepth, binPlans, addChoices } from '../src/binmix.js';
import { addFolder, setFolderStyle, deleteFolder, pathOf, restoreFolder } from '../src/folders.js';
import { setLink, linkOf, solidCopy, copyEntryToBin, binsOf } from '../src/owncolor.js';
import { colorwayOf, MAX_DOS } from '../src/colorway.js';
import { recipe } from '../src/recipe.js';
import { keepRecipe } from '../src/recipes.js';
import { prng } from '../src/sketch.js';

const sea = { id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const SEA = '#9FD4C1';
const ent = (id, hex, folderId, savedAt = '2026-12-10', extra = {}) => ({ id, name: id, hex, folderId, savedAt, settings: { yarnG: 100, dosPct: 2 }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, ...extra });
const bin = (extra = {}) => ({ id: 'b1', name: 'sunset', parent: null, style: 'gradient', ...extra });
const rust = ent('rust', '#B5532E', 'b1', '2026-12-11');
const saffron = ent('saffron', '#E3A72F', 'b1', '2026-12-12');
const plum = ent('plum', '#6B3A5E', 'b1', '2026-12-13');
const outside = ent('walnut', '#4A3B33', null, '2026-12-01');
const journal = [rust, saffron, plum, outside];
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const shares = (f) => mixOf(f).parts.map((p) => p.share);
const ids = (f) => mixOf(f).parts.map((p) => p.entryId);
const mixed = (...entries) => entries.reduce((f, e, i) => addLink(f, e, 'm' + i), bin());

describe('style', () => {
  test('binStyle reads a known style, else solid', () => {
    expect(binStyle(bin())).toBe('gradient');
    expect(binStyle({ id: 'x', name: 'x' })).toBe('solid');
    expect(binStyle({ style: 'plaid' })).toBe('solid');
    expect(binStyle(null)).toBe('solid');
    expect(isMixed(bin())).toBe(true);
    expect(isMixed(bin({ style: 'solid' }))).toBe(false);
  });
  test('addFolder keeps a style, not solid or unknown ones', () => {
    expect(addFolder([], 'sunset', null, 'f1', 'speckled')).toEqual([{ id: 'f1', name: 'sunset', parent: null, style: 'speckled' }]);
    expect(addFolder([], 'a', null, 'f1', 'solid')[0]).toEqual({ id: 'f1', name: 'a', parent: null });
    expect(addFolder([], 'a', null, 'f1', 'plaid')[0]).toEqual({ id: 'f1', name: 'a', parent: null });
    expect(addFolder([], 'a', null, 'f1')[0].style).toBeUndefined();
  });
  test('setFolderStyle changes the style and keeps the mix', () => {
    const f = mixed(rust, saffron);
    const out = setFolderStyle([f], 'b1', 'solid');
    expect(out[0].style).toBe('solid');
    expect(out[0].mix).toEqual(f.mix);
    expect(setFolderStyle([f], 'b1', 'plaid')[0]).toBe(f);
    const list = [f];
    expect(setFolderStyle(list, 'nope', 'kettle')).toBe(list);
    expect(setFolderStyle(list, 'nope', 'plaid')).toBe(list);
  });
});

describe('shares', () => {
  test('floorShares gives each part at least 1 and adds up', () => {
    expect(floorShares([1, 98, 1])).toEqual([1, 98, 1]);
    expect(floorShares([50, 50])).toEqual([50, 50]);
    expect(floorShares([0, 0, 0, 0])).toEqual([25, 25, 25, 25]);
    expect(floorShares([])).toEqual([]);
    expect(floorShares([100, 1, 1, 1, 1, 1, 1, 1])).toEqual([93, 1, 1, 1, 1, 1, 1, 1]);
    expect(floorShares([3, 1], 10)).toEqual([9, 1]);
    for (const w of [[5, 7], [1, 1, 1], [0.2, 900, 3], [33, 33, 34]]) {
      const s = floorShares(w);
      expect(sum(s)).toBe(100);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(1);
    }
  });
  test('setLinkShare sets one and keeps every other part at 1 or more', () => {
    let f = mixed(rust, saffron, plum);
    f = { ...f, mix: { parts: mixOf(f).parts.map((p, i) => ({ ...p, share: [1, 98, 1][i] })) } };
    const out = setLinkShare(f, 'm0', 98);
    expect(shares(out)).toEqual([98, 1, 1]);
    expect(shares(setLinkShare(mixed(rust, saffron), 'm0', 70))).toEqual([70, 30]);
    expect(shares(setLinkShare(mixed(rust, saffron), 'm1', 0.4))).toEqual([99, 1]);
    expect(shares(setLinkShare(mixed(rust, saffron), 'm1', 200))).toEqual([1, 99]);
    expect(shares(setLinkShare(mixed(rust, saffron), 'm0', 33.6))).toEqual([34, 66]);
    const one = mixed(rust);
    expect(setLinkShare(one, 'm0', 50)).toBe(one);
    const two = mixed(rust, saffron);
    expect(setLinkShare(two, 'zz', 50)).toBe(two);
    expect(setLinkShare(two, 'm0', 0)).toBe(two);
    expect(setLinkShare(two, 'm0', NaN)).toBe(two);
  });
});

describe('links', () => {
  test('addLink: equal shares, a snapshot hex, refuses bad links', () => {
    const one = addLink(bin(), rust, 'm0');
    expect(mixOf(one).parts).toEqual([{ id: 'm0', entryId: 'rust', share: 100, hex: '#B5532E' }]);
    const two = addLink(one, saffron, 'm1');
    expect(shares(two)).toEqual([50, 50]);
    expect(shares(addLink(two, plum, 'm2'))).toEqual([34, 33, 33]);
    expect(addLink(two, rust, 'm9')).toBe(two); // already linked
    expect(addLink(two, plum, 'm0')).toBe(two); // id taken
    expect(addLink(two, outside, 'm9')).toBe(two); // not in this bin
    const kettle = { ...plum, id: 'k', colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#111111', dos: 1, share: 100 }] } };
    expect(addLink(two, kettle, 'm9')).toBe(two);
    expect(addLink(two, null, 'm9')).toBe(two);
  });
  test('speckled: a dot after the base takes 10 percent', () => {
    const f = addLink(addLink(bin({ style: 'speckled' }), rust, 'm0'), saffron, 'm1');
    expect(shares(f)).toEqual([90, 10]);
    expect(shares(addLink(bin({ style: 'speckled' }), rust, 'm0'))).toEqual([100]);
  });
  test('at most 8 parts', () => {
    const many = Array.from({ length: 9 }, (_, i) => ent('e' + i, '#10203' + i, 'b1'));
    const f = many.reduce((acc, e, i) => addLink(acc, e, 'm' + i), bin());
    expect(mixOf(f).parts.length).toBe(8);
    expect(Math.min(...shares(f))).toBeGreaterThanOrEqual(1);
    expect(sum(shares(f))).toBe(100);
  });
  test('replaceLink keeps id, place and share', () => {
    const f = setLinkShare(mixed(rust, saffron), 'm0', 70);
    const r = replaceLink(f, 'm0', plum);
    expect(mixOf(r).parts[0]).toEqual({ id: 'm0', entryId: 'plum', share: 70, hex: '#6B3A5E' });
    expect(replaceLink(f, 'm0', saffron)).toBe(f); // already in another part
    expect(replaceLink(f, 'm0', rust)).not.toBe(f); // the same part may keep its entry
    expect(replaceLink(f, 'zz', plum)).toBe(f);
    expect(replaceLink(f, 'm0', outside)).toBe(f);
  });
  test('removeLink rescales; the last part can go', () => {
    const f = setLinkShare(mixed(rust, saffron, plum), 'm0', 50);
    const r = removeLink(f, 'm0');
    expect(ids(r)).toEqual(['saffron', 'plum']);
    expect(sum(shares(r))).toBe(100);
    expect(mixOf(removeLink(mixed(rust), 'm0')).parts).toEqual([]);
    expect(removeLink(f, 'zz')).toBe(f);
  });
  test('moveLink by id', () => {
    const f = mixed(rust, saffron, plum);
    expect(ids(moveLink(f, 'm2', 0))).toEqual(['plum', 'rust', 'saffron']);
    expect(ids(moveLink(f, 'm0', 9))).toEqual(['saffron', 'plum', 'rust']);
    expect(ids(moveLink(f, 'm0', -3))).toEqual(['rust', 'saffron', 'plum']);
    expect(moveLink(f, 'm1', 1)).toBe(f);
    expect(moveLink(f, 'zz', 1)).toBe(f);
    expect(ids(moveLink(f, 'm0', 1.4))).toEqual(['saffron', 'rust', 'plum']);
  });
  test('mixParts: ok, missing and unusable', () => {
    const f = mixed(rust, saffron, plum);
    const moved = { ...saffron, folderId: 'b2' };
    const kettle = { ...plum, colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#111111', dos: 1, share: 100 }] } };
    const st = mixParts(f, [rust, moved, kettle]).map((p) => [p.entryId, p.state, !!p.entry]);
    expect(st).toEqual([['rust', 'ok', true], ['saffron', 'missing', false], ['plum', 'unusable', true]]);
    expect(mixParts(f, []).every((p) => p.state === 'missing')).toBe(true);
    expect(mixParts(f, null).length).toBe(3);
  });
  test('isSolidEntry', () => {
    expect(isSolidEntry(rust)).toBe(true);
    expect(isSolidEntry({ id: 'old', hex: '#112233' })).toBe(true); // an old entry reads as solid
    expect(isSolidEntry({ ...rust, colorway: { style: 'solid', parts: [{ id: 'a', hex: '#111111' }, { id: 'b', hex: '#222222' }] } })).toBe(false);
    expect(isSolidEntry(null)).toBe(false);
    expect(isSolidEntry('x')).toBe(false);
  });
});

describe('depth and plans', () => {
  test('setEntryDepth writes the settings and the part', () => {
    const e = setEntryDepth(rust, 3);
    expect(e.settings.dosPct).toBe(3);
    expect(e.settings.yarnG).toBe(100);
    expect(colorwayOf(e).parts[0].dos).toBe(3);
    expect(colorwayOf(e).parts[0].id).toBe('p1');
    expect(colorwayOf(setEntryDepth(rust, 99)).parts[0].dos).toBe(MAX_DOS);
    expect(setEntryDepth(rust, 0)).toBe(rust);
    expect(setEntryDepth(rust, -1)).toBe(rust);
    const kettle = { ...rust, colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#111111', dos: 1, share: 100 }] } };
    expect(setEntryDepth(kettle, 3)).toBe(kettle);
    expect(setEntryDepth({ id: 'x', hex: '#112233' }, 2).settings).toEqual({ dosPct: 2 });
  });
  test('binPlans: recipe per part on its share, with the entry depth', () => {
    const f = setLinkShare(mixed(rust, saffron), 'm0', 70);
    const work = { yarnG: 200, stockPct: 1, rounding: 'notebook' };
    const { cw, plans, scaled } = binPlans(f, journal, [], [], work);
    expect(scaled).toBe(false);
    expect(cw).toEqual({ style: 'gradient', parts: [{ id: 'm0', hex: '#B5532E', dos: 2, share: 70 }, { id: 'm1', hex: '#E3A72F', dos: 2, share: 30 }] });
    expect(plans.map((p) => p.yarnG)).toEqual([140, 60]);
    expect(plans[0].rec).toEqual(recipe('#B5532E', { yarnG: 140, dosPct: 2, stockPct: 1, rounding: 'notebook', k: {} }));
    expect(plans.map((p) => p.name)).toEqual(['rust', 'saffron']);
    const deeper = binPlans(f, [setEntryDepth(rust, 4), saffron], [], [], work);
    expect(deeper.cw.parts[0].dos).toBe(4);
    expect(deeper.plans[0].rec).toEqual(recipe('#B5532E', { yarnG: 140, dosPct: 4, stockPct: 1, rounding: 'notebook', k: {} }));
  });
  test('binPlans: a missing part scales the others; none left gives no drawing', () => {
    const f = setLinkShare(mixed(rust, saffron, plum), 'm1', 30);
    const r = binPlans(f, [rust, plum], [], [], {});
    expect(r.scaled).toBe(true);
    expect(sum(r.cw.parts.map((p) => p.share))).toBe(100);
    expect(r.plans.map((p) => p.entry.id)).toEqual(['rust', 'plum']);
    expect(r.plans.reduce((a, p) => a + p.yarnG, 0)).toBe(100);
    const none = binPlans(f, [], [], [], {});
    expect(none).toEqual({ cw: null, plans: [], parts: none.parts, scaled: true });
    expect(binPlans(bin(), [], [], [], {}).scaled).toBe(false);
  });
  test('binPlans: a named color link gives their name and the anchor hex; yarn per entry', () => {
    const linked = setLink({ ...ent('sg', SEA, 'b1'), settings: { yarnG: 100, dosPct: 2, yarnId: 'y-sock' } }, 'p1', sea.id, SEA);
    const f = addLink(bin(), linked, 'm0');
    const recs = [{ id: 'r1', colorId: sea.id, yarnId: 'y-sock', k: { C: 1.2 }, dos: 2 }];
    const { plans } = binPlans(f, [linked], [sea], recs, { yarnG: 100, yarnId: 'y-other' });
    expect(plans[0].name).toBe('Sea Glass');
    expect(plans[0].color.id).toBe(sea.id);
    expect(plans[0].part.hex).toBe(binPlans(f, [linked], [sea], [], {}).plans[0].part.hex);
  });
  test('binPlans: the dye factors come from the yarn of the entry, else from the work yarn', () => {
    const recs = keepRecipe([], { colorId: sea.id, baseKey: 'y-sock', base: 'Sock', dos: 2, k: { cyan: 1.2 } });
    const withYarn = setLink({ ...ent('sg', SEA, 'b1'), settings: { yarnG: 100, dosPct: 2, yarnId: 'y-sock' } }, 'p1', sea.id, SEA);
    const f = addLink(bin(), withYarn, 'm0');
    expect(binPlans(f, [withYarn], [sea], recs, { yarnG: 100, yarnId: 'y-other' }).plans[0].k).toEqual({ cyan: 1.2 });
    const noYarn = setLink(ent('sg', SEA, 'b1'), 'p1', sea.id, SEA);
    expect(binPlans(f, [noYarn], [sea], recs, { yarnG: 100, yarnId: 'y-sock' }).plans[0].k).toEqual({ cyan: 1.2 });
    expect(binPlans(f, [noYarn], [sea], recs, { yarnG: 100, yarnId: 'y-other' }).plans[0].k).toEqual({});
    expect(binPlans(f, [noYarn], [sea], recs, null).plans[0].k).toEqual({});
  });
  test('a full mix takes no ninth color; a share of 100 leaves 1 for each other part', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ent('e' + i, '#10203' + i, 'b1'));
    const f = eight.reduce((g, e, i) => addLink(g, e, 'm' + i), bin());
    expect(mixOf(f).parts.length).toBe(8);
    const nine = ent('e9', '#102039', 'b1');
    expect(addLink(f, nine, 'm9')).toBe(f);
    const three = mixed(rust, saffron, plum);
    const top = setLinkShare(three, 'm0', 100);
    expect(shares(top)).toEqual([98, 1, 1]);
    expect(ids(moveLink(three, 'm0', 9))).toEqual(['saffron', 'plum', 'rust']);
  });
});

describe('bad stored shares', () => {
  test('a share that is not a finite positive number counts as the smallest share', () => {
    const P = (id, share) => ({ id, entryId: 'e' + id, share, hex: '#112233' });
    const a = cleanMix({ parts: [P('a', Infinity), P('b', 50)] }).parts.map((p) => p.share);
    expect(a.every(Number.isFinite)).toBe(true);
    expect(sum(a)).toBe(100);
    expect(a[1]).toBeGreaterThan(a[0]);
    const b = cleanMix({ parts: [P('a', '80'), P('b', 20)] }).parts.map((p) => p.share);
    expect(b[1]).toBeGreaterThan(b[0]);
    expect(cleanMix({ parts: [P('a', NaN), P('b', 30)] }).parts.map((p) => p.share)).toEqual(b);
  });
});

describe('add choices', () => {
  test('bin colors newest first, even without a date; other colors by name, then id; unnamed last name', () => {
    const a = ent('a', '#111111', 'b1', '2026-12-01');
    const b = ent('b', '#222222', 'b1', '2026-12-05');
    const c = { ...ent('c', '#333333', 'b1'), savedAt: undefined };
    const x1 = { ...ent('x1', '#444444', null), name: 'moss' };
    const x0 = { ...ent('x0', '#555555', null), name: 'moss' };
    const nn = { ...ent('nn', '#666666', null), name: '' };
    const r = addChoices(bin(), [a, b, c, x1, x0, nn], []);
    expect(r.inBin.map((x) => x.entry.id)).toEqual(['b', 'a', 'c']);
    expect(addChoices(bin(), [c, a, b], []).inBin.map((x) => x.entry.id)).toEqual(['b', 'a', 'c']);
    expect(r.others.map((x) => [x.name, x.id])).toEqual([['moss', 'x0'], ['moss', 'x1'], ['unnamed', 'nn']]);
  });
  test('in this bin first, then one list by name, no doubles', () => {
    const sgIn = setLink(ent('sg-in', SEA, 'b1', '2026-12-20'), 'p1', sea.id, SEA);
    const sgOut = setLink(ent('sg-out', SEA, null), 'p1', sea.id, SEA);
    const deep = { id: 'k-deep', name: 'Deep Lake', lab: [30, 5, -30], tol: 3, createdAt: '2026-12-01' };
    const gone = { id: 'k-gone', name: 'Old', lab: [50, 0, 0], tol: 3, createdAt: '2026-12-01', gone: true };
    const f = addLink(bin(), rust, 'm0');
    const { inBin, others } = addChoices(f, [rust, saffron, sgIn, sgOut, outside], [sea, deep, gone]);
    expect(inBin.map((x) => [x.entry.id, x.inMix])).toEqual([['sg-in', false], ['saffron', false], ['rust', true]]);
    expect(others.map((x) => [x.kind, x.id])).toEqual([['color', 'k-deep'], ['entry', 'walnut']]);
    const noSea = addChoices(f, [rust, sgOut, outside], [sea, deep]).others.map((x) => x.id);
    expect(noSea).toEqual(['k-deep', 'k-sea', 'walnut']);
    expect(addChoices(bin(), null, null)).toEqual({ inBin: [], others: [] });
  });
  test('only solid entries are offered', () => {
    const kettle = { ...ent('kt', '#111111', null), colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#111111', dos: 1, share: 50 }, { id: 'b', hex: '#222222', dos: 1, share: 50 }] } };
    expect(addChoices(bin(), [kettle], []).others).toEqual([]);
  });
});

describe('cleaning', () => {
  test('cleanMix drops bad parts and keeps 8', () => {
    const m = cleanMix({ parts: [{ id: 'a', entryId: 'e1', share: 60, hex: '#abcdef' }, { id: 'a', entryId: 'e2', share: 1 }, { id: '', entryId: 'e3' }, { id: 'b', entryId: 'x'.repeat(81) }, { id: 'c', entryId: 'e4', share: -5, hex: 'nope' }, null, 'x'] });
    expect(m).toEqual({ parts: [{ id: 'a', entryId: 'e1', share: 99, hex: '#ABCDEF' }, { id: 'c', entryId: 'e4', share: 1, hex: '#B9B0A4' }] });
    expect(cleanMix(null)).toBeNull();
    expect(cleanMix({ parts: 'x' })).toBeNull();
    expect(cleanMix({ parts: [] })).toEqual({ parts: [] });
    const nine = { parts: Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i, entryId: 'e' + i, share: 10 })) };
    expect(cleanMix(nine).parts.length).toBe(8);
    expect(cleanMix({ parts: [{ id: 'x'.repeat(25), entryId: 'e' }] }).parts).toEqual([]);
    expect(cleanMix({ parts: [{ id: 'x'.repeat(24), entryId: 'e'.repeat(80) }] }).parts.length).toBe(1);
  });
  test('cleanFolder keeps unknown folder fields, drops a bad style or mix', () => {
    expect(cleanFolder({ id: 'b', name: 'x', parent: null, style: 'plaid', mix: 'x', extra: 1 })).toEqual({ id: 'b', name: 'x', parent: null, extra: 1 });
    expect(cleanFolder({ id: 'b', name: 'x', style: 'kettle' }).style).toBe('kettle');
    expect(cleanFolder({ id: 1, name: 'x' })).toBeNull();
    expect(cleanFolder({ id: 'b' })).toBeNull();
    expect(cleanFolder(null)).toBeNull();
    expect(cleanFolders([{ id: 'a', name: 'a' }, null, { id: 'b' }])).toEqual([{ id: 'a', name: 'a' }]);
    expect(cleanFolders('x')).toEqual([]);
  });
  //
  const F = (id, parent, x = {}) => ({ id, name: id.toUpperCase(), parent, ...x });
  const ups = (list) => Object.fromEntries(cleanFolders(list).map((f) => [f.id, f.parent]));
  test('cleanFolders: a bin whose parent is gone goes to the top; all other bins stay the same objects', () => {
    const list = [F('a', null), F('b', 'a', { style: 'kettle' }), F('c', 'gone', { note: 1 }), F('d', 'c')];
    expect(cleanFolders(list)).toEqual([list[0], list[1], { ...list[2], parent: null }, list[3]]);
    expect(ups([F('a', 'b'), F('b', 5)])).toEqual({ a: 'b', b: null }); // the parent of b is not a bin
  });
  test('cleanFolders: a ring opens at the smallest id, in each order of the list', () => {
    const ring = [F('c', 'b'), F('b', 'd'), F('d', 'c'), F('a', 'c')]; // a is under the ring, not in it
    const want = { a: 'c', b: null, c: 'b', d: 'c' };
    expect([ups(ring), ups([...ring].reverse())]).toEqual([want, want]);
    expect(ups([F('x', 'x')])).toEqual({ x: null });
    expect(ups([F('x', 'y'), F('y', 'x'), F('p', 'q'), F('q', 'p')])).toEqual({ x: null, y: 'x', p: null, q: 'p' });
  });
  test('cleanFolders: each bin has a way to the top, and a second pass changes nothing', () => {
    const rnd = prng(7);
    for (let n = 0; n < 300; n++) {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
      const list = ids.map((id) => F(id, rnd() < 0.2 ? null : [...ids, 'gone'][Math.floor(rnd() * 7)]));
      const out = cleanFolders(list);
      expect(out.map((f) => f.id)).toEqual(ids);
      for (const f of out) expect(pathOf(out, f.id)[0].parent).toBeNull();
      expect(cleanFolders(out)).toEqual(out);
      // Only a bin that was lost or in a ring moves.
      for (const [i, f] of out.entries()) if (f.parent !== list[i].parent) expect(list[i].parent === 'gone' || inRing(list, f.id)).toBe(true);
    }
  });
  const inRing = (list, id) => {
    let at = id;
    for (let i = 0; i < list.length; i++) {
      at = (list.find((f) => f.id === at) || {}).parent;
      if (at === id) return true;
    }
    return false;
  };
  test('cleanFolder fits one sync item', () => {
    const big = { id: 'b', name: 'x', parent: null, style: 'kettle', note: 'n'.repeat(ITEM_MAX), mix: { parts: [{ id: 'a', entryId: 'e', share: 100, hex: '#112233' }] } };
    const out = cleanFolder(big);
    expect(out).toEqual({ id: 'b', name: 'x', parent: null, style: 'kettle', mix: big.mix });
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(ITEM_MAX);
    const fits = { id: 'b', name: 'x', note: 'n'.repeat(ITEM_MAX - 40) };
    expect(cleanFolder(fits)).toEqual(fits);
  });
});

describe('copies and undo', () => {
  test('copyEntryToBin keeps the part id, hex, depth and link', () => {
    const src = setLink({ ...ent('sg', SEA, null), hasThumb: true, hasCard: true, photoId: 'ph1', note: 'mine' }, 'p1', sea.id, SEA);
    const c = copyEntryToBin(src, 'b1', { id: 'c2', now: Date.UTC(2026, 11, 21) });
    expect(c.id).toBe('c2');
    expect(c.folderId).toBe('b1');
    expect(c.savedAt).toBe('2026-12-21T00:00:00.000Z');
    expect(c.note).toBe('');
    expect(c.photoId).toBe('ph1');
    expect(c.hasThumb).toBeUndefined();
    expect(c.hasCard).toBeUndefined();
    expect(colorwayOf(c)).toEqual({ style: 'solid', parts: [{ id: 'p1', hex: SEA, dos: 2, share: 100 }] });
    expect(linkOf(c, colorwayOf(c).parts[0]).id).toBe(sea.id);
    expect(binsOf([src, c], sea.id, [{ id: 'b1', name: 'sunset', parent: null }]).map((b) => b.id)).toEqual(['b1']);
    expect(copyEntryToBin(src, undefined, { id: 'c3' }).folderId).toBeNull();
  });
  test('solidCopy keeps only the link of the first part', () => {
    const two = setLink(setLink({ id: 'k', hex: SEA, colorway: { style: 'kettle', parts: [{ id: 'q', hex: SEA, dos: 1, share: 60 }, { id: 'r', hex: '#112233', dos: 1, share: 40 }] } }, 'q', sea.id, SEA), 'r', 'k-x', '#112233');
    const s = solidCopy(two);
    expect(s.colorway).toEqual({ style: 'solid', parts: [{ id: 'q', hex: SEA, dos: 1, share: 100 }] });
    expect(Object.keys(s.links)).toEqual(['q']);
    const none = solidCopy({ id: 'n', hex: SEA, links: { zz: { id: 'k-x', hex: '#000000' } } });
    expect(none.links).toBeUndefined();
  });
  test('restoreFolder brings back the bin, its mix, and only what is still at the parent', () => {
    const f = mixed(rust, saffron);
    const kid = { id: 'k1', name: 'kid', parent: 'b1' };
    const before = { folders: [f, kid], entries: [rust, saffron, outside] };
    const del = deleteFolder(before.folders, before.entries, 'b1');
    const now = { folders: del.folders, entries: del.entries.map((e) => (e.id === 'saffron' ? { ...e, folderId: 'other' } : e)) };
    const r = restoreFolder(now, before, 'b1');
    expect(r.folders.find((x) => x.id === 'b1')).toEqual(f);
    expect(r.folders.find((x) => x.id === 'k1').parent).toBe('b1');
    expect(r.entries.find((e) => e.id === 'rust').folderId).toBe('b1');
    expect(r.entries.find((e) => e.id === 'saffron').folderId).toBe('other');
    expect(r.entries.find((e) => e.id === 'walnut').folderId).toBeNull();
    expect(restoreFolder({ folders: [f], entries: [] }, before, 'b1')).toBeNull();
    expect(restoreFolder(now, before, 'zz')).toBeNull();
  });
});
