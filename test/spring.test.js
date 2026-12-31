import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { SPRING_CRIT, springValue, settleTime, springPoints, springToken, parseLinear, linearAt } from '../src/spring.js';

const S = SPRING_CRIT;

describe('springValue', () => {
  test('critical spring 400/40: exact values (FEEL.md section 3)', () => {
    expect(springValue(0, S)).toBe(0);
    expect(springValue(-5, S)).toBe(0);
    expect(springValue(84, S)).toBeCloseTo(0.5, 2);
    expect(springValue(150, S)).toBeCloseTo(0.8009, 3);
    expect(springValue(194, S)).toBeCloseTo(0.9, 2);
    expect(springValue(330, S)).toBeCloseTo(0.9897, 3);
    expect(springValue(460, S)).toBeCloseTo(0.999, 3);
  });
  test('formula: 1 - e^(-wt)(1 + wt) with w = 20', () => {
    const t = 100;
    expect(springValue(t, S)).toBeCloseTo(1 - Math.exp(-2) * 3, 12);
  });
  test('critical spring never overshoots and rises monotonically', () => {
    let prev = 0;
    for (let t = 1; t <= 1000; t++) {
      const v = springValue(t, S);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThan(1);
      prev = v;
    }
  });
  test('under-damped 400/32 overshoots 1.516% and peaks near 262 ms', () => {
    const u = { stiffness: 400, damping: 32, mass: 1 };
    let max = 0;
    let at = 0;
    for (let t = 0; t <= 600; t++) {
      const v = springValue(t, u);
      if (v > max) [max, at] = [v, t];
    }
    expect(max - 1).toBeCloseTo(0.01516, 4);
    expect(Math.abs(at - 262)).toBeLessThanOrEqual(2);
  });
  test('under-damped 300/26 overshoots 2.82%', () => {
    let max = 0;
    for (let t = 0; t <= 600; t++) max = Math.max(max, springValue(t, { stiffness: 300, damping: 26, mass: 1 }));
    expect(max - 1).toBeCloseTo(0.0282, 3);
  });
  test('over-damped never overshoots and is slower than critical', () => {
    const o = { stiffness: 400, damping: 60, mass: 1 };
    for (let t = 0; t <= 1500; t += 10) expect(springValue(t, o)).toBeLessThan(1);
    expect(springValue(150, o)).toBeLessThan(springValue(150, S));
    expect(springValue(150, o)).toBeGreaterThan(0.5);
  });
  test('over-damped matches a numeric integration of the spring equation', () => {
    const o = { stiffness: 400, damping: 60, mass: 1 };
    let x = 0;
    let v = 0;
    const dt = 1e-5;
    for (let i = 1; i <= 15000; i++) {
      v += (-o.stiffness * (x - 1) - o.damping * v) * dt;
      x += v * dt;
      if (i % 5000 === 0) expect(springValue(i * dt * 1000, o)).toBeCloseTo(x, 3);
    }
  });
  test('mass scales time: mass 4 with stiffness 1600 equals mass 1 with stiffness 400', () => {
    const a = springValue(120, { stiffness: 1600, damping: 160, mass: 4 });
    expect(a).toBeCloseTo(springValue(120, S), 10);
  });
  test('defaults to 400/40/1', () => {
    expect(springValue(100)).toBe(springValue(100, S));
  });
});

describe('settleTime (C4, C5)', () => {
  test('inside 2% from about 292 ms', () => {
    const t = settleTime(S);
    expect(t).toBeGreaterThanOrEqual(290);
    expect(t).toBeLessThanOrEqual(294);
  });
  test('98% done by 300 ms and no class is longer than 460 ms (C4)', () => {
    expect(springValue(300, S)).toBeGreaterThanOrEqual(0.98);
    expect(S.duration).toBeLessThanOrEqual(460);
  });
  test('a looser tolerance settles earlier', () => {
    expect(settleTime(S, 0.1)).toBeLessThan(settleTime(S, 0.02));
  });
  test('an under-damped spring counts its last excursion', () => {
    const u = { stiffness: 400, damping: 32, mass: 1 };
    expect(settleTime(u, 0.01)).toBeGreaterThan(settleTime(u, 0.02));
  });
});

describe('springPoints and springToken', () => {
  const stops = parseLinear(springToken());
  test('starts at 0, ends at exactly 1, fractions increase', () => {
    expect(stops[0]).toEqual([0, 0]);
    expect(stops[stops.length - 1]).toEqual([1, 1]);
    for (let i = 1; i < stops.length; i++) expect(stops[i][0]).toBeGreaterThan(stops[i - 1][0]);
  });
  test('values never decrease (no overshoot for the critical spring)', () => {
    for (let i = 1; i < stops.length; i++) expect(stops[i][1]).toBeGreaterThanOrEqual(stops[i - 1][1]);
  });
  test('C2: the piecewise curve is within 0.5% of the exact spring at every point, also in the last segment', () => {
    let worst = 0;
    for (let i = 0; i <= 4600; i++) {
      const x = i / 4600;
      worst = Math.max(worst, Math.abs(linearAt(stops, x) - springValue(x * S.duration, S)));
    }
    expect(worst).toBeLessThanOrEqual(0.005);
    // The last segment on its own.
    const [x0] = stops[stops.length - 2];
    for (let i = 0; i <= 50; i++) {
      const x = x0 + ((1 - x0) * i) / 50;
      expect(Math.abs(linearAt(stops, x) - springValue(x * S.duration, S))).toBeLessThanOrEqual(0.005);
    }
  });
  test('a tighter error bound gives more points', () => {
    expect(springPoints(S, 0.001).length).toBeGreaterThan(springPoints(S, 0.01).length);
  });
  test('the token is deterministic and a linear() function', () => {
    expect(springToken()).toBe(springToken(S));
    expect(springToken()).toMatch(/^linear\(0, (\d\.\d+ [\d.]+%, )+1\)$/);
  });
  test('a different duration gives a different token', () => {
    expect(springToken({ ...S, duration: 300 })).not.toBe(springToken());
  });
});

describe('parseLinear and linearAt', () => {
  test('parses stops and spreads a missing percent evenly', () => {
    expect(parseLinear('linear(0, 0.5, 1)')).toEqual([[0, 0], [0.5, 0.5], [1, 1]]);
    expect(parseLinear('linear(0, 0.2 30%, 1)')).toEqual([[0, 0], [0.3, 0.2], [1, 1]]);
    expect(parseLinear('ease')).toBeNull();
  });
  test('interpolates between stops and clamps outside', () => {
    const st = [[0, 0], [0.5, 1], [1, 1]];
    expect(linearAt(st, -1)).toBe(0);
    expect(linearAt(st, 0.25)).toBe(0.5);
    expect(linearAt(st, 0.5)).toBe(1);
    expect(linearAt(st, 2)).toBe(1);
  });
});

describe('tokens.css (C2, C3)', () => {
  const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');
  test('--spring-crit equals the generator output (fails when tokens.css drifts)', () => {
    const m = /@supports \(animation-timing-function: linear\(0, 1\)\) \{[^}]*?--spring-crit: (linear\([^;]*\));/s.exec(css);
    expect(m).not.toBeNull();
    expect(m[1]).toBe(springToken());
  });
  test('without linear() the default is a bezier curve', () => {
    expect(css).toMatch(/--spring-crit: var\(--ease-drawer\);/);
    expect(css).toMatch(/--spring: var\(--ease-out\);/);
  });
  test('--dur-crit is the spring duration', () => {
    expect(css).toMatch(new RegExp(`--dur-crit: ${S.duration}ms;`));
  });
  test('the existing --spring samples keep their values (not a real-time spring: peak 1.031 at 34.8%)', () => {
    const m = /--spring: (linear\([^;]*\));/.exec(css);
    const st = parseLinear(m[1]);
    const peak = st.reduce((a, b) => (b[1] > a[1] ? b : a));
    expect(peak).toEqual([0.348, 1.031]);
  });
});
