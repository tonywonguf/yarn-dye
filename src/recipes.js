// Recipe for a named color on one yarn base.
// A recipe: { id: '<color id>~<base key>', colorId, baseKey, base, dos, k, rev, from?, jars? }. jars: the mix (src/pick.js).
// The base key is the id of a yarn on their yarn shelf; `base` keeps a copy of its title for a yarn
// that left the shelf. Dye amounts = the method (src/recipe.js) on the anchor at depth `dos`, then
// each dye line times its factor in `k` (0.5 to 2, a factor of 1 is not stored).
import { cleanPick, samePick } from './pick.js';
import { ROLES } from './recipe.js';

export const K_MIN = 0.5;
export const K_MAX = 2;
const K_STEP = 0.05;
export const BASE_MAX = 60;
const DOS_MIN = 0.01;
const DOS_MAX = 20;
const ITEM_MAX = 3500;
const KNOWN = new Set(['id', 'colorId', 'baseKey', 'base', 'dos', 'k', 'rev', 'from', 'jars']);
const KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const r2 = (x) => Math.round(x * 100 + 1e-9) / 100;

// The depths that a kept recipe can have.
export const depthFits = (dos) => fin(dos) && dos >= DOS_MIN && dos <= DOS_MAX;
export const recipeId = (colorId, baseKey) => `${colorId}~${baseKey}`;
export const clampK = (f) => (fin(f) ? Math.min(K_MAX, Math.max(K_MIN, r2(f))) : 1);

// Factors with only known roles, clamped, without the ones that are 1.
export function cleanK(k) {
  const out = {};
  if (!k || typeof k !== 'object') return out;
  for (const role of ROLES) {
    const f = clampK(k[role]);
    if (k[role] !== undefined && f !== 1) out[role] = f;
  }
  return out;
}

export function cleanRecipe(r) {
  if (!r || typeof r !== 'object') return null;
  if (typeof r.colorId !== 'string' || !KEY_RE.test(r.colorId)) return null;
  if (typeof r.baseKey !== 'string' || !KEY_RE.test(r.baseKey)) return null;
  if (r.id !== recipeId(r.colorId, r.baseKey)) return null;
  if (!depthFits(r.dos)) return null;
  const out = {
    id: r.id,
    colorId: r.colorId,
    baseKey: r.baseKey,
    base: typeof r.base === 'string' ? r.base.replace(/\s+/g, ' ').trim().slice(0, BASE_MAX) : '',
    dos: r2(r.dos),
    k: cleanK(r.k),
    rev: Number.isInteger(r.rev) && r.rev >= 0 ? r.rev : 0,
  };
  if (typeof r.from === 'string' && r.from.length <= 80) out.from = r.from;
  const jars = cleanPick(r.jars);
  if (jars) out.jars = jars;
  let size = JSON.stringify(out).length;
  for (const [key, v] of Object.entries(r)) {
    if (KNOWN.has(key) || v === undefined) continue;
    const add = JSON.stringify({ [key]: v }).length;
    if (size + add > ITEM_MAX) continue;
    out[key] = v;
    size += add;
  }
  return out;
}
export const cleanRecipes = (list) => (Array.isArray(list) ? list.map(cleanRecipe).filter(Boolean) : []);

// The recipe for a color on a base, or their default depth and all factors 1.
export function recipeFor(colorId, baseKey, recipes, defaults = {}) {
  const r = colorId && baseKey ? recipes.find((x) => x.id === recipeId(colorId, baseKey)) : null;
  if (r) return { dos: r.dos, k: { ...r.k }, jars: r.jars || null, rev: r.rev, stored: true };
  return { dos: fin(defaults.dosPct) ? defaults.dosPct : 1, k: {}, jars: null, rev: 0, stored: false };
}

// Keep (add or change) a recipe. A change raises rev by 1; the same values change nothing.
export function keepRecipe(recipes, { colorId, baseKey, base, dos, k, from, jars }) {
  const id = recipeId(colorId, baseKey);
  const old = recipes.find((x) => x.id === id);
  const next = cleanRecipe({ ...(old || {}), id, colorId, baseKey, base: base ?? (old && old.base) ?? '', dos, k, rev: old ? old.rev + 1 : 1, from, jars });
  if (!next) return recipes;
  if (next.from === undefined) delete next.from;
  if (old && sameRecipe(old, next)) return recipes;
  return old ? recipes.map((x) => (x.id === id ? next : x)) : [...recipes, next];
}
export function sameRecipe(a, b) {
  return a.dos === b.dos && a.base === b.base && JSON.stringify(cleanK(a.k)) === JSON.stringify(cleanK(b.k)) && (a.from || null) === (b.from || null) && samePick(a.jars, b.jars);
}

// "less" or "more": 5 percent of a step per tap, kept between 0.5 and 2.
export function stepK(k, role, dir) {
  const f = clampK((k[role] ?? 1) + (dir > 0 ? K_STEP : -K_STEP));
  const out = { ...k };
  if (f === 1) delete out[role];
  else out[role] = f;
  return out;
}
// "+10%" or "−5%" for a factor; '' for 1.
export function kWords(f) {
  const p = Math.round((f - 1) * 100);
  return p === 0 ? '' : p > 0 ? `+${p}%` : `−${-p}%`;
}

// Bases of one color that have a recipe, for "Copy the recipe from…".
export const basesOf = (colorId, recipes, except) => recipes.filter((r) => r.colorId === colorId && r.baseKey !== except);

// The uptake class of a yarn: the share of the blend that is biggest (good on a tie).
export function uptakeClass(u) {
  if (!u) return 'good';
  if (u.none > u.good && u.none >= u.fast) return 'none';
  if (u.fast > u.good) return 'fast';
  return 'good';
}
// One line when the new base takes dye in another way than the base the user copies from.
export function uptakeLine(fromClass, toClass, toTitle) {
  if (fromClass === toClass) return '';
  const name = toTitle || 'This yarn';
  if (toClass === 'none') return `${name} does not take acid dye.`;
  if (toClass === 'fast') return `${name} takes dye faster. Dye one skein first and tune this recipe.`;
  if (fromClass === 'fast') return `${name} takes dye slower. Dye one skein first and tune this recipe.`;
  return `${name} takes dye in another way. Dye one skein first and tune this recipe.`;
}
