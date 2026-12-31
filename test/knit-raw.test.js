// The wool before any dye: heather yarn with a second color in it, and tweed with knots of other fibers (src/knit/raw.js).
import { describe, expect, test } from 'bun:test';
import { deltaE2000, linearToLab, srgbToLinear } from '../src/color.js';
import { MODULES } from '../src/knit/data/index.js';
import { bakeSkein, dyeFor, fiberColor, linearHex } from '../src/knit/dye.js';
import { blendFiber, spun } from '../src/knit/look.js';
import { rawAt } from '../src/knit/raw.js';
import { problems, registry, skeinFrom } from '../src/knit/schema.js';
import { fromShelf, yarnChoices } from '../src/knit/yarn-choice.js';
import { cleanYarn } from '../src/yarn.js';

const lib = registry(MODULES);
const WOOL = blendFiber(lib.fibers, [{ id: 'wool', pct: 100 }]);
const GRAY = { base: '#5C6067', share: 0.4 };
const KNOTS = { every: 5, long: 0.4, colors: [{ hex: '#FFFFFF', keep: 0 }, { hex: '#202020', keep: 0.9 }] };
const dE = (a, b) => deltaE2000(linearToLab(a), linearToLab(b));
// The bare wool at many places of one ply: [s, base, keep].
const walk = (fiber, { ply = 0, seed = 7, to = 1500, step = 0.05 } = {}) => {
  const at = rawAt(fiber, seed);
  return Array.from({ length: Math.round(to / step) }, (_, i) => { const own = at(i * step, ply); return [i * step, [...own.base], own.keep]; });
};
const mean = (list) => list.reduce((a, x) => a + x, 0) / list.length;

describe('heather yarn: a second color in each ply', () => {
  const fiber = spun(WOOL, { heather: GRAY });
  const all = walk(fiber);
  test('the bare yarn is the mean of the two colors, and each place is between them', () => {
    const second = linearHex(GRAY.base);
    fiber.base.forEach((x, c) => {
      expect(x).toBeCloseTo(WOOL.base[c] * 0.6 + second[c] * 0.4, 9);
      expect(mean(all.map(([, b]) => b[c]))).toBeCloseTo(x, 2);
      for (const [, b] of all) expect(b[c] <= WOOL.base[c] + 1e-9 && b[c] >= second[c] - 1e-9).toBe(true);
    });
    expect(all.every(([, , keep]) => keep === WOOL.keep)).toBe(true);
  });
  test('it changes in soft streaks of about a centimeter, and each ply has its own', () => {
    const red = all.map(([, b]) => b[0]);
    const far = Math.max(...red) - Math.min(...red);
    expect(far).toBeGreaterThan((WOOL.base[0] - linearHex(GRAY.base)[0]) * 0.4);
    for (let i = 1; i < red.length; i++) expect(Math.abs(red[i] - red[i - 1])).toBeLessThan(far * 0.25); // no hard edge in half a millimeter
    const other = walk(fiber, { ply: 1 }).map(([, b]) => b[0]);
    expect(mean(red.map((x, i) => Math.abs(x - other[i])))).toBeGreaterThan(far * 0.1);
  });
  test('dye that gives a color on plain wool comes out deeper here, never lighter', () => {
    const skein = (yarn) => skeinFrom(lib, { yarn, style: 'solid', seed: 3, parts: [{ share: 1, color: '#C97B5A' }] });
    const [plain, heather] = ['merino-worsted', 'merino-heather'].map((id) => skein(id));
    expect(plain.fiber.raw).toBeUndefined();
    expect(heather.parts[0].k).toEqual(plain.parts[0].k);
    const [a, b] = [plain, heather].map((s) => fiberColor(s.parts[0].k, s.fiber));
    b.forEach((x, c) => expect(x).toBeLessThan(a[c]));
    expect(dE(a, linearHex('#C97B5A'))).toBeLessThan(0.5);
  });
});

describe('tweed: knots of other fibers', () => {
  const fiber = spun(WOOL, { flecks: KNOTS });
  const all = walk(fiber);
  const knots = [];
  for (const [s, b, keep] of all) {
    if (b.every((x, c) => x === WOOL.base[c]) && keep === WOOL.keep) continue;
    const last = knots.at(-1);
    if (last && s - last.to < 0.11) Object.assign(last, { to: s, light: Math.max(last.light, b[0]), dark: Math.min(last.dark, b[0]), low: Math.min(last.low, keep) });
    else knots.push({ from: s, to: s, light: b[0], dark: b[0], low: keep });
  }
  test('about one knot in each part of the ply, never longer than it should be', () => {
    expect(fiber.base).toEqual(WOOL.base);
    expect(knots.length).toBeGreaterThan(1500 / KNOTS.every - 25);
    expect(knots.length).toBeLessThanOrEqual(1500 / KNOTS.every);
    for (const k of knots) expect(k.to - k.from).toBeLessThanOrEqual(KNOTS.long * 1.3 + 0.06);
    // They do not stand in a row: the way from one to the next changes.
    const ways = knots.slice(1).map((k, i) => k.from - knots[i].from);
    expect(Math.max(...ways) - Math.min(...ways)).toBeGreaterThan(KNOTS.every);
  });
  test('all its colors show, and a knot of plant fiber holds no dye', () => {
    const [light, dark] = [knots.filter((k) => k.light > WOOL.base[0]), knots.filter((k) => k.dark < 0.1)];
    expect(light.length).toBeGreaterThan(knots.length * 0.25);
    expect(dark.length).toBeGreaterThan(knots.length * 0.25);
    expect(Math.min(...light.map((k) => k.low))).toBe(0);
    expect(Math.min(...dark.map((k) => k.low))).toBeCloseTo(0.9, 6);
  });
  test('in a red pot the white knots stay white, the dark ones stay dark, and the wool gets the color', () => {
    const red = linearHex('#B02A3A');
    const s = bakeSkein({ parts: [{ k: dyeFor(red, WOOL), share: 1 }], placement: lib.placements.get('solid'), fiber, seed: 5, wraps: 40, plies: 2 });
    expect([s.layers, s.data.length]).toEqual([2, 1024 * 40 * 2 * 4]); // each ply has its own knots
    let [white, near, black] = [0, 0, 0];
    for (let i = 0; i < s.data.length; i += 4) {
      const c = [0, 1, 2].map((k) => srgbToLinear(s.data[i + k] / 255));
      if (c[1] > 0.6) white++;
      if (dE(c, red) < 12) near++;
      if (c[0] < 0.05) black++;
    }
    const n = s.data.length / 4;
    expect(near / n).toBeGreaterThan(0.85);
    expect(white / n).toBeGreaterThan(0.005);
    expect(white / n).toBeLessThan(0.06);
    expect(black / n).toBeGreaterThan(0.005);
  });
  test('a knot is full in its middle and fades at its two ends', () => {
    const at = rawAt(spun(WOOL, { flecks: { ...KNOTS, colors: [KNOTS.colors[0]] } }), 11);
    const keeps = Array.from({ length: 5000 }, (_, i) => at(i / 1000, 0).keep / WOOL.keep).filter((k) => k < 1);
    const full = keeps.filter((k) => k === 0).length / keeps.length;
    expect(full).toBeCloseTo(0.6, 1);
    expect(keeps[0]).toBeGreaterThan(0.9);
    expect(keeps.at(-1)).toBeGreaterThan(0.9);
  });
  test('the same seed gives the same knots, another one gives others', () => {
    const line = (seed) => JSON.stringify(walk(fiber, { seed, to: 60 }));
    expect(line(3)).toBe(line(3));
    expect(line(3)).not.toBe(line(4));
  });
  test('knots and a second color can be in one yarn', () => {
    const both = walk(spun(WOOL, { flecks: KNOTS, heather: GRAY }));
    expect(both.some(([, , keep]) => keep === 0)).toBe(true);
    expect(new Set(both.filter(([, , keep]) => keep === WOOL.keep).map(([, b]) => b[0].toFixed(3))).size).toBeGreaterThan(20);
  });
});

describe('the special yarns in the list', () => {
  const house = [...lib.yarns.values()];
  const mine = (name, more) => fromShelf(cleanYarn({ id: 'y1', brand: 'Mill', name, fibers: [{ id: 'wool', pct: 100 }], weight: 'worsted', g: 100, len: 200, unit: 'm', skeins: 1, ...more }), house);
  test('a yarn without them stays as it is', () => expect(spun(WOOL, lib.yarns.get('sock'))).toBe(WOOL));
  test('only a yarn of their shelf with the word in its name gets that look', () => {
    expect(mine('Donegal Tweed').own.flecks).toEqual(lib.yarns.get('tweed').flecks);
    expect(mine('Gray Heather', { fibers: [{ id: 'merino', pct: 100 }] }).own.heather).toEqual(lib.yarns.get('merino-heather').heather);
    for (const weight of ['fingering', 'dk', 'worsted', 'aran']) for (const id of ['wool', 'merino']) {
      const { own } = mine('Plain', { weight, fibers: [{ id, pct: 100 }] });
      expect([weight, id, own.flecks, own.heather]).toEqual([weight, id, undefined, undefined]);
      expect(problems('yarns', own)).toEqual([]);
    }
    expect(mine('Fine tweed', { weight: 'fingering' }).own).toMatchObject({ radius: 0.062, flecks: { every: 18 } });
  });
  test('the list says what the dye does on them', () => {
    const look = Object.fromEntries(yarnChoices([], lib).map((y) => [y.id, y.look]));
    expect(look.tweed).toBe('small flecks, some of them keep their own color');
    expect(look['merino-heather']).toBe('two colors in the bare yarn, so each color comes out deeper than its chip');
  });
  test('a wrong module says what is wrong', () => {
    const y = { ...lib.yarns.get('tweed'), flecks: { ...KNOTS, colors: [{ hex: 'white', keep: 0 }] } };
    expect(problems('yarns', y)).toEqual(['yarns "tweed": "flecks" "colors" item 0 "hex" must be a color like #F4EDE0']);
    expect(problems('yarns', { ...y, flecks: undefined, heather: { base: '#FFFFFF', share: 2 } })[0]).toContain('"heather" "share"');
  });
});
