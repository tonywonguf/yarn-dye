// The color of the wool in the preview: the dye math, the picture of a skein, what a recipe card hands over, and the list of yarns.
import { describe, expect, test } from 'bun:test';
import { deltaE2000, linearToLab, parseHex, rgbToLab, srgbToLinear, toHex, labToRgb } from '../src/color.js';
import { MODULES } from '../src/knit/data/index.js';
import { absorbance, bakeSkein, dyeFor, fiberColor, inBundle, linearHex } from '../src/knit/dye.js';
import { blendFiber } from '../src/knit/look.js';
import { problems, registry, skeinFrom } from '../src/knit/schema.js';
import { against, lookOf, meanHex, skeinOf } from '../src/knit/wish.js';
import { TAKES_MIN, fromShelf, whyNot, yarnChoices } from '../src/knit/yarn-choice.js';
import { chooseJars, chooseMix, predictLinear } from '../src/mix.js';
import { pickOfJars } from '../src/pick.js';
import { partPlans } from '../src/partplans.js';
import { recipe } from '../src/recipe.js';
import { defaultShelf } from '../src/store.js';
import { cleanYarn } from '../src/yarn.js';

const lib = registry(MODULES);
const pure = (id) => blendFiber(lib.fibers, [{ id, pct: 100 }]);
const RECIPES = [
  [{ hex: '#FFC20E', dosPct: 1 }],
  [{ hex: '#E5197E', dosPct: 0.5 }, { hex: '#FFC20E', dosPct: 0.55 }],
  [{ hex: '#00A3B4', dosPct: 2 }, { hex: '#2B2A33', dosPct: 0.4 }],
  [],
];
const dE = (a, b) => deltaE2000(linearToLab(a), linearToLab(b));
const close = (a, b, digits = 5) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], digits));
// The mean color of a picture, in linear light.
const meanOf = ({ data }) => {
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += srgbToLinear(data[i + c] / 255);
  return sum.map((x) => x / (data.length / 4));
};

describe('the color is the prediction of the app', () => {
  test('white wool with no surface light: exactly the color of src/mix.js', () => {
    for (const lines of RECIPES) close(fiberColor(absorbance(lines)), predictLinear(lines), 9);
  });
  test('each house yarn stays near it, and a fiber that takes no dye keeps its own color', () => {
    const teal = absorbance(RECIPES[2]);
    for (const yarn of lib.yarns.values()) expect(dE(fiberColor(teal, blendFiber(lib.fibers, yarn.fibers)), predictLinear(RECIPES[2]))).toBeLessThan(9);
    close(fiberColor(teal, pure('cotton')), linearHex(lib.fibers.get('cotton').base), 6);
  });
  test('the dose: twice the dose is twice the dye. The frost of a fiber adds light from its surface', () => {
    const k = absorbance(RECIPES[1]);
    close(fiberColor(k, undefined, 2), fiberColor(k.map((x) => x * 2)), 12);
    const matte = { base: [0.8, 0.8, 0.8], frost: 0.25, keep: 1 };
    const clear = fiberColor(k, { ...matte, frost: 0 });
    close(fiberColor(k, matte), clear.map((x) => x * 0.75 + 0.8 * 0.25), 12);
  });
  test('the way back: the wool gets the color that was asked for', () => {
    for (const id of ['merino', 'wool', 'silk', 'nylon', 'yak']) {
      const fiber = pure(id);
      const want = linearHex('#7A4B6B').map((x, i) => Math.min(x, fiber.base[i]));
      expect([id, fiberColor(dyeFor(want, fiber), fiber).map((x) => +x.toFixed(9))]).toEqual([id, want.map((x) => +x.toFixed(9))]);
    }
    close(fiberColor(dyeFor([0.2, 0.4, 0.05])), [0.2, 0.4, 0.05], 9);
  });
  test('a color that is lighter than the bare wool stays bare, black stays finite, cotton takes nothing', () => {
    const wool = pure('wool');
    dyeFor([1, 1, 1], wool).forEach((x) => expect(x).toBeCloseTo(0, 12));
    for (const x of dyeFor([0, 0, 0], wool)) expect(x > 100 && x < 1000).toBe(true);
    expect(dyeFor([0.1, 0.1, 0.1], pure('cotton'))).toEqual([0, 0, 0]);
  });
  test('a color as linear light', () => {
    expect(linearHex('#FFFFFF').map((x) => +x.toFixed(6))).toEqual([1, 1, 1]);
    expect(linearHex('#800000')[0]).toBeCloseTo(0.2159, 3);
    expect(linearHex('#800000')[1]).toBe(0);
  });
});

const TAU = Math.PI * 2;
const BLUE = { k: [2, 1, 0.1], share: 1 };
const LOOP = 160;
// A placement that keeps what the engine tells it.
const probe = (more = {}, answer = (p, out) => (out[0] = 1)) => {
  const seen = [];
  return { seen, id: 'probe', field: (ctx) => ((seen.ctx = ctx), (p, out) => (seen.push({ ...p, q: [...p.q] }), answer(p, out))), ...more };
};
const bake = (placement, more = {}) => bakeSkein({ parts: [BLUE], placement, seed: 5, loop: LOOP, wraps: 12, width: 256, ...more });
const round = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5); // distance on a loop

describe('the picture of a skein', () => {
  test('a solid skein has the color that the app predicts, at each place of the loop', () => {
    const b = bakeSkein({ parts: [{ k: absorbance(RECIPES[1]), share: 1 }], placement: lib.placements.get('solid'), seed: 4, wraps: 12, width: 256 });
    expect(dE(meanOf(b), predictLinear(RECIPES[1]))).toBeLessThan(1.5);
    expect(b.where).toHaveLength(1);
    expect(b.where[0]).toHaveLength(64);
    for (const x of b.where[0]) expect(x).toBeCloseTo(1, 1);
  });
  test('its size: one layer, or one for each ply when the plies differ', () => {
    const one = bake(probe(), { width: 64, plies: 3 });
    expect([one.w, one.h, one.layers, one.loop, one.data.length]).toEqual([64, 12, 1, LOOP, 64 * 12 * 4]);
    const p = probe({ byPly: true }, (q, out) => (out[0] = q.ply));
    const three = bake(p, { width: 64, plies: 3 });
    expect([three.layers, three.data.length]).toEqual([3, 64 * 12 * 3 * 4]);
    const red = [0, 1, 2].map((l) => three.data[l * 64 * 12 * 4]);
    expect(red[0]).toBeGreaterThan(red[1]);
    expect(red[1]).toBeGreaterThan(red[2]);
    expect([3, 67, 64 * 12 * 3 * 4 - 1].map((i) => three.data[i])).toEqual([255, 255, 255]);
    three.where[0].forEach((x) => expect(x).toBeCloseTo(1, 5)); // the mean of 0, 1 and 2
    const usual = bakeSkein({ parts: [BLUE], placement: probe() });
    expect([usual.w, usual.h, usual.layers, usual.loop]).toEqual([1024, 120, 1, 160]);
  });
  test('the same seed gives the same skein, another seed or another way to dye another one', () => {
    const skein = (seed, id = 'kettle') => bake(lib.placements.get(id), { seed, wraps: 6, width: 128 }).data;
    expect(skein(3)).toEqual(skein(3));
    expect(skein(3)).not.toEqual(skein(5));
    expect(skein(3)).not.toEqual(skein(3, 'tonal'));
  });
  test('the shares of the parts: a stripe of 70 percent takes 70 percent of the yarn', () => {
    const parts = [{ ...BLUE, share: 70 }, { k: [0.1, 1, 2], share: 30 }];
    for (const id of ['variegated', 'space', 'striping']) {
      // Self-striping runs for meters, so it needs a long skein.
      const b = bake(lib.placements.get(id), { parts, wraps: 62, width: 64 });
      const [x, y] = b.where.map((w) => w.reduce((a, v) => a + v, 0));
      expect([id, Math.abs(x / (x + y) - 0.7) < 0.06]).toEqual([id, true]);
    }
  });
  test('a gradient goes from the first color to the last one, with no way back', () => {
    const { data } = bake(lib.placements.get('gradient'), { parts: [{ k: [6, 0, 0], share: 1 }, { k: [0, 0, 6], share: 1 }], wraps: 40, width: 64 });
    const red = Array.from({ length: 40 }, (_, w) => data[w * 64 * 4]);
    expect(red[0]).toBeLessThan(100);
    expect(red[39]).toBeGreaterThan(230);
    for (let w = 4; w < 40; w += 4) expect(red[w]).toBeGreaterThan(red[w - 4] - 12);
  });
  test('the dyes add up, each one at its place', () => {
    const parts = [{ k: [3, 0, 0], share: 1 }, { k: [0, 0, 3], share: 1 }];
    const b = bake(probe({}, (p, out) => ((out[0] = p.u < 0.5 ? 1 : 0), (out[1] = 0.5))), { parts });
    const mean = (i) => b.where[i].reduce((s, x) => s + x, 0) / b.where[i].length;
    expect(mean(0)).toBeCloseTo(0.5, 2);
    expect(mean(1)).toBeCloseTo(0.5, 5);
    expect([b.where[0][16], b.where[0][48]].map((x) => +x.toFixed(5))).toEqual([1, 0]);
    const px = (x) => Array.from(b.data.slice(x * 4, x * 4 + 3));
    expect(px(64)[0]).toBeLessThan(px(192)[0] - 60); // red light goes away only in the first half
    expect(px(64).slice(1)).toEqual(px(192).slice(1));
    const undyed = Math.round(255 * (1.055 * 0.9 ** (1 / 2.4) - 0.055));
    expect(px(192)[0]).toBeCloseTo(undyed, -0.5);
  });
});

describe('one yarn with no seam', () => {
  const p = probe();
  bake(p);
  const at = (w, x) => p.seen[w * 256 + x];
  test('the angle on the hank is the place in the loop, and all wraps are in one round bundle', () => {
    let [far, wide] = [0, 0];
    for (const s of p.seen) {
      expect(round(Math.atan2(s.q[1], s.q[0]) / TAU, s.u)).toBeLessThan(1e-6);
      const out = Math.hypot(s.q[0], s.q[1]) - LOOP / TAU;
      expect(Math.hypot(out, s.q[2])).toBeLessThan(2.25);
      [far, wide] = [Math.max(far, Math.abs(out)), Math.max(wide, Math.abs(s.q[2]))];
    }
    expect(far).toBeGreaterThan(1.7);
    expect(wide).toBeGreaterThan(1.7);
  });
  test('the end of a wrap is the start of the next one, and the last one meets the first', () => {
    for (let w = 0; w < 24; w += 0.25) {
      const [a, b] = [inBundle(w, 24), inBundle(w + 0.001, 24)];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.03);
      expect(Math.hypot(...a)).toBeLessThanOrEqual(1);
    }
    close(inBundle(0, 24), inBundle(24, 24), 9);
    close(inBundle(-1, 24), inBundle(23, 24), 9);
    close(inBundle(23.999999, 24), inBundle(0, 24), 4);
    // The yarn fills the bundle evenly: half of the wraps are in the inner half of its area.
    const inner = Array.from({ length: 24 }, (_, w) => Math.hypot(...inBundle(w, 24))).filter((r) => r * r < 0.5);
    expect(inner).toHaveLength(12);
  });
  test('the length along the yarn goes from 0 to the end of the skein', () => {
    for (const [w, x] of [[0, 0], [3, 100], [11, 255]]) {
      const cm = (w + (x + 0.5) / 256) * LOOP;
      expect(at(w, x).s).toBeCloseTo(cm, 6);
      expect(at(w, x).along).toBeCloseTo(cm / (LOOP * 12), 9);
      expect([at(w, x).w, at(w, x).ply]).toEqual([w, 0]);
    }
  });
  test('the dye creeps at most 1.7 cm to each side, smooth along a strand, new for each strand', () => {
    const creep = p.seen.map((s, i) => (((s.u - ((i % 256) + 0.5) / 256 + 1.5) % 1) - 0.5) * LOOP); // cm
    expect(Math.max(...creep.map(Math.abs))).toBeLessThanOrEqual(1.7);
    expect(Math.max(...creep)).toBeGreaterThan(1);
    expect(Math.min(...creep)).toBeLessThan(-1);
    for (let i = 1; i < 256; i++) expect(Math.abs(creep[i] - creep[i - 1])).toBeLessThan(0.55);
    const apart = (w) => creep.slice(0, 256).reduce((s, x, i) => s + Math.abs(x - creep[w * 256 + i]), 0) / 256;
    for (const w of [1, 2, 3]) expect(apart(w)).toBeGreaterThan(0.4);
  });
});

test('what a placement can ask: the shares as sums from 0 to 1, and safe values for what is not given', () => {
  const p = probe();
  bake(p, { width: 2, wraps: 1, parts: [{ ...BLUE, share: 1 }, { ...BLUE, share: 3 }] });
  expect(p.seen.ctx.cum).toEqual([0.25, 1]);
  expect(p.seen.ctx).toMatchObject({ n: 2, loop: LOOP, wraps: 1, plies: 1, level: 0, pours: [], uneven: 1 });
  const { noise } = p.seen.ctx;
  for (const q of [[1.3, 0.2, 0.7], [0.1, 2.6, 0.4], [0.3, 0.9, 3.2]]) {
    expect(noise(2, q)).toBe(noise(1, q.map((x) => x * 2)));
    expect(noise(1, q, 4)).not.toBeCloseTo(noise(1, q), 3);
    expect(noise(1, q, 4)).not.toBeCloseTo(noise(1, q, -4), 3);
  }
  bake(p, { width: 2, wraps: 1, touch: { level: 0.4, pours: [0.2] }, fiber: { base: [0.8, 0.8, 0.8], frost: 0, keep: 1, uneven: 1.4 } });
  expect(p.seen.ctx).toMatchObject({ level: 0.4, pours: [0.2], uneven: 1.4 });
});

describe('from a card to a skein', () => {
  const shelf = defaultShelf();
  const settings = { yarnG: 200, dosPct: 1, stockPct: 1, rounding: 'notebook' };
  const jarsOf = (hex, rec = recipe(hex, settings)) => chooseJars(rec, rgbToLab(parseHex(hex)), shelf);
  const coral = lookOf('Living Coral', { hex: '#FF6F61', settings, shelf });
  const entry = { id: 'e1', name: 'reef', hex: '#7CCEF7', settings, colorway: { style: 'variegated', parts: [{ id: 'p1', hex: '#7CCEF7', dos: 1, share: 70 }, { id: 'p2', hex: '#FF6F61', dos: 3, share: 30 }] } };
  const plans = partPlans(entry, [], [], settings);
  const reef = lookOf('reef', { plans, entry, settings, shelf });

  test('one color: one part with the color of the jars and the color that the user wants', () => {
    const jars = jarsOf('#FF6F61');
    expect(coral).toMatchObject({ name: 'Living Coral', style: 'solid' });
    expect(coral.parts).toEqual([{ share: 100, want: '#FF6F61', mix: toHex(labToRgb(jars.predictedLab)) }]);
    expect(coral.dE).toBeCloseTo(jars.dE, 9);
    expect(coral.dE).toBeGreaterThan(0);
  });
  test('the same color gives the same skein, another color another one', () => {
    const seed = (hex) => lookOf('x', { hex, settings, shelf }).seed;
    expect(seed('#FF6F61')).toBe(coral.seed);
    expect(seed('#FF6F62')).not.toBe(coral.seed);
  });
  test('a colorway: a part for each color with its share, and the largest miss', () => {
    expect(reef.style).toBe('variegated');
    expect(reef.parts.map((p) => [p.share, p.want])).toEqual([[70, '#7CCEF7'], [30, '#FF6F61']]);
    const jars = plans.map((p) => jarsOf(p.part.hex, p.rec));
    expect(reef.parts.map((p) => p.mix)).toEqual(jars.map((j) => toHex(labToRgb(j.predictedLab))));
    expect(reef.dE).toBeCloseTo(Math.max(...jars.map((j) => j.dE)), 9);
    expect(lookOf('reef', { plans, entry: { ...entry, id: 'e2' }, settings, shelf }).seed).not.toBe(reef.seed);
    expect(lookOf('reef', { plans, entry: { ...entry, id: undefined }, settings, shelf }).seed).toBe(lookOf('x', { hex: entry.hex, settings, shelf }).seed);
  });
  test('with no jar that fits, the wool shows the color that the user wants, and the look says so', () => {
    const bare = lookOf('x', { hex: '#FF6F61', settings, shelf: [] });
    expect(bare.parts[0]).toEqual({ share: 100, want: '#FF6F61', mix: '#FF6F61' });
    expect([bare.none, bare.dE, coral.none, reef.none]).toEqual([1, 0, 0, 0]);
    expect(lookOf('reef', { plans, entry, settings, shelf: [] }).none).toBe(2);
  });
  test('the small picture has the mean of the parts in light, each one by its share', () => {
    const [r, g, b] = parseHex(meanHex({ parts: [{ share: 75, mix: '#FF0000' }, { share: 25, mix: '#0000FF' }] })).map(srgbToLinear);
    expect([r, g, b].map((x) => Math.round(x * 100) / 100)).toEqual([0.75, 0, 0.25]);
  });
  test('the other mixes of their shelf: their colors, what is new in them, and how far they are from theirs', () => {
    const all = chooseMix(recipe('#FF6F61', settings), rgbToLab(parseHex('#FF6F61')), shelf);
    expect(all.mixes.length).toBeGreaterThan(2);
    expect(coral.others.map((o) => o.hex)).toEqual(all.mixes.slice(1).map((m) => toHex(labToRgb(m.lab))));
    const [o] = coral.others;
    const used = all.mixes[0].jars.map((j) => j.id);
    const fresh = all.mixes[1].jars.filter((j) => !used.includes(j.id));
    expect(fresh.length).toBeGreaterThan(0);
    expect(o.name).toBe(fresh.map((j) => (j.number ? `${j.number} ${j.name}` : j.name)).join(', '));
    expect(o.dE).toBeCloseTo(deltaE2000(all.mixes[1].lab, all.mixes[0].lab), 9);
    // Another mix in use: that one is not in the list, and the best match is.
    const second = lookOf('x', { hex: '#FF6F61', settings: { ...settings, jars: pickOfJars(all.mixes[1].jars) }, shelf });
    expect(second.others.map((x) => x.hex)).toContain(coral.parts[0].mix);
    expect(second.others.map((x) => x.id)).not.toContain(o.id);
    // A colorway has a mix for each color, and an empty shelf has none.
    expect(reef.others).toEqual([]);
    expect(lookOf('x', { hex: '#FF6F61', settings, shelf: [] }).others).toEqual([]);
  });
  test('against another mix: its color takes the place of the wanted one, and the words change', () => {
    const [o] = coral.others;
    const two = against(coral, o.id);
    expect(two.parts).toEqual([{ share: 100, want: o.hex, mix: coral.parts[0].mix }]);
    expect(two.dE).toBe(o.dE);
    expect(coral.sides).toEqual(['wanted', 'mixed']);
    expect(two.sides).toEqual(['other mix', 'this mix']);
    expect(against(coral, '')).toBe(coral);
    expect(against(coral, 'gone')).toBe(coral);
  });
  test('the jars that the user picked give the color, for one color and for a part of a colorway', () => {
    const rec = recipe('#FF6F61', settings);
    const lab = rgbToLab(parseHex('#FF6F61'));
    const other = chooseMix(rec, lab, shelf).mixes[2];
    const jars = pickOfJars(other.jars);
    const picked = lookOf('x', { hex: '#FF6F61', settings: { ...settings, jars }, shelf });
    expect(picked.parts[0].mix).toBe(toHex(labToRgb(other.lab)));
    expect(picked.parts[0].mix).not.toBe(coral.parts[0].mix);
    expect(picked.dE).toBeCloseTo(other.dE, 9);
    const mine = partPlans({ ...entry, hex: '#FF6F61', settings: { ...settings, jars } }, [], [], settings);
    const cw = lookOf('reef', { plans: mine, entry, settings, shelf });
    expect(cw.parts[0].mix).toBe(reef.parts[0].mix);
    expect(cw.parts[1].mix).not.toBe(reef.parts[1].mix);
  });
  test('the skein for the worker has the colors of the jars, or the ones that the user wants', () => {
    const own = { id: 'own-1' };
    expect(skeinOf(reef, { yarn: 'sock', own })).toEqual({ yarn: 'sock', own, style: 'variegated', seed: reef.seed, parts: reef.parts.map((p) => ({ share: p.share, color: p.mix })) });
    expect(skeinOf(reef, { yarn: 'sock', own: null }, 'want').parts).toEqual([{ share: 70, color: '#7CCEF7' }, { share: 30, color: '#FF6F61' }]);
  });
  test('that skein has the color of the jars on real wool', () => {
    const s = skeinFrom(lib, skeinOf(coral, { yarn: 'merino-dk', own: null }));
    expect(dE(fiberColor(s.parts[0].k, s.fiber), linearHex(coral.parts[0].mix))).toBeLessThan(0.01);
  });
  test('one color for a small picture: the mean in light, not in numbers of the screen', () => {
    const two = { parts: [{ share: 1, mix: '#000000', want: '#FF0000' }, { share: 1, mix: '#FFFFFF', want: '#FF0000' }] };
    expect(meanHex(two)).toBe('#BCBCBC');
    expect(meanHex(two, 'want')).toBe('#FF0000');
    expect(meanHex({ parts: [{ share: 3, mix: '#000000' }, { share: 1, mix: '#FFFFFF' }] })).toBe('#898989');
  });
});

describe('the yarns that the user can choose', () => {
  const house = [...lib.yarns.values()];
  const yarn = (more) => cleanYarn({ id: 'y1', brand: 'Knit Picks', name: 'Stroll', fibers: [{ id: 'sw-merino', pct: 75 }, { id: 'nylon', pct: 25 }], weight: 'fingering', g: 50, len: 231, unit: 'yd', skeins: 2, ...more });
  test('their yarn is a good module, with the twist of the house yarn that is most like it', () => {
    const { yarn: like, own } = fromShelf(yarn(), house);
    expect(like).toBe('sock');
    expect(problems('yarns', own)).toEqual([]);
    expect(own).toMatchObject({ id: 'own-y1', label: 'Knit Picks Stroll', weight: 'fingering', plies: 3, twist: 2.3, radius: 0.062 });
    expect(own.per100).toBe(422); // 231 yards are 211 m, in 50 g
    expect(fromShelf(yarn({ unit: 'm', len: 100, g: 25 }), house).own.per100).toBe(400);
  });
  test('each weight class has its size: a heavier one is thicker and shorter', () => {
    const all = ['lace', 'fingering', 'sport', 'dk', 'worsted', 'aran', 'bulky', 'super-bulky', 'jumbo'].map((weight) => fromShelf(yarn({ weight, g: null, len: null }), house).own);
    for (const own of all) expect(problems('yarns', own)).toEqual([]);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].radius).toBeGreaterThan(all[i - 1].radius);
      expect(all[i].per100).toBeLessThan(all[i - 1].per100);
    }
  });
  test('with no weight class, the length says it. With nothing, it is DK wool', () => {
    expect(fromShelf(yarn({ weight: '', unit: 'm', g: 100, len: 200 }), house).own.weight).toBe('worsted');
    expect(fromShelf(yarn({ weight: '', unit: 'm', g: 100, len: 800 }), house).own.weight).toBe('lace');
    expect(fromShelf(yarn({ weight: '', len: null, fibers: [] }), house).own).toMatchObject({ weight: 'dk', per100: 230, fibers: [{ id: 'wool', pct: 100 }] });
    expect(fromShelf(yarn({ weight: '', g: null }), house).own.weight).toBe('dk');
  });
  test('a length that nobody spins stays in the limits', () => {
    expect(fromShelf(yarn({ g: 1, len: 5000 }), house).own.per100).toBe(1600);
    expect(fromShelf(yarn({ g: 1000, len: 2 }), house).own.per100).toBe(20);
  });
  test('only a fluffy yarn goes double on large needles', () => {
    const lace = (fibers) => fromShelf(yarn({ weight: 'lace', fibers }), house);
    const mohair = lace([{ id: 'mohair', pct: 72 }, { id: 'silk', pct: 28 }]);
    expect(mohair.yarn).toBe('mohair-silk');
    expect(mohair.own).toMatchObject({ held: 2, open: 1.45 });
    const smooth = lace([{ id: 'silk', pct: 100 }]).own;
    expect([smooth.held, smooth.open]).toEqual([undefined, undefined]);
    const little = lace([{ id: 'mohair', pct: 24 }, { id: 'silk', pct: 76 }]).own;
    expect(little.held).toBeUndefined();
  });

  const list = yarnChoices([yarn(), yarn({ id: 'y2', name: 'Plain', fibers: [], weight: 'dk' })], lib);
  test('their shelf goes first, then the house yarns in their order', () => {
    expect(list.map((y) => y.id)).toEqual(['own-y1', 'own-y2', ...lib.yarns.keys()]);
    expect(list.map((y) => y.mine)).toEqual([true, true, ...house.map(() => false)]);
    expect(list[0]).toMatchObject({ yarn: 'sock', label: 'Knit Picks Stroll', why: null });
    expect(list[0].own.id).toBe('own-y1');
    expect(list.at(-1)).toMatchObject({ yarn: house.at(-1).id, own: null });
    expect(list[0].meta).toBe('75% superwash merino, 25% nylon · fingering');
    expect(list[1].meta).toBe('no fibers on the shelf, shown as wool · DK');
    expect(list.find((y) => y.id === 'merino-dk').meta).toBe('100% superwash merino · DK');
  });
  test('the gauge number is the one of a real knitter', () => {
    const per10 = Object.fromEntries(list.map((y) => [y.id, y.per10]));
    // The Craft Yarn Council: worsted 16 to 20 stitches, DK 21 to 24, fingering 27 to 32; sock yarn goes firmer.
    expect(per10['merino-worsted']).toBeGreaterThanOrEqual(17);
    expect(per10['merino-worsted']).toBeLessThanOrEqual(20);
    expect(per10['merino-dk']).toBeGreaterThanOrEqual(21);
    expect(per10['merino-dk']).toBeLessThanOrEqual(24);
    expect(per10.sock).toBeGreaterThanOrEqual(30);
    expect(per10.sock).toBeLessThanOrEqual(36);
    expect(per10['own-y1']).toBe(per10.sock);
    expect(Number.isInteger(per10.sock)).toBe(true);
  });
  test('one line about each look', () => {
    const look = (fibers) => yarnChoices([yarn({ fibers })], lib)[0].look;
    expect(look([{ id: 'mohair', pct: 72 }, { id: 'silk', pct: 28 }])).toContain('halo');
    expect(look([{ id: 'silk', pct: 100 }])).toBe('shiny, colors look deep');
    expect(look([{ id: 'merino', pct: 75 }, { id: 'silk', pct: 25 }])).toBe('shiny, colors look deep');
    expect(look([{ id: 'sw-merino', pct: 100 }])).toBe('takes dye fast, clear and bright');
    expect(look([{ id: 'merino', pct: 100 }])).toBe('soft and matte, colors look calm');
    expect(look([{ id: 'merino', pct: 70 }, { id: 'cotton', pct: 30 }])).toMatch(/, the cotton stays pale$/);
    expect(look([{ id: 'merino', pct: 60 }, { id: 'cotton', pct: 20 }, { id: 'linen', pct: 20 }])).toMatch(/, the cotton and linen stay pale$/);
    expect(look([{ id: 'cotton', pct: 100 }])).toBe('acid dye does not hold on it');
  });
  test('a yarn that takes no acid dye gets a kind reason and what works', () => {
    const why = (...fibers) => {
      const f = fibers.map(([id, pct]) => ({ id, pct }));
      return whyNot({ fibers: f }, blendFiber(lib.fibers, f).takes);
    };
    expect(why(['merino', 100])).toBeNull();
    expect(why(['cotton', 100])).toBe('Acid dye holds on wool, silk and nylon. On this yarn it washes out. Cotton needs a fiber-reactive dye.');
    expect(why(['acrylic', 100])).toContain('Acrylic needs a disperse dye and a lot of heat.');
    expect(why(['cotton', 50], ['linen', 30], ['hemp', 20])).toContain('Cotton, linen and hemp need a fiber-reactive dye.');
    expect(why(['cotton', 50], ['acrylic', 50])).toContain('Cotton needs a fiber-reactive dye.');
    expect(why(['cotton', 80], ['merino', 20])).toBe('Only a small part of this yarn takes acid dye, so the color would stay very pale. Cotton needs a fiber-reactive dye.');
    expect(whyNot({ fibers: [{ id: 'cotton', pct: 65 }] }, TAKES_MIN)).toBeNull();
    expect(yarnChoices([yarn({ fibers: [{ id: 'cotton', pct: 100 }] })], lib)[0].why).toContain('Cotton needs');
  });
});
