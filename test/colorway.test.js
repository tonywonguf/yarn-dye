// Component tests for colorways (src/colorway.js) and their migration from solid-only entries.
import { describe, expect, test } from 'bun:test';
import * as C from '../src/colorway.js';
import { recipe } from '../src/recipe.js';
import { createStore } from '../src/store.js';
import { toItems, applyItems, checkItems, stamp } from '../src/sync.js';
import { parseHex, rgbToLab, deltaE2000 } from '../src/color.js';

const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const P = (id, hex, share, dos = 1) => ({ id, hex, dos, share });
const three = { style: 'variegated', parts: [P('a', '#E8457A', 40), P('b', '#7CCEF7', 35, 1.5), P('c', '#F4C542', 25)] };
const sum = (cw) => cw.parts.reduce((a, p) => a + p.share, 0);

// The field set of an entry from an older version, with made-up values.
const CLOUD_ENTRY = {
  id: 'c-mj3x0k2a-1',
  hex: '#7CCEF7',
  name: 'Pale Turquoise',
  mix: 'C 9.0 g · M 3.0 g · K 1.0 g',
  conf: { level: 'good', label: 'true color · white card', approxDE: 2, reasons: [] },
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' },
  folderId: null,
  note: 'sock blank, merino',
  savedAt: '2026-12-19T22:14:05.120Z',
  photoId: 'c-mj3x0k2a-1',
  photoSize: { w: 3024, h: 4032 },
  tap: { x: 0.512, y: 0.433 },
  card: null,
  light: { est: [0.98, 1, 1.06], card: false },
  hasThumb: true,
  hasCard: false,
};
// Older shapes: a link save with no photo, and the first app version (no settings, no folder, no note).
const LINK_ENTRY = { id: 'c-2', hex: '#FF6F61', name: 'Coral', mix: 'M 14.0 g · Y 16.0 g', conf: null, settings: { yarnG: 200, dosPct: 1.5, stockPct: 2, rounding: 'precise', yarnId: 'y-1', skeins: 2 }, folderId: 'f-1', note: '', savedAt: '2026-12-01T10:00:00Z' };
const FIRST_ENTRY = { id: 'c-3', hex: '#fa1212', name: 'Red', mix: 'M 1 g', savedAt: '2026-11-20T09:00:00Z' };

describe('normShares', () => {
  test('whole percents that add up to exactly the total', () => {
    expect(C.normShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(C.normShares([40, 35, 25])).toEqual([40, 35, 25]);
    expect(C.normShares([2, 1])).toEqual([67, 33]);
    expect(C.normShares([1, 1], 50)).toEqual([25, 25]);
    expect(C.normShares([1, 2, 1], 10)).toEqual([3, 5, 2]);
  });
  test('bad values count as 0; all 0 gives equal shares; empty is empty', () => {
    expect(C.normShares([NaN, -5, 'x', 10])).toEqual([0, 0, 0, 100]);
    expect(C.normShares([0, 0, 0, 0])).toEqual([25, 25, 25, 25]);
    expect(C.normShares([Infinity, 1])).toEqual([0, 100]);
    expect(C.normShares([])).toEqual([]);
  });
});

describe('cleaning and migration (zero data loss)', () => {
  test('cleanPart keeps a good part and fixes or drops a bad one', () => {
    expect(C.cleanPart({ id: 'x', hex: '#abc', dos: 2, share: 30 }, 0)).toEqual({ id: 'x', hex: '#AABBCC', dos: 2, share: 30 });
    expect(C.cleanPart({ hex: 'nope' }, 0)).toBe(null);
    expect(C.cleanPart(null, 0)).toBe(null);
    expect(C.cleanPart('x', 0)).toBe(null);
    expect(C.cleanPart({ hex: '#000', dos: 99, share: -1 }, 2, 3)).toEqual({ id: 'p3', hex: '#000000', dos: 20, share: 0 });
    expect(C.cleanPart({ id: '', hex: '#000', dos: 0 }, 1, 3)).toEqual({ id: 'p2', hex: '#000000', dos: 3, share: 0 });
    expect(C.cleanPart({ id: 'x'.repeat(25), hex: '#000' }, 0).id).toBe('p1');
    expect(C.cleanPart({ id: 'x'.repeat(24), hex: '#000' }, 0).id).toBe('x'.repeat(24));
    expect(C.cleanPart({ id: 'z', hex: '#000', dos: 20 }, 0).dos).toBe(20);
  });
  test('an old entry reads as solid: its own color, its own depth, the whole skein', () => {
    expect(C.colorwayOf(CLOUD_ENTRY)).toEqual({ style: 'solid', parts: [{ id: 'p1', hex: '#7CCEF7', dos: 2, share: 100 }] });
    expect(C.colorwayOf(LINK_ENTRY).parts[0]).toEqual({ id: 'p1', hex: '#FF6F61', dos: 1.5, share: 100 });
    expect(C.colorwayOf(FIRST_ENTRY)).toEqual({ style: 'solid', parts: [{ id: 'p1', hex: '#FA1212', dos: 1, share: 100 }] });
    expect(C.solidOf(null).parts[0].hex).toBe('#000000');
    expect(C.solidOf({ hex: '#fff', settings: { dosPct: -1 } }).parts[0].dos).toBe(1);
  });
  test('migrateEntry keeps every field and value of every old shape, and adds only colorway', () => {
    for (const old of [CLOUD_ENTRY, LINK_ENTRY, FIRST_ENTRY]) {
      const copy = structuredClone(old);
      const m = C.migrateEntry(old);
      expect(old).toEqual(copy); // the input is not changed
      const { colorway, ...rest } = m;
      expect(rest).toEqual(copy);
      expect(colorway.style).toBe('solid');
      expect(C.migrateEntry(m)).toEqual(m); // safe to run twice
    }
    expect(C.migrateEntry(null)).toBe(null);
    expect(C.migrateEntry('x')).toBe('x');
    expect(C.migrateJournal('x')).toBe('x');
    expect(C.migrateJournal([FIRST_ENTRY])[0].colorway.parts.length).toBe(1);
  });
  test('a stored colorway is cleaned: bad parts dropped, ids unique, at most 8 parts, shares add to 100', () => {
    const e = { hex: '#111111', settings: { dosPct: 3 }, colorway: { style: 'gradient', parts: [P('a', '#ff0000', 1), { hex: 'zzz' }, P('a', '#00ff00', 1), { hex: '#0000ff' }] } };
    const cw = C.colorwayOf(e);
    expect(cw.style).toBe('gradient');
    expect(cw.parts.map((p) => p.hex)).toEqual(['#FF0000', '#00FF00', '#0000FF']);
    expect(new Set(cw.parts.map((p) => p.id)).size).toBe(3);
    expect(cw.parts[2].dos).toBe(3);
    expect(cw.parts.map((p) => p.share)).toEqual([50, 50, 0].map((x, i) => (i < 2 ? 50 : 0)));
    const many = C.colorwayOf({ hex: '#000', colorway: { style: 'variegated', parts: Array.from({ length: 12 }, (_, i) => P('p' + i, '#123456', 10)) } });
    expect(many.parts.length).toBe(8);
    expect(sum(many)).toBe(100);
    expect(C.colorwayOf({ hex: '#000', colorway: { style: 'nope', parts: [P('a', '#fff', 100)] } }).style).toBe('solid');
    expect(C.colorwayOf({ hex: '#123', colorway: { style: 'gradient', parts: [{ hex: 'x' }] } })).toEqual(C.solidOf({ hex: '#123' }));
    expect(C.colorwayOf({ hex: '#123', colorway: { style: 'gradient' } })).toEqual(C.solidOf({ hex: '#123' }));
    expect(C.colorwayOf({ hex: '#123', colorway: 'x' })).toEqual(C.solidOf({ hex: '#123' }));
  });
  test('the store migrates on load and keeps the colorway on save', () => {
    const m = mem({ 'yd.v1.journal': JSON.stringify([CLOUD_ENTRY, LINK_ENTRY, FIRST_ENTRY]) });
    const st = createStore(m);
    const j = st.loadJournal();
    expect(j.map((e) => e.colorway.style)).toEqual(['solid', 'solid', 'solid']);
    expect(j[0].photoSize).toEqual(CLOUD_ENTRY.photoSize);
    const next = j.map((e, i) => (i === 0 ? { ...e, colorway: three } : e));
    st.saveJournal(next);
    expect(createStore(m).loadJournal()[0].colorway).toEqual(three);
  });
  test('cloud sync: an old server entry migrates, a new entry fits the 4 KB item limit, an old app keeps the colorway', () => {
    // An old entry from the server comes in, migrates, and goes out again with every field.
    const fromServer = applyItems([{ id: CLOUD_ENTRY.id, t: 5, data: CLOUD_ENTRY }], []).list;
    const local = C.migrateJournal(fromServer);
    const out = toItems(local, { [CLOUD_ENTRY.id]: { t: 5 } });
    const { colorway, ...rest } = out[0].data;
    expect(rest).toEqual(CLOUD_ENTRY);
    expect(colorway.parts[0].hex).toBe('#7CCEF7');
    // The biggest entry: all cloud fields, a 500-character note and 8 parts with long ids.
    const big = { ...CLOUD_ENTRY, note: 'n'.repeat(500), name: 'x'.repeat(60), colorway: { style: 'variegated', parts: Array.from({ length: 8 }, (_, i) => P('p-mj3x0k2a-' + (100 + i), '#ABCDEF', 12.5, 1.25)) } };
    const { rows } = checkItems([{ id: big.id, t: 1, data: C.migrateEntry(big) }], Date.now());
    expect(rows).not.toBe(null);
    expect(rows[0].data.length).toBeLessThan(4096);
    // An older app copy that edits the note with a spread keeps the colorway.
    const edited = { ...C.migrateEntry({ ...CLOUD_ENTRY, colorway: three }), note: 'new' };
    expect(C.colorwayOf(edited)).toEqual(three);
    // A colorway change stamps the entry as changed, so it syncs.
    const before = C.migrateJournal([CLOUD_ENTRY]);
    const after = [{ ...before[0], colorway: three }];
    expect(stamp(before, after, {}, 9)[CLOUD_ENTRY.id]).toEqual({ t: 9 });
  });
});

describe('styles and tones', () => {
  test('the styles, their names, and what is solid', () => {
    expect(C.STYLES.map((x) => x.id)).toEqual(['solid', 'tonal', 'kettle', 'gradient', 'variegated', 'space', 'speckled', 'striping', 'heather']);
    expect(C.styleOf('nope').id).toBe('solid');
    expect(C.styleOf('space').name).toBe('space-dyed');
    expect(C.isSolid({ style: 'solid', parts: [three.parts[0]] })).toBe(true);
    expect(C.isSolid(three)).toBe(false);
    expect(C.isSolid(null)).toBe(true);
  });
  test('tone: lighter fades a little, deeper keeps the color, both stay in range', () => {
    const lab = (h) => rgbToLab(parseHex(h));
    const up = lab(C.tone('#3A7BD5', 20));
    const base = lab('#3A7BD5');
    expect(up[0]).toBeGreaterThan(base[0] + 15);
    expect(Math.hypot(up[1], up[2])).toBeLessThan(Math.hypot(base[1], base[2]));
    const dn = lab(C.tone('#3A7BD5', -20));
    expect(dn[0]).toBeLessThan(base[0] - 15);
    expect(lab(C.tone('#FFFFFF', 30))[0]).toBeLessThan(98);
    expect(lab(C.tone('#000000', -30))[0]).toBeGreaterThan(2);
    expect(C.mixLab([0, 0, 0], [10, 20, 30], 0.5)).toEqual([5, 10, 15]);
  });
});

describe('reorder by drag', () => {
  const H = [60, 80, 60, 60];
  test('a row passes a neighbor once it covers half of it', () => {
    expect(C.reorderTarget(0, 40, H)).toBe(0);
    expect(C.reorderTarget(0, 41, H)).toBe(1);
    expect(C.reorderTarget(0, 80 + 30, H)).toBe(1);
    expect(C.reorderTarget(0, 80 + 31, H)).toBe(2);
    expect(C.reorderTarget(0, 9999, H)).toBe(3);
    expect(C.reorderTarget(2, -40, H)).toBe(2);
    expect(C.reorderTarget(2, -41, H)).toBe(1);
    expect(C.reorderTarget(2, -80 - 30, H)).toBe(1);
    expect(C.reorderTarget(2, -80 - 31, H)).toBe(0);
    expect(C.reorderTarget(3, -9999, H)).toBe(0);
    expect(C.reorderTarget(1, 0, H)).toBe(1);
    expect(C.reorderTarget(3, 500, H)).toBe(3);
  });
  test('the others move aside by the height of the held row', () => {
    expect([0, 1, 2, 3].map((i) => C.shiftFor(i, 0, 2, 60))).toEqual([0, -60, -60, 0]);
    expect([0, 1, 2, 3].map((i) => C.shiftFor(i, 3, 1, 60))).toEqual([0, 60, 60, 0]);
    expect([0, 1, 2, 3].map((i) => C.shiftFor(i, 2, 2, 60))).toEqual([0, 0, 0, 0]);
  });
});

describe('swatch drawing', () => {
  const hexes = (cw) => new Set(cw.parts.map((p) => p.hex));
  const near = (a, b) => deltaE2000(rgbToLab(parseHex(a)), rgbToLab(parseHex(b)));
  test('solid: one color everywhere', () => {
    const s = { style: 'solid', parts: [P('a', '#7CCEF7', 100)] };
    expect(new Set(C.hankShapes('solid', s.parts).segs.map((x) => x.c))).toEqual(new Set(['#7CCEF7']));
    expect(new Set(C.knitShapes('solid', s.parts).legs.flatMap((x) => [x.a, x.b]))).toEqual(new Set(['#7CCEF7']));
    expect(C.hankShapes('solid', s.parts).dots).toEqual([]);
  });
  test('variegated, striping, heather: only their own colors, and all of them', () => {
    for (const st of ['variegated', 'striping', 'heather']) {
      const k = C.knitShapes(st, three.parts);
      const used = new Set(k.legs.flatMap((x) => [x.a, x.b]));
      expect(used).toEqual(hexes(three));
      const h = C.hankShapes(st, three.parts);
      for (const s of h.segs) expect(hexes(three).has(s.c)).toBe(true);
    }
    // Heather: the second ply is a different color from the strand under it.
    const h = C.hankShapes('heather', three.parts);
    expect(h.ticks.every((t) => hexes(three).has(t.c))).toBe(true);
    expect(C.hankShapes('variegated', three.parts).ticks.every((t) => t.c === null)).toBe(true);
  });
  test('variegated repeats short, self-striping knits up as row stripes', () => {
    const v = C.knitShapes('variegated', three.parts);
    const s = C.knitShapes('striping', three.parts);
    const changes = (k) => k.legs.filter((l, i) => i > 0 && l.r === k.legs[i - 1].r && l.a !== k.legs[i - 1].a).length;
    expect(changes(v)).toBeGreaterThan(changes(s) * 2);
    const oneColorRows = (k) => Array.from({ length: k.rows }, (_, r) => new Set(k.legs.filter((l) => l.r === r).map((l) => l.a)).size === 1).filter(Boolean).length;
    expect(oneColorRows(s)).toBeGreaterThanOrEqual(5);
    expect(oneColorRows(v)).toBe(0);
  });
  test('gradient: a smooth ramp from the first color to the last', () => {
    const k = C.knitShapes('gradient', three.parts);
    const first = k.legs.find((l) => l.r === 0 && l.c === 0).a;
    const last = k.legs.find((l) => l.r === k.rows - 1 && l.c === 0).a;
    expect(near(first, '#E8457A')).toBeLessThan(1);
    expect(near(last, '#F4C542')).toBeLessThan(1);
    const seq = [...k.legs].sort((a, b) => a.r - b.r || (a.r % 2 ? b.c - a.c : a.c - b.c)).map((l) => l.a);
    for (let i = 1; i < seq.length; i++) expect(near(seq[i - 1], seq[i])).toBeLessThan(12);
    // In the hank a gradient changes strand by strand, not across.
    const h = C.hankShapes('gradient', three.parts);
    expect(new Set(h.segs.slice(0, 40).map((x) => x.c)).size).toBe(1);
    expect(h.segs[0].c).not.toBe(h.segs[h.segs.length - 1].c);
  });
  test('space-dyed: their colors with soft blends between them', () => {
    const used = new Set(C.knitShapes('space', three.parts).legs.map((l) => l.a));
    for (const h of hexes(three)) expect(used.has(h)).toBe(true);
    expect([...used].some((c) => !hexes(three).has(c))).toBe(true);
  });
  test('speckled: the base everywhere, dots in the other colors', () => {
    const h = C.hankShapes('speckled', three.parts);
    expect(new Set(h.segs.map((x) => x.c))).toEqual(new Set(['#E8457A']));
    expect(h.dots.length).toBeGreaterThan(40);
    expect(new Set(h.dots.map((d) => d.c))).toEqual(new Set(['#7CCEF7', '#F4C542']));
    for (const d of h.dots) {
      expect(d.x).toBeGreaterThanOrEqual(12);
      expect(d.x).toBeLessThanOrEqual(138);
      expect(d.r).toBeGreaterThan(0.6);
      expect(d.r).toBeLessThan(3);
    }
    // More speckle share gives more dots.
    const few = C.speckles([P('a', '#000', 95), P('b', '#fff', 5)], 100, 100, 3);
    const lots = C.speckles([P('a', '#000', 50), P('b', '#fff', 50)], 100, 100, 3);
    expect(lots.length).toBeGreaterThan(few.length);
    expect(C.speckles([P('a', '#000', 100)], 100, 100, 3)).toEqual([]);
    expect(C.knitShapes('speckled', three.parts).dots.length).toBeGreaterThan(20);
  });
  test('tonal and kettle: tones of one color; kettle has stronger patches', () => {
    const one = [P('a', '#3A7BD5', 100)];
    const Ls = (st) => C.knitShapes(st, one).legs.map((l) => rgbToLab(parseHex(l.a))[0]);
    const range = (st) => Math.max(...Ls(st)) - Math.min(...Ls(st));
    // Patch size: how much a stitch differs from its neighbor in the row, against the whole range.
    const choppy = (st) => {
      const k = C.knitShapes(st, one);
      const L = (l) => rgbToLab(parseHex(l.a))[0];
      const d = k.legs.filter((l, i) => i > 0 && l.r === k.legs[i - 1].r).map((l) => Math.abs(L(l) - L(k.legs[k.legs.indexOf(l) - 1])));
      return d.reduce((a, b) => a + b, 0) / d.length / range(st);
    };
    expect(range('tonal')).toBeGreaterThan(10);
    expect(range('kettle')).toBeGreaterThan(range('tonal'));
    expect(choppy('kettle')).toBeLessThan(choppy('tonal'));
    for (const l of C.knitShapes('tonal', one).legs) expect(near(l.a, '#3A7BD5')).toBeLessThan(25);
    // With several parts, the tones are their parts.
    const tp = [P('a', '#3A7BD5', 50), P('b', '#9EC1F0', 50)];
    const ends = C.knitShapes('tonal', tp).legs.map((l) => Math.min(near(l.a, '#3A7BD5'), near(l.a, '#9EC1F0')));
    expect(Math.min(...ends)).toBeLessThan(3);
  });
  test('the same colorway draws the same way; a change draws again', () => {
    expect(C.hankShapes('variegated', three.parts)).toBe(C.hankShapes('variegated', three.parts));
    expect(C.knitShapes('kettle', three.parts)).toEqual(C.knitShapes('kettle', structuredClone(three.parts)));
    const moved = [three.parts[1], three.parts[2], three.parts[0]];
    expect(C.knitShapes('variegated', moved)).not.toEqual(C.knitShapes('variegated', three.parts));
    expect(C.hankShapes('variegated', three.parts, 0).segs.length).toBeLessThan(C.hankShapes('variegated', three.parts, 1).segs.length);
    expect(C.noise2(5, 1.5, 2.5)).toBe(C.noise2(5, 1.5, 2.5));
    for (let i = 0; i < 50; i++) {
      const v = C.noise2(9, i * 0.37, i * 0.11);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(C.noise2(9, 2, 3)).not.toBe(C.noise2(9, 3, 3));
  });
  test('sectionAt finds the section by share', () => {
    expect(C.sectionAt([0.4, 0.75, 1], 0)).toEqual({ i: 0, f: 0 });
    expect(C.sectionAt([0.4, 0.75, 1], 0.2).i).toBe(0);
    expect(C.sectionAt([0.4, 0.75, 1], 0.4).i).toBe(1);
    expect(C.sectionAt([0.4, 0.75, 1], 0.99).i).toBe(2);
    expect(C.sectionAt([0.5, 1], 0.75).f).toBeCloseTo(0.5);
  });
  test('colorwayLine says the count and the style', () => {
    expect(C.colorwayLine(three)).toBe('3 colors · variegated');
    expect(C.colorwayLine(C.solidOf({ hex: '#fff' }))).toBe('1 color · solid');
  });
});

describe('edges found by the mutation run', () => {
  test('normShares hands out the remainder from the first part on ties', () => {
    expect(C.normShares(Array(7).fill(1))).toEqual([15, 15, 14, 14, 14, 14, 14]);
    expect(C.normShares([1, 1, 1, 1, 1, 1], 100)).toEqual([17, 17, 17, 17, 16, 16]);
  });
  test('a duplicate part id gets a new one; a missing id gets its place', () => {
    const cw = C.colorwayOf({ hex: '#000', colorway: { style: 'gradient', parts: [P('a', '#ff0000', 1), P('a', '#00ff00', 1), { hex: '#0000ff' }] } });
    expect(cw.parts.map((p) => p.id)).toEqual(['a', 'p2x1', 'p3']);
  });
  test('toneLabs: their parts from light to deep, or three tones of one color', () => {
    const t = C.toneLabs([P('a', '#1A2B4C', 50), P('b', '#C9D8F0', 50)], 13, 11);
    expect(t[0][0]).toBeGreaterThan(t[1][0]);
    const one = C.toneLabs([P('a', '#3A7BD5', 100)], 13, 11);
    expect(one.length).toBe(3);
    expect(one[0][0]).toBeGreaterThan(one[1][0]);
    expect(one[1][0]).toBeGreaterThan(one[2][0]);
  });
  test('sectionAt at the very end stays in the last section', () => {
    expect(C.sectionAt([0.5, 1], 1).i).toBe(1);
    expect(C.sectionAt([0.25, 0.5, 1], 1).i).toBe(2);
  });
  test('noise2 is smooth: halfway between two lattice points it is their average, and it has no jumps', () => {
    for (const s of [1, 7, 99]) {
      for (const y of [0, 3]) {
        const a = C.noise2(s, 2, y);
        const b = C.noise2(s, 3, y);
        expect(C.noise2(s, 2.5, y)).toBeCloseTo((a + b) / 2, 9);
        const c = C.noise2(s, 2, y + 1);
        expect(C.noise2(s, 2, y + 0.5)).toBeCloseTo((a + c) / 2, 9);
      }
      for (const [x, y] of [[1, 0.3], [4, 2.7], [0.4, 2], [3.3, 5]]) {
        expect(Math.abs(C.noise2(s, x - 1e-7, y) - C.noise2(s, x, y))).toBeLessThan(1e-5);
        expect(Math.abs(C.noise2(s, x, y - 1e-7) - C.noise2(s, x, y))).toBeLessThan(1e-5);
      }
    }
  });
  // Golden digests of the drawings. A change to the drawing math changes them: look at the
  // swatches (node scripts or the recipe card), then update the numbers on purpose.
  test('golden drawings for every style', async () => {
    const { hashSeed } = await import('../src/sketch.js');
    const got = Object.fromEntries(C.STYLES.map((s) => [s.id, [hashSeed(JSON.stringify(C.hankShapes(s.id, three.parts))), hashSeed(JSON.stringify(C.hankShapes(s.id, three.parts, 0))), hashSeed(JSON.stringify(C.knitShapes(s.id, three.parts)))]]));
    expect(got).toEqual(GOLDEN);
  });
});
const GOLDEN = {"solid":[1582152177,1473330008,1330929950],"tonal":[1469886647,1257242954,868654568],"kettle":[314955260,1527668990,63584512],"gradient":[1281458469,352005960,362916262],"variegated":[609883773,1490552022,662108874],"space":[516742806,613880887,440206972],"speckled":[101076038,624444,1808956492],"striping":[2081052723,1812771001,432543880],"heather":[774349088,759884594,1046239748]};

describe('zip import of an old journal', () => {
  test('an old export gains a solid colorway and keeps every field', async () => {
    const { buildExport, parseImport } = await import('../src/archive.js');
    const zip = buildExport({ journal: [CLOUD_ENTRY], folders: [], shelf: [] }, []);
    const { doc } = parseImport(zip);
    const e = doc.journal[0];
    for (const k of Object.keys(CLOUD_ENTRY)) expect(e[k]).toEqual(CLOUD_ENTRY[k]);
    expect(e.colorway.style).toBe('solid');
    expect(e.colorway.parts.length).toBe(1);
    expect(e.colorway.parts[0].hex).toBe(CLOUD_ENTRY.hex);
  });
  test('a new export with a colorway comes back the same', async () => {
    const { buildExport, parseImport } = await import('../src/archive.js');
    const [part] = C.colorwayOf(CLOUD_ENTRY).parts;
    const entry = { ...CLOUD_ENTRY, colorway: { style: 'variegated', parts: [{ ...part, share: 50 }, P('p2', '#3A7BD5', 50)] } };
    const { doc } = parseImport(buildExport({ journal: [entry], folders: [], shelf: [] }, []));
    expect(doc.journal[0]).toEqual(C.migrateEntry(entry));
    expect(doc.journal[0].colorway.style).toBe('variegated');
  });
});
