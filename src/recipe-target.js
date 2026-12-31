// The color that a recipe card shows. It comes from the camera, a link, a journal entry or the page of a color.
import { parseHex, toHex } from './color.js';
import { byId, hexOf, viewOf } from './owncolor.js';
import { pickOfEntry } from './pick.js';
import { recipe } from './recipe.js';
import { recipeFor } from './recipes.js';
import { cleanSettings } from './store.js';

// Gives { recipeColor, entryId }. entryId is null when the card is not from the journal.
export function recipeTarget({ route, color, journal, colors }) {
  // Recipe from a link (#/recipe/FF6F61 or a journal entry) works after a reload too.
  let recipeColor = color;
  let entryId = null;
  if (route.name === 'recipe') {
    entryId = route.params.get('j');
    const rgb = parseHex(route.arg);
    if (rgb && (!color || color.hex !== toHex(rgb))) {
      const e = entryId && journal.find((x) => x.id === entryId);
      recipeColor = { hex: toHex(rgb), conf: e ? e.conf : null, source: e ? 'journal' : 'link' };
    }
    // A linked solid entry dyes as their saved color: the anchor is the target.
    const e = entryId && journal.find((x) => x.id === entryId);
    const v = e && viewOf(e, colors);
    if (v && v.color) recipeColor = { ...(recipeColor || {}), hex: v.hex, conf: e.conf, source: 'journal', pickHex: e.hex, own: v.color };
    // From the page of a color (?c=COLOR&y=BASE): the anchor is the target, the base is the yarn.
    const oc = !entryId && route.params.get('c') ? byId(colors, route.params.get('c')) : null;
    if (oc) recipeColor = { hex: hexOf(oc), conf: null, source: 'color', own: oc };
  }
  return { recipeColor, entryId };
}

// Recipe for a color on the yarn of the settings sets the depth.
export function withRecipe(w, colorId, recipes) {
  const r = colorId && w.yarnId ? recipeFor(colorId, w.yarnId, recipes, w) : null;
  return r && r.stored ? { ...w, dosPct: r.dos } : w;
}
// The dye settings that the card of a journal entry opens with: the yarn weight, depth, stock and rounding it was saved
// with, else their defaults (settings).
export function openSettings(e, { colors, recipes, settings }) {
  const s = e && e.settings;
  const w = s ? { ...cleanSettings(s), yarnId: s.yarnId, skeins: s.skeins, jars: pickOfEntry(e) || undefined } : settings;
  const own = e && viewOf(e, colors).color;
  return withRecipe(w, own && own.id, recipes);
}
// The recipe on that card. The journal shows its amounts, because the text of the save (entry.mix) does not follow a new
// depth, a new target of their color or a kept recipe.
export function openRecipe(e, lists) {
  const { hex, color } = viewOf(e, lists.colors);
  const w = openSettings(e, lists);
  return recipe(hex, { ...w, k: recipeFor(color && color.id, w.yarnId, lists.recipes).k });
}
