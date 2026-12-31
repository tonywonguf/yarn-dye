import { expect, test } from 'bun:test';
import { partPlans, usedIn } from '../src/partplans.js';
import { colorwayOf, migrateEntry } from '../src/colorway.js';
import { setLink, viewOf, renameColor, setAnchor, labOfHex, hexOf } from '../src/owncolor.js';
import { keepRecipe } from '../src/recipes.js';
import { recipe } from '../src/recipe.js';

const SEA = { id: 'k-sea', name: 'Sea Glass', lab: labOfHex('#9FD4C1'), tol: 3, createdAt: '1' };
const BRICK = { id: 'k-brick', name: 'Brick', lab: labOfHex('#B03A2E'), tol: 3, createdAt: '2' };
const GONE = { id: 'k-gone', name: 'Old', lab: labOfHex('#336699'), tol: 3, createdAt: '3', gone: true };
const colors = [SEA, BRICK, GONE];
const S = { yarnG: 200, stockPct: 1, rounding: 'notebook', dosPct: 1, yarnId: 'y-1' };
const multi = () => migrateEntry({ id: 'e1', hex: '#123456', name: 'Harbor', colorway: { style: 'kettle', parts: [{ id: 'a', hex: '#123456', dos: 1, share: 60 }, { id: 'b', hex: '#654321', dos: 2, share: 40 }] } });
// Part i takes the anchor of a saved color and links to it.
const linked = (e, i, color) => {
  const cw = colorwayOf(e);
  const parts = cw.parts.map((p, k) => (k === i ? { ...p, hex: hexOf(color) } : p));
  return setLink({ ...e, colorway: { ...cw, parts } }, cw.parts[i].id, color.id, hexOf(color));
};
const edit = (e, parts) => ({ ...e, colorway: { ...colorwayOf(e), parts } });

test('partPlans: a linked part dyes as the anchor with the recipe factors; others as they are', () => {
  const recipes = keepRecipe([], { colorId: 'k-sea', baseKey: 'y-1', base: 'Sock', dos: 1.5, k: { cyan: 1.2 } });
  const e = linked(multi(), 1, SEA);
  const plans = partPlans(e, colors, recipes, S);
  expect(plans.length).toBe(2);
  expect(plans[0].color).toBe(null);
  expect(plans[0].part.hex).toBe('#123456');
  expect(plans[0].yarnG).toBe(120);
  expect(plans[0].k).toEqual({});
  expect(plans[1].color.id).toBe('k-sea');
  expect(plans[1].yarnG).toBe(80);
  expect(plans[1].k).toEqual({ cyan: 1.2 });
  expect(plans[1].rec).toEqual(recipe(hexOf(SEA), { yarnG: 80, dosPct: 2, stockPct: 1, rounding: 'notebook', k: { cyan: 1.2 } }));
  expect(plans[0].rec).toEqual(recipe('#123456', { yarnG: 120, dosPct: 1, stockPct: 1, rounding: 'notebook', k: {} }));
  // a recipe change shows at once in the dye lines of the part
  const more = keepRecipe(recipes, { colorId: 'k-sea', baseKey: 'y-1', dos: 1.5, k: { cyan: 1.5 } });
  expect(partPlans(e, colors, more, S)[1].rec.dyeG).toBeGreaterThan(plans[1].rec.dyeG);
  // the anchor moves: the part follows without a write
  const moved = colors.map((c) => (c.id === 'k-sea' ? setAnchor([c], 'k-sea', labOfHex('#80C0B0'))[0] : c));
  expect(partPlans(e, moved, recipes, S)[1].part.hex).toBe(hexOf(moved[0]));
  expect(partPlans(e, moved, recipes, S)[1].stored.hex).toBe(hexOf(SEA));
  // no yarn size: 100 g
  expect(partPlans(e, colors, [], { ...S, yarnG: 0 })[0].yarnG).toBe(60);
  expect(partPlans(e, null, null, S)[1].color).toBe(null);
});

test('links survive reorder, share and depth edits, and a rename; a hex change makes them invalid', () => {
  let e = linked(multi(), 1, SEA);
  e = edit(e, [...colorwayOf(e).parts].reverse());
  expect(partPlans(e, colors, [], S)[0].color.id).toBe('k-sea');
  const first = (patch) => colorwayOf(e).parts.map((p, k) => (k === 0 ? { ...p, ...patch } : p));
  e = edit(e, first({ dos: 3 }));
  expect(partPlans(e, colors, [], S)[0].color.id).toBe('k-sea');
  const renamed = renameColor(colors, 'k-sea', 'Lagoon');
  expect(partPlans(e, renamed, [], S)[0].color.name).toBe('Lagoon');
  const changed = edit(e, first({ hex: '#000000' }));
  expect(partPlans(changed, colors, [], S)[0].color).toBe(null);
  // back to the same hex: valid again
  expect(partPlans(edit(changed, first({ hex: hexOf(SEA) })), colors, [], S)[0].color.id).toBe('k-sea');
});

test('usedIn: multi-color entries with a valid link to the color', () => {
  const solid = setLink(migrateEntry({ id: 's', hex: '#9FD4C1', name: 'x' }), 'p1', 'k-sea', '#9FD4C1');
  const m = linked(multi(), 0, SEA);
  const other = linked(multi(), 0, BRICK);
  expect(usedIn([solid, m, other], 'k-sea').map((e) => e.id)).toEqual(['e1']);
  expect(viewOf(solid, colors).name).toBe('Sea Glass');
});

test('partPlans: the mix of the entry for the part with its color, the mix of the recipe for a linked part', () => {
  const mine = { cyan: 'Jacquard 624' };
  const kept = { cyan: 'Dharma 424' };
  const recipes = keepRecipe([], { colorId: 'k-sea', baseKey: 'y-1', base: 'Sock', dos: 1.5, k: {}, jars: kept });
  const e = { ...linked(multi(), 1, SEA), settings: { ...S, jars: mine } };
  expect(partPlans(e, colors, recipes, S).map((p) => p.pick)).toEqual([mine, kept]);
  expect(partPlans({ ...e, settings: S }, colors, recipes, S).map((p) => p.pick)).toEqual([null, kept]);
  expect(partPlans(e, colors, [], S).map((p) => p.pick)).toEqual([mine, null]);
  // The entry has the color of the linked part: their pick on the card goes before the recipe.
  const same = { ...e, hex: hexOf(SEA) };
  expect(partPlans(same, colors, recipes, S).map((p) => p.pick)).toEqual([null, mine]);
});
