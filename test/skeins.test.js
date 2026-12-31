// The skeins in the dye pot (src/skeins.js).
import { describe, expect, test } from 'bun:test';
import { skeinsOf } from '../src/skeins.js';

describe('yarn from their shelf', () => {
  const picked = { id: 'y1', name: 'Merino' };
  test('uses the number of skeins that the user picked and asks nothing', () => {
    expect(skeinsOf({ yarnG: 300, skeins: 3 }, picked)).toEqual({ n: 3, ask: false });
    expect(skeinsOf({ yarnG: 100, skeins: 1 }, picked)).toEqual({ n: 1, ask: false });
  });
  test('one skein when no number is saved, also for a heavy one', () => {
    expect(skeinsOf({ yarnG: 400 }, picked)).toEqual({ n: 1, ask: false });
    expect(skeinsOf({ yarnG: 400, skeins: 0 }, picked)).toEqual({ n: 1, ask: false });
  });
});

describe('yarn that is not on their shelf', () => {
  test('one skein asks nothing', () => {
    for (const yarnG of [1, 50, 100, 149.99]) expect(skeinsOf({ yarnG }, null)).toEqual({ n: 1, ask: false });
  });
  test('an old count stays out of the way when the yarn is less than two skeins', () => {
    expect(skeinsOf({ yarnG: 100, skeins: 4 }, null)).toEqual({ n: 1, ask: false });
  });
  test('from 150 g the first guess is one skein for each 100 g', () => {
    expect([150, 200, 249, 250, 400].map((yarnG) => skeinsOf({ yarnG }, undefined))).toEqual([2, 2, 2, 3, 4].map((n) => ({ n, ask: true })));
  });
  test('their own number stays, also when it is one', () => {
    expect(skeinsOf({ yarnG: 400, skeins: 8 }, null)).toEqual({ n: 8, ask: true });
    expect(skeinsOf({ yarnG: 400, skeins: 1 }, null)).toEqual({ n: 1, ask: true });
  });
  test('a saved 0 counts as no number', () => {
    expect(skeinsOf({ yarnG: 400, skeins: 0 }, null)).toEqual({ n: 4, ask: true });
  });
  test('an empty or wrong yarn weight asks nothing', () => {
    for (const yarnG of [undefined, null, NaN, 0]) expect(skeinsOf({ yarnG, skeins: 3 }, null)).toEqual({ n: 1, ask: false });
  });
});
