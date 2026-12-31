// Which color a recipe card shows (src/recipe-target.js): from the camera, a link, a journal entry, or the page of a color.
import { describe, expect, test } from 'bun:test';
import { setEntryDepth } from '../src/binmix.js';
import { hexOf } from '../src/owncolor.js';
import { recipe } from '../src/recipe.js';
import { openRecipe, openSettings, recipeTarget, withRecipe } from '../src/recipe-target.js';
import { parseRoute } from '../src/route.js';
import { mixLine } from '../src/ui/result.jsx';

const ent = (id, hex, x = {}) => ({ id, name: id, hex, conf: { level: 'high' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 1, share: 100 }] }, ...x });
const sea = { id: 'k-sea', name: 'Sea Glass', lab: [62.4, -26, -4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const journal = [ent('rust', '#B5532E'), ent('sea', '#4FA39A', { links: { p1: { id: 'k-sea', hex: '#4FA39A' } } })];
const camera = { hex: '#FF6F61', conf: { level: 'approximate' }, source: 'camera', ref: 'photo' };
const at = (hash, color = null) => recipeTarget({ route: parseRoute(hash), color, journal, colors: [sea] });

describe('the color of a recipe card', () => {
  test('the sample on the camera, on each other screen', () => {
    expect(at('#/', camera)).toEqual({ recipeColor: camera, entryId: null });
    expect(at('#/journal?j=rust', camera)).toEqual({ recipeColor: camera, entryId: null });
    expect(at('#/')).toEqual({ recipeColor: null, entryId: null });
  });
  test('the card of the sample keeps the sample with its photo', () => {
    expect(at('#/recipe/FF6F61', camera)).toEqual({ recipeColor: camera, entryId: null });
  });
  test('a link: only the color, also when the camera has another sample', () => {
    const link = { recipeColor: { hex: '#5D7A2B', conf: null, source: 'link' }, entryId: null };
    expect(at('#/recipe/5D7A2B')).toEqual(link);
    expect(at('#/recipe/5D7A2B', camera)).toEqual(link);
  });
  test('an address that is not a color keeps the sample', () => {
    expect(at('#/recipe/nope', camera).recipeColor).toEqual(camera);
    expect(at('#/recipe/nope').recipeColor).toBeNull();
  });
  test('a journal entry: its color and its light check', () => {
    expect(at('#/recipe/B5532E?j=rust')).toEqual({ recipeColor: { hex: '#B5532E', conf: { level: 'high' }, source: 'journal' }, entryId: 'rust' });
  });
  test('an entry that is gone opens as a link', () => {
    expect(at('#/recipe/B5532E?j=gone')).toEqual({ recipeColor: { hex: '#B5532E', conf: null, source: 'link' }, entryId: 'gone' });
  });
  test('an entry of their color dyes as their color, and it keeps the color of the sample', () => {
    const hex = hexOf(sea);
    expect(at('#/recipe/4FA39A?j=sea').recipeColor).toEqual({ hex, conf: { level: 'high' }, source: 'journal', pickHex: '#4FA39A', own: sea });
    // Right after the save the sample is on the camera too: its photo stays.
    expect(at('#/recipe/4FA39A?j=sea', { ...camera, hex: '#4FA39A' }).recipeColor).toMatchObject({ hex, ref: 'photo', own: sea });
  });
  test('from the page of their color: their color, but not when the card is from the journal', () => {
    const own = { hex: hexOf(sea), conf: null, source: 'color', own: sea };
    expect(at(`#/recipe/${hexOf(sea).slice(1)}?c=k-sea&y=y-1`)).toEqual({ recipeColor: own, entryId: null });
    expect(at('#/recipe/B5532E?j=rust&c=k-sea').recipeColor.own).toBeUndefined();
    expect(at('#/recipe/B5532E?c=k-none').recipeColor).toEqual({ hex: '#B5532E', conf: null, source: 'link' });
  });
});

// The amounts in the journal are the amounts on the card that opens from there.
describe('the settings and the amounts of a saved color', () => {
  const defaults = { yarnG: 50, dosPct: 2, stockPct: 1, rounding: 'notebook' };
  const rust = ent('rust', '#B5532E', { settings: { yarnG: 200, dosPct: 1.5, stockPct: 2, rounding: 'precise', yarnId: 'y-1', skeins: 2, jars: { cyan: 'Jacquard 624' } } });
  const mine = { ...journal[1], settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook', yarnId: 'y-1' } };
  const kept = [{ id: 'k-sea~y-1', colorId: 'k-sea', baseKey: 'y-1', base: 'B', dos: 3, k: { cyan: 1.5 }, rev: 1 }];
  const on = (x = {}) => ({ colors: [sea], recipes: [], settings: defaults, ...x });
  const line = (e, x) => mixLine(openRecipe(e, on(x)).channels);

  test('the settings of the save, else their defaults', () => {
    expect(openSettings(rust, on())).toEqual({ yarnG: 200, dosPct: 1.5, stockPct: 2, rounding: 'precise', yarnId: 'y-1', skeins: 2, jars: { cyan: 'Jacquard 624' } });
    expect(openSettings(journal[0], on())).toBe(defaults);
    expect(openSettings(null, on())).toBe(defaults);
    expect(openSettings({ ...rust, settings: { yarnG: -1, jars: 'x' } }, on())).toEqual({ yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' });
  });
  test('their recipe for the color on that yarn gives the depth', () => {
    expect(openSettings(mine, on({ recipes: kept })).dosPct).toBe(3);
    expect(openSettings(mine, on()).dosPct).toBe(1);
    expect(openSettings(rust, on({ recipes: kept })).dosPct).toBe(1.5); // not their color
    const w = { ...defaults, yarnId: 'y-1' };
    expect(withRecipe(w, 'k-sea', kept)).toEqual({ ...w, dosPct: 3 });
    for (const same of [[w, null, kept], [w, 'k-other', kept], [defaults, 'k-sea', kept], [{ ...w, yarnId: 'y-2' }, 'k-sea', kept]]) expect(withRecipe(...same)).toBe(same[0]);
  });
  test('the amounts follow the settings, the target of their color, and the depth and factors of their recipe', () => {
    expect(openRecipe(rust, on())).toEqual(recipe('#B5532E', { yarnG: 200, dosPct: 1.5, stockPct: 2, rounding: 'precise' }));
    expect(openRecipe(journal[0], on())).toEqual(recipe('#B5532E', defaults));
    expect(openRecipe(mine, on())).toEqual(recipe(hexOf(sea), { ...defaults, yarnG: 100, dosPct: 1 }));
    expect(openRecipe(mine, on({ colors: [] }))).toEqual(recipe('#4FA39A', { ...defaults, yarnG: 100, dosPct: 1 }));
    expect(openRecipe(mine, on({ recipes: kept }))).toEqual(recipe(hexOf(sea), { ...defaults, yarnG: 100, dosPct: 3, k: { cyan: 1.5 } }));
  });
  test('the line of amounts: each dye of the recipe, also after a new depth in a bin mix', () => {
    const coral = ent('coral', '#FF6F61', { mix: 'M 14.0 g · Y 16.0 g', settings: { ...defaults, yarnG: 100, dosPct: 1 } });
    expect(line(coral)).toBe('M 14.0\u00a0g · Y 16.0\u00a0g');
    expect(line(setEntryDepth(coral, 3))).toBe('M 43.0\u00a0g · Y 47.0\u00a0g');
    expect(line(ent('white', '#FFFFFF'))).toBe('no dye');
    expect(line(rust)).toMatch(/^M [\d.]+\u00a0g · Y [\d.]+\u00a0g · K [\d.]+\u00a0g$/);
  });
});
