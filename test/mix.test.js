import { describe, expect, test } from 'bun:test';
import * as m from '../src/mix.js';
import { recipe } from '../src/recipe.js';
import { deltaE2000, parseHex, rgbToLab, toLinear } from '../src/color.js';
import { CATALOG, DEFAULT_SHELF_IDS, byId } from '../src/catalog.js';

const shelf = DEFAULT_SHELF_IDS.map(byId);
const coralLab = rgbToLab(parseHex('#FF6F61'));

describe('chooseMix: the mix in use', () => {
  const rec = recipe('#FF6F61');
  const ids = (x) => x.jars.map((j) => j.id);
  const pickOf = (x) => Object.fromEntries(x.jars.map((j) => [j.role, j.id]));
  const free = m.chooseMix(rec, coralLab, shelf);
  // A shelf with many jars, and two picks from outside its closest mixes.
  const FAR = { magenta: 'Jacquard 643', yellow: 'Dharma 445' };
  const FAR2 = { magenta: 'Jacquard 643', yellow: 'Jacquard 601' };
  const more = CATALOG.filter((d) => ['magenta', 'yellow'].includes(d.role) || shelf.includes(d));
  test('no pick: the best match, and the rows are the best one and the alternatives of the engine', () => {
    const cj = m.chooseJars(rec, coralLab, shelf);
    const { mixes, at, gone, ...rest } = free;
    expect(rest).toEqual(cj);
    expect([at, gone]).toEqual([0, []]);
    expect(mixes.map(ids)).toEqual([cj.lines.map((l) => l.jar.id), ...cj.alternatives.map(ids)]);
    expect(mixes[0].lab).toEqual(cj.predictedLab);
    expect(mixes[0].dE).toBe(cj.dE);
    expect(mixes.length).toBe(4);
  });
  test('each row that the user picks is the mix in use: same grams, its jars, its color', () => {
    free.mixes.forEach((row, i) => {
      const r = m.chooseMix(rec, coralLab, shelf, pickOf(row));
      expect(r.at).toBe(i);
      expect(r.lines.map((l) => l.jar.id)).toEqual(ids(row));
      expect(r.lines.map((l) => l.dyeG)).toEqual(free.lines.map((l) => l.dyeG));
      expect(r.dE).toBeCloseTo(row.dE, 10);
      expect(r.predictedLab).toEqual(row.lab);
      expect(r.mixes.map(ids)).toEqual(free.mixes.map(ids));
      expect(r.gone).toEqual([]);
    });
  });
  test('same: a row that gives the color of the best match', () => {
    expect(free.mixes.map((x) => x.same)).toEqual(free.mixes.map((x) => deltaE2000(x.lab, free.predictedLab) < 1));
    expect(free.mixes.map((x) => x.same)).toEqual([true, true, false, false]);
  });
  test('the pick does not depend on the list: a mix that is not among the closest ones gets its own row at the end', () => {
    const r = m.chooseMix(rec, coralLab, more, FAR);
    expect(r.mixes.length).toBe(m.CLOSEST + 1);
    expect(r.at).toBe(4);
    expect(ids(r.mixes[4])).toEqual(Object.values(FAR));
    expect(r.mixes[4]).toMatchObject({ dE: r.dE, lab: r.predictedLab, same: false });
    expect(r.lines.map((l) => l.jar.id)).toEqual(ids(r.mixes[4]));
  });
  test('their earlier picks stay in the list, also when another mix is in use', () => {
    const r = m.chooseMix(rec, coralLab, more, null, [FAR]);
    expect([r.at, r.mixes.length]).toEqual([0, 5]);
    expect(ids(r.mixes[4])).toEqual(Object.values(FAR));
    expect(r.lines).toEqual(m.chooseMix(rec, coralLab, more).lines);
    // The same pick again has one row, and a second one comes after it.
    expect(m.chooseMix(rec, coralLab, more, FAR, [FAR])).toMatchObject({ at: 4 });
    expect(m.chooseMix(rec, coralLab, more, FAR, [FAR]).mixes.length).toBe(5);
    const two = m.chooseMix(rec, coralLab, more, FAR, [FAR2, FAR]);
    expect([two.at, two.mixes.length]).toEqual([5, 6]);
    expect(ids(two.mixes[4])).toEqual(Object.values(FAR2));
    // An earlier pick that is among the closest ones, and a shelf with no jar.
    expect(m.chooseMix(rec, coralLab, more, null, [pickOf(r.mixes[1])]).mixes.length).toBe(4);
    expect(m.chooseMix(rec, coralLab, [], null, [FAR]).mixes).toEqual([]);
  });
  test('the depth, the yarn and the rounding keep the jars', () => {
    const pick = pickOf(free.mixes[2]);
    for (const s of [{ yarnG: 400 }, { dosPct: 3 }, { rounding: 'precise' }, { yarnG: 37, dosPct: 0.5, rounding: 'precise' }]) {
      const lines = m.chooseMix(recipe('#FF6F61', s), coralLab, shelf, pick).lines;
      for (const l of lines) if (pick[l.role]) expect(l.jar.id).toBe(pick[l.role]);
    }
  });
  test('a role that the pick does not have gets the best jar for it', () => {
    const r = m.chooseMix(rec, coralLab, shelf, { magenta: 'Jacquard 643' });
    expect(r.lines.find((l) => l.role === 'magenta').jar.id).toBe('Jacquard 643');
    expect(r.lines.length).toBe(rec.channels.length);
    expect(r.dE).toBe(Math.min(...free.mixes.filter((x) => ids(x).includes('Jacquard 643')).map((x) => x.dE)));
  });
  test('a jar that left the shelf: the best match of today, and the role by name', () => {
    const pick = pickOf(free.mixes[2]);
    const less = shelf.filter((d) => d.id !== pick.magenta);
    const r = m.chooseMix(rec, coralLab, less, pick);
    expect(r.gone).toEqual(['magenta']);
    expect(r.at).toBe(0);
    expect(r.lines).toEqual(m.chooseMix(rec, coralLab, less).lines);
    // The jar comes back, and so does the pick.
    expect(m.chooseMix(rec, coralLab, shelf, pick).at).toBe(2);
  });
  test('a jar that has another role now is not the jar that the user picked', () => {
    const pick = pickOf(free.mixes[2]);
    const other = shelf.map((d) => (d.id === pick.magenta ? { ...d, role: 'cyan' } : d));
    expect(m.chooseMix(rec, coralLab, other, pick).gone).toEqual(['magenta']);
  });
  test('a jar of the pick that this recipe does not use does not count', () => {
    const pick = { ...pickOf(free.mixes[1]), cyan: 'Dharma 999' };
    expect(rec.channels.some((c) => c.role === 'cyan')).toBe(false);
    expect(m.chooseMix(rec, coralLab, shelf, pick)).toMatchObject({ at: 1, gone: [] });
  });
  test('an empty shelf and a role with no jar', () => {
    expect(m.chooseMix(rec, coralLab, [])).toMatchObject({ lines: [], mixes: [], at: 0, gone: [] });
    expect(m.chooseMix(rec, coralLab, [], { magenta: 'Jacquard 643' })).toMatchObject({ lines: [], mixes: [], at: 0 });
  });
});

describe('Kubelka-Munk prediction', () => {
  test('no dye gives the undyed yarn', () => {
    expect(m.predictLinear([])).toEqual([0.9, 0.9, 0.9].map((v) => expect.closeTo(v, 10)));
  });
  test('a dye at its reference depth reproduces its swatch', () => {
    const hex = '#ED288D';
    const lin = m.predictLinear([{ hex, dosPct: m.REF_DOS }]);
    toLinear(parseHex(hex)).forEach((v, i) => expect(lin[i]).toBeCloseTo(v, 6));
  });
  test('more dye is darker; half the reference is between', () => {
    const lo = m.predictLab([{ hex: '#009EDB', dosPct: m.REF_DOS / 2 }]);
    const hi = m.predictLab([{ hex: '#009EDB', dosPct: m.REF_DOS }]);
    const more = m.predictLab([{ hex: '#009EDB', dosPct: m.REF_DOS * 2 }]);
    expect(lo[0]).toBeGreaterThan(hi[0]);
    expect(hi[0]).toBeGreaterThan(more[0]);
    expect(lo[0]).toBeLessThan(rgbToLab([0.9, 0.9, 0.9].map((v) => Math.pow(v, 1 / 2.2)))[0] + 5);
  });
  test('two dyes mix subtractively: cyan + yellow is greenish', () => {
    const lab = m.predictLab([{ hex: '#009EDB', dosPct: 3 }, { hex: '#FFFF00', dosPct: 3 }]);
    expect(lab[1]).toBeLessThan(-10);
  });
  test('unit K/S is cached by hex', () => {
    expect(m.unitKs('#123456')).toBe(m.unitKs('#123456'));
  });
});

describe('roles from color', () => {
  test("the jars of the shelf get the roles that the dyer uses", () => {
    const want = { 'Jacquard 643': 'magenta', 'Jacquard 640': 'yellow', 'Jacquard 624': 'cyan', 'Jacquard 620': 'magenta', 'Jacquard 601': 'yellow', 'Dharma 476': 'black', 'Dharma 424': 'cyan', 'Dharma 406': 'magenta', 'Dharma 445': 'yellow' };
    for (const [id, role] of Object.entries(want)) expect([id, byId(id).role]).toEqual([id, role]);
  });
  test('dark dull is black, hues go to the nearest anchor', () => {
    expect(m.roleOf('#222222')).toBe('black');
    expect(m.roleOf('#4A4A4A')).toBe('black');
    expect(m.roleOf('#2B1D0E')).toBe('black');
    expect(m.roleOf('#FF0000')).toBe('magenta');
    expect(m.roleOf('#FF8000')).toBe('yellow');
    expect(m.roleOf('#0000FF')).toBe('cyan');
    expect(m.roleOf('#8000FF')).toBe('magenta');
    expect(m.roleOf('#00FFFF')).toBe('cyan');
    expect(m.roleOf('#F0F0F0')).toBe('black');
    expect(m.roleOf('#C8C4BE')).toBe('black');
  });
  test('every catalog dye has a role', () => {
    for (const d of CATALOG) expect(['cyan', 'magenta', 'yellow', 'black']).toContain(d.role);
  });
});

describe('jar choice', () => {
  const rec = recipe('#FF6F61');
  const res = m.chooseJars(rec, coralLab, shelf);
  test('names a real jar for each channel', () => {
    expect(res.lines.map((l) => l.role)).toEqual(['magenta', 'yellow']);
    for (const l of res.lines) expect(shelf).toContain(l.jar);
    expect(res.missing).toEqual([]);
  });
  test('the chosen combination has the lowest predicted difference', () => {
    const all = [];
    for (const mj of shelf.filter((d) => d.role === 'magenta'))
      for (const yj of shelf.filter((d) => d.role === 'yellow'))
        all.push(deltaE2000(coralLab, m.predictLab([{ hex: mj.hex, dosPct: 0.14 }, { hex: yj.hex, dosPct: 0.16 }])));
    expect(res.dE).toBeCloseTo(Math.min(...all), 8);
    expect(res.alternatives.length).toBe(3);
    for (const a of res.alternatives) expect(a.dE).toBeGreaterThanOrEqual(res.dE);
    expect(res.alternatives[0].dE).toBeLessThanOrEqual(res.alternatives[1].dE);
  });
  test('picks the better of two magentas', () => {
    const two = [byId('Jacquard 643'), byId('Jacquard 620'), byId('Jacquard 601')];
    const r = m.chooseJars(rec, coralLab, two);
    const dark = deltaE2000(coralLab, m.predictLab([{ hex: byId('Jacquard 643').hex, dosPct: 0.14 }, { hex: byId('Jacquard 601').hex, dosPct: 0.16 }]));
    const hot = deltaE2000(coralLab, m.predictLab([{ hex: byId('Jacquard 620').hex, dosPct: 0.14 }, { hex: byId('Jacquard 601').hex, dosPct: 0.16 }]));
    expect(r.lines[0].jar.id).toBe(hot < dark ? 'Jacquard 620' : 'Jacquard 643');
    expect(r.alternatives.length).toBe(1);
  });
  test('dose uses dye grams over yarn grams', () => {
    const a = m.chooseJars(recipe('#FF6F61', { yarnG: 100, rounding: 'precise' }), coralLab, shelf);
    const r = m.chooseJars(recipe('#FF6F61', { yarnG: 200, rounding: 'precise' }), coralLab, shelf);
    expect(r.dE).toBeCloseTo(a.dE, 8);
  });
  test('says which jar is missing', () => {
    const noCyan = shelf.filter((d) => d.role !== 'cyan');
    const r = m.chooseJars(recipe('#367588'), rgbToLab(parseHex('#367588')), noCyan);
    expect(r.missing).toEqual(['cyan']);
    expect(r.lines.map((l) => l.role)).not.toContain('cyan');
  });
  test('empty shelf still answers', () => {
    const r = m.chooseJars(rec, coralLab, []);
    expect(r.lines).toEqual([]);
    expect(r.missing).toEqual(['magenta', 'yellow']);
    expect(r.dE).toBeGreaterThan(10);
  });
});

describe('shelf reach', () => {
  test('their shelf reaches most of the grid and names a weak family', () => {
    const r = m.reach(shelf);
    expect(r.pct).toBeGreaterThan(50);
    expect(r.pct).toBeLessThanOrEqual(100);
    expect(r.families.length).toBe(8);
    expect(r.weakest.meanDE).toBe(Math.max(...r.families.map((f) => f.meanDE)));
  });
  test('a shelf with no cyan cannot reach teal and blue', () => {
    const r = m.reach(shelf.filter((d) => d.role !== 'cyan'));
    expect(r.pct).toBeLessThan(m.reach(shelf).pct);
    expect(['teal', 'blue', 'green']).toContain(r.weakest.name);
  });
  test('families by hue', () => {
    expect(m.family(0)).toBe('red');
    expect(m.family(30)).toBe('orange');
    expect(m.family(60)).toBe('yellow');
    expect(m.family(120)).toBe('green');
    expect(m.family(180)).toBe('teal');
    expect(m.family(230)).toBe('blue');
    expect(m.family(280)).toBe('violet');
    expect(m.family(320)).toBe('pink');
    expect(m.family(350)).toBe('red');
    expect(m.family(400)).toBe('red');
  });
  test('grid covers all hues at two saturations and three lightnesses', () => {
    expect(m.REACH_GRID.length).toBe(18 * 6);
  });
  test('best addition improves reach or returns null', () => {
    const noCyan = shelf.filter((d) => d.role !== 'cyan');
    const b = m.bestAddition(noCyan, CATALOG.slice(0, 60));
    expect(b).not.toBeNull();
    expect(b.reach.pct).toBeGreaterThan(m.reach(noCyan).pct);
    expect(noCyan.map((d) => d.id)).not.toContain(b.dye.id);
    expect(m.bestAddition(shelf, [])).toBeNull();
  });
});

describe('mutation gaps in mix', () => {
  test('prediction has three channels', () => {
    expect(m.predictLinear([{ hex: '#ED288D', dosPct: 1 }]).length).toBe(3);
  });
  test('pastels keep a color role, dark saturated dyes are not black', () => {
    expect(m.roleOf('#F4C2C2')).toBe('magenta');
    expect(m.roleOf('#1A237E')).toBe('cyan');
    expect(m.roleOf('#3B0A45')).toBe('magenta');
  });
  test('family boundaries', () => {
    expect(m.family(15)).toBe('orange');
    expect(m.family(45)).toBe('yellow');
    expect(m.family(14.9)).toBe('red');
  });
  test('reach grid colors have the hue, saturation and lightness they claim', () => {
    const { rgbToHsl } = require('../src/color.js');
    let n = 0;
    for (const g of m.REACH_GRID) {
      const [h, s, l] = rgbToHsl(g.rgb);
      expect(Math.min(Math.abs(h - g.h), 360 - Math.abs(h - g.h))).toBeLessThan(1e-6);
      expect([0.55, 0.95].some((x) => Math.abs(x - s) < 1e-9)).toBe(true);
      expect([0.3, 0.5, 0.7].some((x) => Math.abs(x - l) < 1e-9)).toBe(true);
      n++;
    }
    expect(n).toBe(108);
  });
  test('an empty shelf reaches nothing', () => {
    expect(m.reach([]).pct).toBe(0);
  });
  test('a jar that adds nothing is not suggested', () => {
    const twin = { ...byId('Jacquard 624'), id: 'twin' };
    expect(m.bestAddition(shelf, [twin])).toBeNull();
  });
});

// A power user's shelf: 50 jars per role. The full product (50^3 or 50^4) must not run.
import { chooseJars as cj, EXHAUSTIVE_MAX } from '../src/mix.js';
import { recipe as rcp } from '../src/recipe.js';
import { rgbToLab as toLab, parseHex as ph } from '../src/color.js';
function bigShelf(n) {
  let s = 7;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const hex = () => '#' + [0, 0, 0].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('');
  // Roles come from the color, as in the app (roleOf); 50 jars per role.
  const out = [];
  const per = { cyan: 0, magenta: 0, yellow: 0, black: 0 };
  while (out.length < n) {
    const h = hex();
    const role = m.roleOf(h);
    if (per[role] >= n / 4) continue;
    per[role]++;
    out.push({ id: 'j' + out.length, hex: h, role });
  }
  return out;
}
test('big shelf: jar choice stays fast and near the exhaustive best', () => {
  const shelf = bigShelf(200);
  for (const hex of ['#FF6F61', '#2E6DB4', '#556B2F', '#7A3E9D']) {
    const rec = rcp(ph(hex));
    const lab = toLab(ph(hex));
    const t = performance.now();
    const fast = cj(rec, lab, shelf, 3);
    const ms = performance.now() - t;
    expect(ms).toBeLessThan(150);
    expect(fast.lines.length).toBe(rec.channels.length);
    expect(fast.alternatives.length).toBeGreaterThan(0);
    if (rec.channels.length <= 3) {
      const full = cj(rec, lab, shelf, 3, Infinity);
      expect(fast.dE).toBeLessThan(full.dE + 1.5);
    }
  }
});
test('small shelf: the exact full search runs (same answer with or without the limit)', () => {
  const shelf = bigShelf(24); // 6 per role: 6^4 = 1296 combinations
  const rec = rcp(ph('#556B2F'));
  const lab = toLab(ph('#556B2F'));
  const a = cj(rec, lab, shelf, 3);
  const b = cj(rec, lab, shelf, 3, Infinity);
  expect(a.dE).toBe(b.dE);
  expect(a.alternatives.map((x) => x.dE)).toEqual(b.alternatives.map((x) => x.dE));
  expect(EXHAUSTIVE_MAX).toBeGreaterThanOrEqual(6 ** 4);
});
test('pruned search keeps the best of each role, not the first', () => {
  const shelf = bigShelf(200);
  const rec = rcp(ph('#FF6F61'));
  const lab = toLab(ph('#FF6F61'));
  const fast = cj(rec, lab, shelf, 3);
  const naive = cj(rec, lab, shelf.filter((d, i) => i < 8), 3);
  expect(fast.dE).toBeLessThanOrEqual(naive.dE);
});
test('pruning works when a role has only one or two jars', () => {
  // 100 jars per role, but one cyan and two magenta: cyan x yellow x black still needs pruning.
  const big = bigShelf(400);
  const few = { cyan: 1, magenta: 2 };
  const shelf = big.filter((d) => {
    if (!(d.role in few)) return true;
    return few[d.role]-- > 0;
  });
  for (const hex of ['#FF6F61', '#2E6DB4', '#556B2F', '#4F6D5A']) {
    const rec = rcp(ph(hex));
    const r = cj(rec, toLab(ph(hex)), shelf, 3);
    expect(r.lines.length).toBe(rec.channels.length);
    expect(Number.isFinite(r.dE)).toBe(true);
  }
});
