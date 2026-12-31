// From an item and a yarn to stitches: how many, in which order on the yarn, how much yarn, and one answer with plain numbers.
import { describe, expect, test } from 'bun:test';
import { MAX_CELLS, STITCH_WIDTH, buildItem, gaugeOf, shapes } from '../src/knit/build.js';
import { MODULES } from '../src/knit/data/index.js';
import { linearHex } from '../src/knit/dye.js';
import { turn } from '../src/knit/engine/vec.js';
import { chosen, placed } from '../src/knit/parts.js';
import { answerWish, dyeItem, prepareItem } from '../src/knit/prepare.js';
import { registry, skeinFrom } from '../src/knit/schema.js';

const lib = registry(MODULES);
const TAU = Math.PI * 2;
const item = (id) => lib.items.get(id);
const gauge = (id) => gaugeOf(lib.yarns.get(id));
const build = (id, yarn = 'merino-dk', choice = {}) => buildItem(item(id), lib.stitches, gauge(yarn), choice);
const count = (b) => b.groups.reduce((a, g) => a + g.packed.n, 0);
const meters = (b) => b.runs.map((x) => x / 100);
const all = (list) => list.reduce((a, b) => a + b, 0);
const group = (b, stitch) => b.groups.find((g) => g.stitch === stitch);
const size = (b, k) => b.hi[k] - b.lo[k];
// The cells of a group as the shader reads them from the texture.
const cellsOf = ({ packed }) => Array.from({ length: packed.n }, (_, i) => {
  const d = packed.data.subarray(i * 24, i * 24 + 24);
  return { s: d[3], long: d[7], slot: d[11] % 8, flip: (d[11] >> 3) % 2, shape: d[11] >> 4, flat: Math.floor(d[15]), at: Array.from(packed.center.subarray(i * 3, i * 3 + 3)) };
});
const apart = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));
const skein = (yarn, color, more = {}) => ({ yarn, style: 'solid', seed: 1, parts: [{ share: 1, color }], ...more });

describe('gauge', () => {
  test('a thinner yarn always has smaller stitches, with no jump. Thin yarn gets smaller more slowly', () => {
    let was = 0;
    for (let r = 0.02; r < 0.2; r += 0.001) {
      const { w } = gaugeOf({ radius: r });
      expect(w).toBeGreaterThan(was);
      if (was) expect(w - was).toBeLessThan(0.0075);
      was = w;
    }
    expect(gaugeOf({ radius: 0.1 }).w).toBeCloseTo(0.1 * STITCH_WIDTH, 9);
    expect(gaugeOf({ radius: 0.035 }).w / gaugeOf({ radius: 0.07 }).w).toBeGreaterThan(0.7);
  });
  test('two strands are as thick as one yarn with the area of both, and open work is wider', () => {
    expect(gaugeOf({ radius: 0.1, held: 4 })).toEqual(gaugeOf({ radius: 0.2 }));
    const [plain, open] = [gaugeOf({ radius: 0.1 }), gaugeOf({ radius: 0.1, open: 1.5 })];
    expect(open.r).toBe(plain.r);
    expect(open.w).toBeCloseTo(plain.w * 1.5, 9);
  });
});

describe('a swatch has the stitches that the user would cast on', () => {
  test.each([['stockinette', 24, 33], ['garter', 23, 46], ['rib', 31, 32], ['rib-1x1', 34, 32]])('%s: %d stitches and %d rows in 10 cm of DK', (stitch, wide, high) => {
    const b = build('swatch-knit', 'merino-dk', { stitch });
    const g = group(b, stitch);
    expect(10 / g.dims.w).toBeGreaterThan(wide - 1);
    expect(10 / g.dims.w).toBeLessThan(wide + 1);
    expect(10 / g.dims.h).toBeGreaterThan(high - 1);
    expect(10 / g.dims.h).toBeLessThan(high + 1);
    // 20 x 14 cm, and one chain link for each stitch of the first and of the last row.
    const [columns, rows] = [Math.round(20 / g.dims.w), Math.round(14 / g.dims.h)];
    expect(count(b)).toBe(columns * rows + columns * 2);
    expect(size(b, 0)).toBeCloseTo(20 - g.dims.w, 0);
    expect(size(b, 2)).toBeCloseTo(14, 0);
  });
  test('the width is their choice, and the start value counts without one', () => {
    const wide = (width) => count(build('swatch-knit', 'merino-dk', { width }));
    expect(count(build('swatch-knit'))).toBe(wide(20));
    expect(wide(10) * 2).toBe(wide(20));
    expect(wide(40)).toBe(wide(20) * 2);
    expect(size(build('swatch-knit', 'merino-dk', { width: 40 }), 0)).toBeGreaterThan(39);
    expect(chosen(item('swatch-knit'), { width: 7 })).toEqual({ stitch: 'stockinette', width: 7, worked: 'flat' });
    expect(chosen({}, { width: 7 })).toEqual({});
  });
  test('worked flat, the yarn goes back and forth: each stitch is next to the one before, and each second row comes back', () => {
    const g = group(build('swatch-knit', 'merino-dk', { stitch: 'garter' }), 'garter');
    const cells = cellsOf(g).sort((a, b) => a.s - b.s);
    const columns = Math.round(20 / g.dims.w);
    for (let i = 1; i < cells.length; i++) expect(apart(cells[i].at, cells[i - 1].at)).toBeLessThan(g.dims.w * 1.6);
    expect(cells[0].at[0]).toBeGreaterThan(9); // the user casts on and works from the right to the left
    expect(cells[columns - 1].at[0]).toBeLessThan(-9);
    expect([0, 1, 2, 3].map((r) => cells[r * columns].flip)).toEqual([1, 0, 1, 0]);
  });
  test('worked in the round, it is a tube that lies flat, and the yarn goes round and round in one way', () => {
    const b = build('swatch-knit', 'merino-dk', { stitch: 'garter', worked: 'round' });
    const g = group(b, 'garter');
    const cells = cellsOf(g).sort((a, c) => a.s - c.s);
    expect(cells.every((c) => c.flip === 1)).toBe(true);
    for (let i = 1; i < cells.length; i++) expect(apart(cells[i].at, cells[i - 1].at)).toBeLessThan(g.dims.w * 1.6);
    expect(size(b, 0)).toBeGreaterThan(9); // 20 cm around: two layers of 9.5 cm
    expect(size(b, 0)).toBeLessThan(10);
    const [up, down] = [cells.filter((c) => c.at[1] > 0.7).length, cells.filter((c) => c.at[1] < 0.3).length];
    expect(up / cells.length).toBeGreaterThan(0.35);
    expect(down / cells.length).toBeGreaterThan(0.35);
    // One round starts and ends at the side.
    expect(Math.abs(cells[0].at[0])).toBeGreaterThan(4.3);
  });
  test('crochet: the flat stitch shows its back on each second row, the round one does not. Only a flat piece has edges at its sides', () => {
    const [flat, round] = ['flat', 'round'].map((worked) => build('swatch-crochet', 'merino-dk', { worked }));
    expect(flat.groups.map((g) => g.stitch).sort()).toEqual(['single-flat', 'stockinette']);
    expect(round.groups.map((g) => g.stitch).sort()).toEqual(['single', 'stockinette']);
    const columns = Math.round(20 / group(round, 'single').dims.w);
    expect(group(round, 'stockinette').packed.n).toBe(columns * 2);
    const w = group(flat, 'stockinette').dims.w;
    expect(Math.abs(group(flat, 'stockinette').packed.n - columns * 2 - (2 * 14) / w)).toBeLessThan(2.1);
  });
  test('stockinette rolls: its sides to the back and its ends to the front. Garter stays flat', () => {
    const high = (stitch, near) => {
      const list = cellsOf(group(build('swatch-knit', 'merino-dk', { stitch }), stitch)).filter((c) => near(Math.abs(c.at[0]), Math.abs(c.at[2])));
      return all(list.map((c) => c.at[1])) / list.length;
    };
    const [middle, side, end] = [(x, z) => x < 5 && z < 4, (x, z) => x > 9.6 && z < 4, (x, z) => x < 5 && z > 6.6];
    expect(high('stockinette', middle) - high('stockinette', side)).toBeGreaterThan(0.15);
    expect(high('stockinette', end) - high('stockinette', middle)).toBeGreaterThan(0.12);
    for (const near of [side, end]) expect(Math.abs(high('garter', near) - high('garter', middle))).toBeLessThan(0.1);
  });
});

describe('yarn', () => {
  test('a swatch takes its stitches times the yarn of one stitch', () => {
    const b = build('swatch-knit');
    const w = group(b, 'stockinette').dims.w;
    expect(b.runs).toHaveLength(1);
    expect(b.runs[0]).toBeCloseTo(count(b) * 4.05 * w, 3);
    expect(build('swatch-knit', 'merino-dk', { width: 40 }).runs[0]).toBeCloseTo(b.runs[0] * 2, 3);
    // Measured on a swatch: 4.1 cm for a single crochet in DK. The books say 1.5 to 2 cm for a knit stitch.
    expect(cellsOf(group(build('swatch-crochet'), 'single-flat'))[0].long).toBeCloseTo(3.4, 0);
    expect(cellsOf(group(b, 'stockinette'))[0].long).toBeCloseTo(1.7, 1);
  });
  // Meters of yarn that a real one takes, for each slot.
  test.each([
    ['sweater', 'merino-dk', [[550, 1150], [90, 220], [8, 40]]],
    ['socks', 'sock', [[120, 260], [60, 160]]],
    ['beanie', 'merino-worsted', [[50, 130], [50, 130]]],
    ['animal', 'merino-dk', [[100, 260], [8, 45]]],
    ['blanket', 'merino-worsted', [[90, 300], [90, 300], [90, 380]]],
    ['shawl', 'sock', [[130, 480], [70, 320]]],
  ])('%s in %s', (id, yarn, ranges) => {
    const m = meters(build(id, yarn));
    expect(m).toHaveLength(item(id).slots.length);
    ranges.forEach(([lo, hi], k) => {
      expect(m[k]).toBeGreaterThan(lo);
      expect(m[k]).toBeLessThan(hi);
    });
  });
  test('the place on the yarn is its own for each slot, with no hole', () => {
    const b = build('beanie', 'merino-worsted');
    for (const slot of [0, 1]) {
      const cells = b.groups.flatMap(cellsOf).filter((c) => c.slot === slot).sort((a, c) => a.s - c.s);
      expect(cells[0].s).toBe(0);
      for (let i = 1; i < cells.length; i++) expect(Math.abs(cells[i - 1].s + cells[i - 1].long - cells[i].s)).toBeLessThan(0.01);
      const last = cells.at(-1);
      expect(last.s + last.long).toBeCloseTo(b.runs[slot], 1);
    }
  });
});

describe('a large item stays small enough for a phone', () => {
  test('each cell stands for more stitches, and the yarn stays about the same', () => {
    const [small, large] = [20, 160].map((width) => build('swatch-knit', 'sock', { width }));
    expect(small.coarse).toBe(1);
    expect(large.coarse).toBeGreaterThan(1);
    expect(count(large)).toBeLessThanOrEqual(MAX_CELLS);
    expect(large.runs[0] / small.runs[0]).toBeGreaterThan(7.4);
    expect(large.runs[0] / small.runs[0]).toBeLessThan(8.6);
    expect(large.groups[0].dims.r).toBeCloseTo(gauge('sock').r * large.coarse, 9);
    expect(size(large, 0)).toBeGreaterThan(158);
  });
  test('it takes the finest cells that fit, and it stops at 5', () => {
    const cloth = (wide, high) => ({ id: 'cloth', slots: [{ id: 'a', label: 'a' }], parts: [{ form: 'flat', stitch: 'stockinette', slot: 'a', wide, high }] });
    const at = (wide, high) => buildItem(cloth(wide, high), lib.stitches, gaugeOf({ radius: 0.1 }));
    // 0.426 x 0.3067 cm for a cell: 100 x 160 is 16000.
    expect([at(42.6, 49.07).coarse, count(at(42.6, 49.07))]).toEqual([1, 16000]);
    expect(at(42.6, 49.4).coarse).toBe(2);
    const huge = at(2000, 100);
    expect([huge.coarse, huge.groups[0].dims.w / 5]).toEqual([5, expect.closeTo(0.426, 9)]);
    expect(size(huge, 0)).toBeGreaterThan(1990); // as large as the user asked for, in cells of 5 stitches
    expect(count(huge)).toBe(Math.round(2000 / 2.13) * Math.round(100 / 1.5336));
    const seen = [];
    buildItem({ slots: [{ id: 'a', label: 'a' }], pieces: (h) => (seen.push(h.r), [h.flat({ stitch: 'stockinette', wide: () => 42.6, high: 80, surface: (u, v) => [u, v, 0] })]) }, lib.stitches, gaugeOf({ radius: 0.1 }));
    expect(seen).toEqual([0.1, 0.2]); // the helpers of an item work with the thicker yarn too
  });
  test.each([...lib.items.keys()])('%s in each yarn', (id) => {
    for (const yarn of ['sock', 'merino-worsted', 'mohair-silk']) {
      const b = build(id, yarn);
      expect(count(b)).toBeGreaterThan(900);
      expect(count(b)).toBeLessThanOrEqual(MAX_CELLS);
      for (const g of b.groups) for (const key of ['data', 'center', 'normal']) expect(g.packed[key].every(Number.isFinite)).toBe(true);
      expect(b.lo[1]).toBeGreaterThan(-0.6); // nothing goes through the paper
      // The ball holds all of the item.
      for (const { packed } of b.groups) for (let i = 0; i < packed.n; i += 7) expect(apart(packed.center.subarray(i * 3, i * 3 + 3), b.ball.c)).toBeLessThanOrEqual(b.ball.r);
    }
  });
});

describe('the helpers for an item', () => {
  const h = shapes(lib.stitches, { r: 0.1, w: 0.426 });
  test('a stitch that is not there says so', () => {
    expect(() => h.size('lost')).toThrow('no stitch "lost"');
    expect(() => buildItem({ slots: [{ id: 'a' }], parts: [{ form: 'flat', stitch: 'lost', slot: 'a', wide: 1, high: 1 }] }, lib.stitches, { r: 0.1, w: 0.4 })).toThrow('no stitch "lost"');
  });
  test('a round piece: the stitches follow its width, in steps of its wedges, and never more than in its even part', () => {
    const cup = h.round({ stitch: 'stockinette', profile: [[5, 0], [5, 6], [0.5, 12]], wedges: 8, even: 0.5 });
    const n = Array.from({ length: cup.rows }, (_, k) => cup.count(k));
    expect(n[0]).toBe(Math.round((TAU * 5) / 0.426 / 8) * 8);
    expect(cup.rows).toBeGreaterThan(38);
    expect(n.every((x) => x % 8 === 0 && x <= n[0])).toBe(true);
    for (let k = 1; k < n.length; k++) expect(n[k]).toBeLessThanOrEqual(n[k - 1]);
    expect(n.at(-1)).toBeLessThan(n[0] / 4);
    expect(new Set(n.slice(0, Math.floor(cup.rows / 2) - 1)).size).toBe(1);
    const rib = h.round({ stitch: 'stockinette', profile: [[5, 0], [5, 6]], stretch: 1.25, multiple: 4 });
    expect(rib.count(0)).toBe(Math.round((TAU * 5) / (0.426 * 1.25) / 4) * 4);
  });
  test('an edge is a chain with one link for each stitch, and it lies along its row', () => {
    const cloth = h.flat({ stitch: 'stockinette', wide: () => 10, high: 8, surface: (u, v) => [u * 10, v * 8, 0] });
    const n = cloth.count(0);
    for (const at of [0, 1]) {
      const e = h.edge({ of: cloth, slot: 0, at });
      expect([e.rows, e.count()]).toEqual([n, 1]);
      for (const v of [0.1, 0.5, 0.9]) {
        const [x, y, z] = e.surface(0.5, v);
        expect(x).toBeCloseTo((1 - v) * 10, 1);
        expect(Math.abs(y - at * 8)).toBeLessThan(0.1);
        expect(Math.abs(z)).toBeLessThan(0.1);
      }
    }
    const tip = h.flat({ stitch: 'stockinette', wide: (v) => 10 - 5 * v, high: 8, surface: (u, v) => [u * 10, v * 8, 0] });
    expect(h.edge({ of: tip, slot: 0, at: 1 }).rows).toBe(tip.count(tip.rows - 1));
    const side = h.edge({ of: cloth, slot: 0, side: 1 });
    expect(side.rows).toBe(Math.round(8 / 0.426));
    expect(Math.abs(side.surface(0.5, 0.5)[0] - 10)).toBeLessThan(0.1);
    expect(side.surface(0.5, 0.5)[1]).toBeCloseTo(4, 1);
    expect(Math.abs(h.edge({ of: cloth, slot: 0, side: 0 }).surface(0.5, 0.5)[0])).toBeLessThan(0.1);
  });
  test('a part goes to its place: it turns around z, then x, then y', () => {
    const [p, t] = [[1, 2, 3], [0.4, -0.7, 1.1]];
    const want = turn(turn(turn(p, [0, 0, 1], t[2]), [1, 0, 0], t[0]), [0, 1, 0], t[1]);
    placed({ at: [5, 6, 7], turn: t })(p).forEach((x, k) => expect(x).toBeCloseTo(want[k] + 5 + k, 9));
    expect(placed()(p)).toEqual(p);
  });
});

describe('the answer to a wish', () => {
  test.each([...lib.items.keys()])('%s: plain numbers only, and no number is missing', (id) => {
    const a = answerWish(lib, { item: id, skeins: [skein('sock', '#AA3355'), skein('sock', '#33AA88', { style: 'kettle' })] });
    const bad = [];
    const look = (x, path) => {
      if (ArrayBuffer.isView(x)) { if (!x.every(Number.isFinite)) bad.push(path); }
      else if (typeof x === 'function' || (typeof x === 'number' && !Number.isFinite(x))) bad.push(path);
      else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) look(y, `${path}.${k}`);
    };
    look(a, id);
    expect(bad).toEqual([]);
    expect(Object.keys(a.tables).sort()).toEqual([...new Set(a.groups.map((g) => g.stitch))].sort());
    expect([a.stands, a.stuffed, a.closed]).toEqual([id === 'animal', id === 'animal', !['swatch-knit', 'swatch-crochet', 'shawl', 'blanket'].includes(id)]);
    expect(a.per10).toBeGreaterThan(8);
    expect(a.picture.data).toHaveLength(a.picture.w * a.picture.h * a.picture.layers * 4);
    for (const t of Object.values(a.tables)) expect(t.long).toBeGreaterThan(1);
  });

  const of = (...list) => list.map((r) => skeinFrom(lib, r));
  const swatch = (more = {}, yarn = 'merino-dk') => prepareItem(item('swatch-knit'), lib.stitches, of(skein(yarn, '#AA3355')), more);
  test('their own gauge: the stitches get that size, and the answer says it', () => {
    expect(swatch().per10).toBe(24);
    for (const stitch10 of [16, 22, 30.5]) {
      const a = swatch({ stitch10 });
      expect(a.per10).toBe(stitch10);
      expect(group(a, 'stockinette').dims.w).toBeCloseTo(10 / stitch10, 6);
      expect(group(a, 'stockinette').dims.r).toBeCloseTo(gauge('merino-dk').r, 9); // the same yarn
    }
    const garter = swatch({ stitch10: 18, choice: { stitch: 'garter' } });
    expect(group(garter, 'garter').dims.w).toBeCloseTo(10 / 18, 6);
    const wide = swatch({ stitch10: 30, choice: { width: 160 } });
    expect(wide.coarse).toBeGreaterThan(1);
    expect(wide.per10).toBe(30);
  });
  test('the thickest yarn sets the gauge, and a yarn that goes double takes twice the length', () => {
    const two = prepareItem(item('beanie'), lib.stitches, of(skein('sock', '#AA3355'), skein('merino-worsted', '#AA3355')));
    expect(group(two, 'rib').dims.r).toBeCloseTo(gauge('merino-worsted').r, 9);
    const mohair = swatch({}, 'mohair-silk');
    expect(mohair.runs[0]).toBeCloseTo(build('swatch-knit', 'mohair-silk').runs[0] * 2, 6);
  });
  test('a slot with its own color takes no skein, and too few skeins go on with the last one', () => {
    const { look, picture } = dyeItem(item('animal'), of(skein('sock', '#AA3355'), skein('sock', '#33AA88')));
    const layer = (k) => Array.from(picture.data.subarray(look.uSkein[k * 4] * picture.w * picture.h * 4, look.uSkein[k * 4] * picture.w * picture.h * 4 + 3));
    expect([2, 3, 4].map(layer)).toEqual([[0x3b, 0x2c, 0x33], [0x0e, 0x0d, 0x10], [0x3b, 0x2c, 0x33]]);
    expect(linearHex('#3B2C33')[0]).toBeGreaterThan(0);
    expect(layer(0)[0]).toBeGreaterThan(layer(0)[1]);
    expect(layer(1)[1]).toBeGreaterThan(layer(1)[0]);
    const one = dyeItem(item('beanie'), of(skein('sock', '#AA3355')));
    expect([one.picture.layers, one.look.uSkein[0], one.look.uSkein[4]]).toEqual([1, 0, 0]);
    // The fixed slots of an animal go between: the next skein is for the next slot that takes one.
    const odd = { slots: [{ id: 'a', label: 'a', fixed: '#102030' }, { id: 'b', label: 'b' }, { id: 'c', label: 'c' }] };
    const c = dyeItem(odd, of(skein('sock', '#AA3355'), skein('sock', '#33AA88')));
    expect(c.picture.layers).toBe(3);
    expect(Array.from(c.picture.data.subarray(0, 3))).toEqual([0x10, 0x20, 0x30]);
  });
  test('the filling of a toy presses its yarn flat', () => {
    for (const g of build('animal').groups.filter((x) => x.stitch === 'single')) expect(g.dims.r / gauge('merino-dk').r).toBeLessThan(0.95);
    expect(build('beanie').groups[0].dims.r).toBeCloseTo(gauge('merino-dk').r, 9);
  });
  test('a bead has its own size and shines, a wool slot does not', () => {
    const { look } = dyeItem(item('animal'), of(skein('sock', '#AA3355')));
    expect(look.uYarn[3 * 4 + 3]).toBeCloseTo(0.46 * 1.3, 5);
    expect([look.uSheen[3 * 4 + 3], look.uSheen[3]]).toEqual([1, 0]);
    expect([look.uBody[3 * 4 + 2], look.uBody[2] > 0]).toEqual([0, true]); // glass is smooth, wool has lumps
    expect(look.uYarn[4 * 4 + 3]).toBeCloseTo(gauge('sock').r, 6);
  });
  test('a second set of colors for the comparison has its own layers. A fixed color is the same on both sides', () => {
    const { look, picture } = dyeItem(item('beanie'), of(skein('sock', '#AA3355'), skein('sock', '#33AA88')), 1, of(skein('sock', '#112255'), skein('sock', '#33AA88')));
    expect(picture.layers).toBe(3);
    expect(Array.from(look.uOther.subarray(0, 2))).toEqual([2, 0]);
    const none = dyeItem(item('beanie'), of(skein('sock', '#AA3355')));
    expect(Array.from(none.look.uOther)).toEqual([0, 0, 0, 0, 0, 0]);
    const toy = dyeItem(item('animal'), of(skein('sock', '#AA3355')), 1, of(skein('sock', '#112255')));
    expect(Array.from(toy.look.uOther).map((x) => x !== 0)).toEqual([true, true, false, false, false, false]);
  });
  test('only new colors: the picture and the look, as a full answer gives them, and no stitches', () => {
    const wish = { item: 'swatch-knit', skeins: [skein('merino-dk', '#33AA88')] };
    const [full, dyed] = [answerWish(lib, wish), answerWish(lib, { ...wish, only: 1 })];
    expect(Object.keys(dyed).sort()).toEqual(['look', 'picture']);
    expect(dyed.picture).toEqual(full.picture);
    expect(dyed.look).toEqual(full.look);
    const coarse = answerWish(lib, { ...wish, only: 2 });
    expect(coarse.look.uYarn[3]).toBeCloseTo(full.look.uYarn[3] * 2, 6);
  });
  test('another seed, yarn or way to dye is another picture', () => {
    const base = skein('merino-dk', '#AA3355');
    for (const more of [{ seed: 2 }, { yarn: 'merino-worsted' }, { style: 'tonal' }, { touch: { level: 0.5 } }]) expect(dyeItem(item('beanie'), of(base, { ...base, ...more })).picture.layers).toBe(2);
  });
});
