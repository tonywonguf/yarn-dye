// Yarn helpers that only the yarn shelf and the recipe card use. They live apart from
// src/yarn.js so that they load with those screens, not with the first page.
import { FIBERS, LIMITS, YD_TO_M, fiberLabel, fiberOf, weightLabel } from './yarn.js';

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

export const blendSum = (fibers) => fibers.reduce((s, f) => s + f.pct, 0);
export const blendText = (fibers) => fibers.map((f) => `${f.pct}% ${fiberLabel(f.id)}`).join(', ');

// Percent of the blend for each uptake kind.
export function uptake(fibers) {
  const out = { good: 0, fast: 0, none: 0 };
  for (const f of fibers) out[(fiberOf(f.id) || { uptake: 'good' }).uptake] += f.pct;
  return out;
}

const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

// Plain-English warnings for the recipe card. Empty when the yarn takes acid dye well.
export function dyeWarnings(fibers) {
  const u = uptake(fibers);
  const total = blendSum(fibers);
  const out = [];
  const noneNames = fibers.filter((f) => fiberOf(f.id)?.uptake === 'none').map((f) => fiberLabel(f.id));
  if (u.none > 0 && u.none >= total) out.push({ level: 'none', text: `Acid dye will not color this yarn. ${cap(list(noneNames))} ${noneNames.length === 1 ? 'needs' : 'need'} a fiber-reactive dye instead.` });
  else if (u.none > 0) out.push({ level: 'part', text: `About ${u.none}% of this yarn is ${list(noneNames)}, which acid dye does not color. Expect a lighter, heathered result.` });
  const fastNames = fibers.filter((f) => fiberOf(f.id)?.uptake === 'fast').map((f) => fiberLabel(f.id));
  if (u.fast > 0) out.push({ level: 'fast', text: `${cap(list(fastNames))} ${fastNames.length === 1 ? 'takes' : 'take'} acid dye fast. Add the dye slowly and stir, or it can go on uneven.` });
  return out;
}

// Why the shelf cannot keep this number, or '' when it can. A number that the shelf drops must not look saved.
const NUMBERS = { g: 'Grams per skein', len: 'Length', wpi: 'Wraps per inch', skeins: 'Skeins on hand' };
export function rangeError(key, v) {
  const [min, max] = LIMITS[key];
  return v === null || (v >= min && v <= max) ? '' : `${NUMBERS[key]} must be from ${min} to ${max}.`;
}

// The mistakes in the yarn form, in the order of the form: [{ field, text }]. f: the text of the fields.
// g, len, wpi, skeins: the numbers of these texts, null when the text is not a number.
export function yarnErrors(f, { g, len, wpi, skeins }) {
  const out = [];
  const add = (field, text) => text && out.push({ field, text });
  const sum = blendSum(f.fibers);
  add('name', !f.brand.trim() && !f.name.trim() && 'Give it a brand or a name.');
  add('blend', f.fibers.length > 0 && sum !== 100 && `The blend is at ${sum}%. Make it add up to 100%.`);
  add('pct', f.fibers.some((x) => x.pct < 1) && 'Give each fiber a percent, or tap it again to take it out.');
  add('g', f.g.trim() && !g && 'Grams per skein must be a number above 0.');
  add('len', f.len.trim() && !len && 'Length must be a number above 0.');
  add('wpi', f.wpi.trim() && !wpi && 'Wraps per inch must be a number above 0.');
  add('skeins', skeins === null && 'Skeins on hand must be a number, like 2 or 1.5.');
  for (const [field, v] of Object.entries({ g, len, wpi, skeins })) add(field, rangeError(field, v));
  return out;
}

// Grams of yarn for a number of skeins, or null when the skein weight is not known.
export const yarnGrams = (y, skeins) => (y && y.g && skeins > 0 ? r1(y.g * skeins) : null);

export function totals(yarns) {
  let skeins = 0;
  let grams = 0;
  for (const y of yarns) {
    skeins += y.skeins;
    if (y.g) grams += y.g * y.skeins;
  }
  return { skeins: r2(skeins), grams: Math.round(grams) };
}

// Length of one skein in the unit asked for.
export function lengthIn(y, unit) {
  if (!y.len) return null;
  if (y.unit === unit) return y.len;
  return Math.round(unit === 'm' ? y.len * YD_TO_M : y.len / YD_TO_M);
}

// From this many yarns up, the yarn shelf shows its search. Fewer yarns fit on one or two screens.
export const SEARCH_FROM = 9;

// Search words must all appear in brand, name, fibers, weight or notes.
export function searchYarn(yarns, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return yarns.filter((y) => {
    if (!words.length) return true;
    const hay = [y.brand, y.name, blendText(y.fibers), weightLabel(y.weight), y.notes].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// The fibers that the yarn form shows: the usual ones and each fiber of the blend, in the order of the full list.
const USUAL = ['sw-merino', 'merino', 'wool', 'nylon'];
export const usualFibers = (blend) => FIBERS.filter((f) => USUAL.includes(f.id) || blend.some((x) => x.id === f.id));
// The ids of `shown`, then those of `more` that are not there yet: a fiber that the user sees keeps its place.
export const fiberOrder = (shown, more) => [...new Set([...shown, ...more.map((x) => x.id)])];

// The line of "more about this yarn": what is filled in, or what the fold holds. f: the form fields as text.
export function detailLine(f, photo) {
  const wpi = f.wpi.trim();
  const len = f.len.trim();
  const have = [photo && 'photo', weightLabel(f.weight), wpi && `${wpi} wraps`, len && `${len} ${f.unit}`, f.notes.trim() && 'notes'].filter(Boolean);
  return have.join(' · ') || 'photo, weight, length, notes';
}

// Earlier values for a field, for autocomplete, most used first.
export function suggestions(yarns, key) {
  const n = new Map();
  for (const y of yarns) {
    const v = y[key];
    if (v) n.set(v, (n.get(v) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
}
