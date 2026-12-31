// Named colors inside colorways. A part links to a saved color
// through entry.links (src/owncolor.js). A linked part dyes as the saved color: the anchor is the
// target, the depth is the part's own, and the factors come from the recipe of that color for the
// yarn of the card (src/recipes.js). src/colorway.js stays free of link logic.
import { recipe } from './recipe.js';
import { colorwayOf } from './colorway.js';
import { linkOf, hexOf, usesOf } from './owncolor.js';
import { pickOfEntry } from './pick.js';
import { recipeFor } from './recipes.js';

const posNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

// Per part: { part (hex = anchor when linked), stored (the stored part), color, yarnG, k, pick, rec }.
// pick (src/pick.js): their mix of the entry for the part with the color of the entry, else the mix of the recipe.
export function partPlans(entry, colors, recipes, settings) {
  const cw = colorwayOf(entry);
  const map = new Map((colors || []).map((c) => [c.id, c]));
  const yarnG = posNum(settings.yarnG) ? settings.yarnG : 100;
  return cw.parts.map((p) => {
    const l = linkOf(entry, p);
    const color = (l && map.get(l.id)) || null;
    const hex = color ? hexOf(color) : p.hex;
    const { k, jars } = recipeFor(color && color.id, settings.yarnId, recipes || [], settings);
    const pick = (p.hex === entry.hex && pickOfEntry(entry)) || jars;
    const g = (yarnG * p.share) / 100;
    return { part: { ...p, hex }, stored: p, color, yarnG: g, k, pick, rec: recipe(hex, { yarnG: g, dosPct: p.dos, stockPct: settings.stockPct, rounding: settings.rounding, k }) };
  });
}

// Multi-color entries that use a color, for "used in" on the color page.
export const usedIn = (journal, colorId) => usesOf(journal, colorId).filter((e) => colorwayOf(e).parts.length > 1);
