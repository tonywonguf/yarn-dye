import { expect, test, describe } from 'bun:test';
import { linkFor, matchColor, lightOf, ownLine, autoLink, diffWords, degree, hueWord, nearLine, NEAR } from '../src/match.js';
import { deltaE2000, deltaE2000Parts } from '../src/color.js';
import { prng } from '../src/sketch.js';

const col = (id, lab, tol = 3, createdAt = '2026-12-20') => ({ id, name: id, lab, tol, conf: 'high', note: '', createdAt });
// A lab at CIEDE2000 distance d from a, along the lightness axis.
function atDistance(a, d) {
  let lo = 0;
  let hi = 30;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (deltaE2000(a, [a[0] + m, a[1], a[2]]) < d) lo = m;
    else hi = m;
  }
  return [a[0] + hi, a[1], a[2]];
}
const A = [50, 20, 10];

describe('tiers', () => {
  test('each limit on both sides', () => {
    const c = col('a', A, 3);
    const out = (d) => matchColor(atDistance(A, d), [c]);
    expect(out(2.999).tier).toBe('own');
    expect(out(3.0001).tier).toBe('near');
    expect(out(5.999).tier).toBe('near');
    expect(out(6.0001).tier).toBe('none');
    expect(matchColor(A, [c]).same).toBe(true);
    expect(out(0.999).same).toBe(true);
    expect(out(1.0001).same).toBe(false);
    expect(out(1.0001).tier).toBe('own');
    expect(matchColor(A, [])).toEqual({ tier: 'none', color: null, d: null, same: false });
    expect(out(7).color).toBe(null);
    expect(out(4).d).toBeCloseTo(4, 3);
    expect(NEAR).toBe(6);
  });
  test('tolerance per color', () => {
    const lab = atDistance(A, 4);
    expect(matchColor(lab, [col('a', A, 5)]).tier).toBe('own');
    expect(matchColor(lab, [col('a', A, 2)]).tier).toBe('near');
  });
  test('removed colors never match', () => {
    expect(matchColor(A, [{ ...col('a', A), gone: true }]).tier).toBe('none');
  });
  test('total order: tier, d, tolerance, newer, id', () => {
    const lab = atDistance(A, 2.5);
    // tier beats d: b is nearer (2.4) but only near (tol 1.5); a is own at 2.5 with tol 3
    const b = col('b', [2 * lab[0] - atDistance(lab, 2.4)[0], lab[1], lab[2]], 1.5);
    expect(matchColor(lab, [b, col('a', A, 3)]).color.id).toBe('a');
    expect(matchColor(lab, [col('a', A, 3), b]).color.id).toBe('a');
    const far = col('far', A, 5);
    const nearer = col('nearer', atDistance(lab, 1), 5);
    expect(matchColor(lab, [far, nearer]).color.id).toBe('nearer');
    expect(matchColor(lab, [nearer, far]).color.id).toBe('nearer');
    expect(matchColor(lab, [col('x', A, 5), col('y', A, 4)]).color.id).toBe('y');
    expect(matchColor(lab, [col('y', A, 4), col('x', A, 5)]).color.id).toBe('y');
    expect(matchColor(lab, [col('x', A, 4, '2026-12-01'), col('y', A, 4, '2026-12-02')]).color.id).toBe('y');
    expect(matchColor(lab, [col('y', A, 4, '2026-12-02'), col('x', A, 4, '2026-12-01')]).color.id).toBe('y');
    expect(matchColor(lab, [col('y', A, 4), col('x', A, 4)]).color.id).toBe('x');
    expect(matchColor(lab, [col('x', A, 4), col('y', A, 4)]).color.id).toBe('x');
    expect(matchColor(lab, [{ ...col('x', A, 4), createdAt: undefined }, col('y', A, 4)]).color.id).toBe('y');
  });
  test('the order does not depend on the list order (two phones agree)', () => {
    const rnd = prng(11);
    const cs = Array.from({ length: 40 }, (_, i) => col('c' + i, [50 + rnd() * 4, 20 + rnd() * 4, 10 + rnd() * 4], [2, 3, 5][i % 3], '2026-12-' + String(1 + (i % 5)).padStart(2, '0')));
    for (let t = 0; t < 50; t++) {
      const lab = [50 + rnd() * 4, 20 + rnd() * 4, 10 + rnd() * 4];
      const a = matchColor(lab, cs).color;
      const b = matchColor(lab, [...cs].reverse()).color;
      expect(a && a.id).toBe(b && b.id);
    }
  });
  test('kL 2 counts lightness half', () => {
    const lab = atDistance(A, 4);
    expect(matchColor(lab, [col('a', A, 3)], { kL: 2 }).tier).toBe('own');
    expect(matchColor(lab, [col('a', A, 3)], { kL: 1 }).tier).toBe('near');
  });
  test('speed: 1,000 saved colors in less than 8 ms', () => {
    const rnd = prng(5);
    const cs = Array.from({ length: 1000 }, (_, i) => col('c' + i, [rnd() * 100, rnd() * 160 - 80, rnd() * 160 - 80]));
    matchColor([50, 0, 0], cs);
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) matchColor([rnd() * 100, 0, 0], cs);
    expect((performance.now() - t0) / 10).toBeLessThan(8);
  });
});

describe('light words', () => {
  test('table', () => {
    expect(lightOf('high')).toBe('sure');
    expect(lightOf('typed')).toBe('sure');
    expect(lightOf(undefined)).toBe('sure');
    expect(lightOf('medium')).toBe('likely');
    expect(lightOf('low')).toBe('maybe');
    expect(lightOf('approximate')).toBe('maybe');
    expect(ownLine('Sea Glass', 'high')).toBe('Sea Glass');
    expect(ownLine('Sea Glass', 'medium')).toBe('looks like your Sea Glass');
    expect(ownLine('Sea Glass', 'low')).toBe('maybe your Sea Glass');
    expect(autoLink('high')).toBe(true);
    expect(autoLink('typed')).toBe(true);
    expect(autoLink('medium')).toBe(false);
    expect(autoLink('approximate')).toBe(false);
  });
});

describe('difference words', () => {
  test('deltaE2000Parts agrees with deltaE2000 (RT included) on 5,000 pairs', () => {
    const rnd = prng(9);
    let worst = 0;
    let rt = 0;
    for (let i = 0; i < 5000; i++) {
      const a = [rnd() * 100, rnd() * 200 - 100, rnd() * 200 - 100];
      const b = [rnd() * 100, rnd() * 200 - 100, rnd() * 200 - 100];
      const p = deltaE2000Parts(a, b);
      worst = Math.max(worst, Math.abs(p.dE * p.dE - (p.L * p.L + p.C * p.C + p.H * p.H + p.RT * p.C * p.H)));
      if (Math.abs(p.RT) > 0.1) rt++;
    }
    expect(worst).toBeLessThan(1e-9);
    expect(rt).toBeGreaterThan(50);
    // Sharma, Wu, Dalal test pairs
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
    expect(deltaE2000Parts([50, 0, 0], [60, 0, 0], 2).L).toBeCloseTo(deltaE2000Parts([50, 0, 0], [60, 0, 0]).L / 2, 9);
  });
  test('signs on known pairs', () => {
    expect(deltaE2000Parts([50, 20, 10], [55, 20, 10]).L).toBeGreaterThan(0);
    expect(deltaE2000Parts([50, 20, 10], [45, 20, 10]).L).toBeLessThan(0);
    expect(deltaE2000Parts([50, 20, 10], [50, 40, 20]).C).toBeGreaterThan(0);
    expect(deltaE2000Parts([50, 40, 20], [50, 20, 10]).C).toBeLessThan(0);
  });
  test('words for each direction', () => {
    expect(diffWords([50, 20, 10], [53, 20, 10])).toEqual(['a little lighter']);
    expect(diffWords([50, 20, 10], [47, 20, 10])).toEqual(['a little deeper']);
    expect(diffWords([50, 20, 10], [50, 40, 20])[0]).toMatch(/brighter$/);
    expect(diffWords([50, 40, 20], [50, 20, 10])[0]).toMatch(/duller$/);
    expect(diffWords([50, 40, 0], [50, 38, 12]).join(' ')).toMatch(/yellower$/);
    expect(diffWords([50, 40, 0], [50, 38, -12]).join(' ')).toMatch(/bluer$/);
    expect(diffWords([50, 0, 40], [50, 12, 38]).join(' ')).toMatch(/redder$/);
    expect(diffWords([50, 0, 40], [50, -12, 38]).join(' ')).toMatch(/greener$/);
    expect(diffWords([50, 20, 10], [50.5, 20, 10])).toEqual([]);
    expect(diffWords([50, 20, 10], [50, 20, 10])).toEqual([]);
  });
  test('at most two words, largest first; a small term is left out', () => {
    const w = diffWords([50, 20, 10], [60, 30, 30]);
    expect(w.length).toBe(2);
    const p = deltaE2000Parts([50, 20, 10], [60, 30, 30]);
    const big = [['L', p.L], ['C', p.C], ['H', p.H]].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0][0];
    expect(w[0]).toMatch(big === 'L' ? /lighter|deeper/ : big === 'C' ? /brighter|duller/ : /redder|greener|yellower|bluer/);
    expect(diffWords([50, 0, 30], [62, 0, 31.5]).length).toBe(1);
    expect(diffWords([20, 30, 30], [80, 5, -60]).length).toBe(2);
  });
  test('degree limits', () => {
    expect(degree(1)).toBe('a touch ');
    expect(degree(1.99)).toBe('a touch ');
    expect(degree(2)).toBe('a little ');
    expect(degree(3.99)).toBe('a little ');
    expect(degree(4)).toBe('');
    expect(degree(8)).toBe('');
    expect(degree(8.01)).toBe('much ');
  });
  test('near-neutral target: the raw change of a and b decides the hue word', () => {
    expect(hueWord([50, 1, 1], [50, 6, 1])).toBe('redder');
    expect(hueWord([50, 1, 1], [50, -4, 1])).toBe('greener');
    expect(hueWord([50, 1, 1], [50, 1, 6])).toBe('yellower');
    expect(hueWord([50, 1, 1], [50, 1, -4])).toBe('bluer');
    expect(hueWord([50, 30, 0], [50, 40, 0])).toBe('');
    expect(hueWord([50, 30, 0], [50, 40, 5])).toBe('yellower');
    expect(hueWord([50, 4.9, 0], [50, 10, 0])).toBe('redder');
    expect(hueWord([50, 5, 0], [50, 10, 0])).toBe('');
  });
  test('near line', () => {
    const c = col('Sea Glass', [50, 20, 10]);
    expect(nearLine({ color: c }, [54, 20, 10])).toBe('near your Sea Glass · a little lighter');
    expect(nearLine({ color: c }, [50, 20, 10])).toBe('near your Sea Glass');
  });
});

// kL bench (bun scripts/named-bench.mjs): kL 1 misses 33.9%, false 5.6%; kL 2 misses 31.9%, false 19.1%. kL stays 1.
import { neighbor } from '../bench/named-match.js';
import { deltaE2000 as dE00 } from '../src/color.js';
test('kL bench: a neighbor sits at the asked distance in each direction', () => {
  const lab = [55, 20, -10];
  for (const dir of [[1, 0, 0], [0, -1, 0], [0, 0, 1]]) for (const t of [4, 6]) expect(Math.abs(dE00(lab, neighbor(lab, dir, t)) - t)).toBeLessThan(0.01);
});
test('kL bench decision: the default lightness weight is 1', () => {
  const saved = [{ id: 'k', name: 'x', lab: [50, 0, 0], tol: 3, createdAt: '' }];
  // 4 L units away: kL 1 says not own, kL 2 would say own.
  expect(matchColor([54, 0, 0], saved).tier).toBe('near');
  expect(matchColor([54, 0, 0], saved, { kL: 2 }).tier).toBe('own');
});

// Mutation gaps: hue words off the axes, the 40 percent rule, the largest word first.
import { hueWord as hw, diffWords as dw } from '../src/match.js';
test('hue words for chromatic targets turn with the hue, not with the chroma', () => {
  expect(hw([50, 40, 10], [50, 38, 20])).toBe('yellower');
  expect(hw([50, 40, 10], [50, 44, 0])).toBe('bluer');
  expect(hw([50, -30, -10], [50, -20, -14])).toBe('bluer');
  expect(hw([50, 10, 40], [50, 20, 38])).toBe('redder');
  expect(hw([50, 30, 30], [50, 40, 20])).toBe('redder');
  expect(hw([50, -20, 40], [50, -30, 30])).toBe('greener');
  expect(hw([50, 30, 30], [50, 40, 40])).toBe('');
});
test('hue words for a near-neutral target use the raw change', () => {
  expect(hw([50, 1, 1], [50, 1, 4])).toBe('yellower');
  expect(hw([50, 1, 1], [50, -3, 1])).toBe('greener');
  expect(hw([50, 1, 1], [50, 1, -3])).toBe('bluer');
  expect(hw([50, 1, 1], [50, 4, 1])).toBe('redder');
});
test('a small term under 40 percent of the largest is not said; the largest term comes first', () => {
  expect(dw([50, 20, 0], [60, 22, 0])).toEqual(['much lighter']);
  expect(dw([50, 20, 0], [53, 32, 0])).toEqual(['brighter', 'a little lighter']);
  expect(dw([50, -30, -10], [50, -20, -14])).toEqual(['bluer', 'a little duller']);
});

describe('linkFor: the color that a save links to', () => {
  const near = [80.96, -20.71, 5.32]; // the lab of #9FD4C1
  const sea = { ...col('sea', near, 3), name: 'Sea Glass' };
  const other = { ...col('other', [20, 40, 30], 3), name: 'Barn' };
  const pick = (x = {}) => ({ hex: '#9FD4C1', ...x });
  const id = (p, list = [other, sea]) => (linkFor(p, list) || {}).id;
  test('a sure match links: a typed hex, a link, high light', () => {
    expect(id(pick())).toBe('sea');
    expect(id(pick({ conf: null }))).toBe('sea');
    expect(id(pick({ conf: { level: 'high' } }))).toBe('sea');
  });
  test('poor light links only after their yes', () => {
    expect(id(pick({ conf: { level: 'low' } }))).toBeUndefined();
    expect(id(pick({ conf: { level: 'medium' } }))).toBeUndefined();
    expect(id(pick({ conf: { level: 'low' }, linkId: 'sea' }))).toBe('sea');
  });
  test('the color that the user named wins over the match and over the light', () => {
    expect(id(pick({ conf: { level: 'low' }, namedId: 'other' }))).toBe('other');
    expect(id(pick({ namedId: 'other', linkId: 'sea' }))).toBe('other');
  });
  test('no link to a removed color, to a near color, or with no pick', () => {
    expect(id(pick({ conf: { level: 'low' }, namedId: 'sea' }), [{ ...sea, gone: true }])).toBeUndefined();
    expect(id(pick(), [{ ...sea, lab: [80.96, -16.2, 5.32] }])).toBeUndefined();
    expect(linkFor(null, [sea])).toBeNull();
    expect(linkFor(pick(), [])).toBeNull();
  });
});
