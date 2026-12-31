// Named colors.
// A saved color: { id, name, lab, tol, conf, note, createdAt, gone? }. The anchor `lab` is the one
// source of the color; the hex is computed. A removed color keeps its item (gone: true), so names,
// links and batches of other phones still resolve. Links live on the journal entry:
// entry.links = { [partId]: { id: colorId, hex } }. A link is valid while the part has that hex.
import { parseHex, toHex, rgbToLab, labToRgb } from './color.js';
import { colorwayOf } from './colorway.js';

export const NAME_MAX = 60;
export const NOTE_MAX = 500;
const TOL = { min: 1.5, max: 5, def: 3 };
export const TOL_CHIPS = [
  { id: 'exact', tol: 2, label: 'exact' },
  { id: 'normal', tol: 3, label: 'normal' },
  { id: 'loose', tol: 5, label: 'loose' },
];
export const CONF = ['high', 'medium', 'low', 'approximate', 'typed'];
const ITEM_MAX = 3500; // below MAX_DATA (4096) of src/sync.js, with room for JSON escapes
const KNOWN = new Set(['id', 'name', 'lab', 'tol', 'conf', 'note', 'createdAt', 'gone']);

const r2 = (x) => Math.round(x * 100) / 100;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '');

export const labOfHex = (hex) => {
  const rgb = parseHex(hex);
  return rgb ? rgbToLab(rgb).map(r2) : null;
};
export const hexOfLab = (lab) => toHex(labToRgb(lab));
export const hexOf = (color) => hexOfLab(color.lab);

export function newColorId(now = Date.now(), rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += Math.floor(rnd() * 36).toString(36);
  return 'k-' + Math.floor(now).toString(36) + '-' + s;
}

export const cleanName = (name) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '');
export const clampTol = (t) => (fin(t) ? Math.min(TOL.max, Math.max(TOL.min, t)) : TOL.def);

// A clean saved color, or null. Fields that this build does not know stay, while the item fits.
export function cleanColor(c) {
  if (!c || typeof c !== 'object') return null;
  if (typeof c.id !== 'string' || c.id.length < 1 || c.id.length > 80) return null;
  const name = cleanName(c.name);
  if (!name) return null;
  if (!Array.isArray(c.lab) || c.lab.length !== 3 || !c.lab.every(fin)) return null;
  const lab = [Math.min(100, Math.max(0, r2(c.lab[0]))), r2(c.lab[1]), r2(c.lab[2])];
  const out = { id: c.id, name, lab, tol: clampTol(c.tol), conf: CONF.includes(c.conf) ? c.conf : 'typed', note: str(c.note, NOTE_MAX), createdAt: typeof c.createdAt === 'string' ? c.createdAt.slice(0, 40) : '' };
  if (c.gone === true) out.gone = true;
  let size = JSON.stringify(out).length;
  for (const [k, v] of Object.entries(c)) {
    if (KNOWN.has(k) || v === undefined) continue;
    const add = JSON.stringify({ [k]: v }).length;
    if (size + add > ITEM_MAX) continue;
    out[k] = v;
    size += add;
  }
  return out;
}
export const cleanColors = (list) => (Array.isArray(list) ? list.map(cleanColor).filter(Boolean) : []);

export const live = (colors) => colors.filter((c) => !c.gone);
export const byId = (colors, id) => colors.find((c) => c.id === id) || null;

export function addColor(colors, { name, lab, hex, conf = 'typed', now = Date.now(), rnd = Math.random }) {
  const color = cleanColor({ id: newColorId(now, rnd), name, lab: lab || labOfHex(hex), tol: TOL.def, conf, note: '', createdAt: new Date(now).toISOString() });
  if (!color) return { colors, color: null };
  return { colors: [color, ...colors], color };
}
const patch = (colors, id, fn) => colors.map((c) => (c.id === id ? cleanColor(fn(c)) || c : c));
export const renameColor = (colors, id, name) => (cleanName(name) ? patch(colors, id, (c) => ({ ...c, name })) : colors);
export const setTol = (colors, id, tol) => patch(colors, id, (c) => ({ ...c, tol }));
export const setNote = (colors, id, note) => patch(colors, id, (c) => ({ ...c, note }));
export const setAnchor = (colors, id, lab, conf) => patch(colors, id, (c) => ({ ...c, lab, conf: conf || c.conf }));
export const removeColor = (colors, id) => patch(colors, id, (c) => ({ ...c, gone: true }));
export const restoreColor = (colors, id) =>
  patch(colors, id, (c) => {
    const { gone, ...rest } = c;
    return rest;
  });

// Name key: NFKD, marks removed, lower case, other characters become one space.
export const nameKey = (name) =>
  String(name || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Damerau-Levenshtein distance (optimal string alignment).
export function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[m][n];
}
const sorted = (k) => k.split(' ').sort().join(' ');
const compact = (k) => k.replace(/ /g, '');
export function closeNames(a, b) {
  if (!a || !b || a === b) return false;
  if (sorted(a) === sorted(b) || compact(a) === compact(b)) return true;
  const lim = Math.max(a.length, b.length) <= 6 ? 1 : 2;
  return editDistance(a, b) <= lim;
}

// The near-duplicate table. dist(lab, color) is CIEDE2000 from src/color.js.
// Returns { same, back, close, near } (each a color or null). `same` blocks the save.
export function nameCheck(name, colors, { lab = null, dist = null, except = null } = {}) {
  const key = nameKey(name);
  const others = colors.filter((c) => c.id !== except);
  const res = { same: null, back: null, close: null, near: null };
  if (!key) return res;
  for (const c of others) {
    const k = nameKey(c.name);
    if (k === key) {
      if (c.gone) res.back ||= c;
      else res.same ||= c;
    } else if (!c.gone && !res.close && closeNames(k, key)) res.close = c;
  }
  if (lab && dist) {
    let best = null;
    for (const c of live(others)) {
      const d = dist(lab, c.lab);
      if (d < c.tol && (!best || d < best.d)) best = { c, d };
    }
    res.near = best ? best.c : null;
  }
  return res;
}
// Two live colors with one name (from two offline phones).
export const twins = (colors, color) => live(colors).filter((c) => c.id !== color.id && nameKey(c.name) === nameKey(color.name));

// ---- Links on a journal entry ----
const cleanLinks = (links) => (links && typeof links === 'object' && !Array.isArray(links) ? links : {});
const linksOf = (entry) => cleanLinks(entry && entry.links);
// The part id of a solid entry: the first part of its colorway (not always p1).
export const firstPartId = (entry) => colorwayOf(entry).parts[0].id;

export function setLink(entry, partId, colorId, hex) {
  const links = { ...linksOf(entry), [partId]: { id: colorId, hex: String(hex).toUpperCase() } };
  return { ...entry, links };
}
export function endLink(entry, partId) {
  const links = { ...linksOf(entry) };
  delete links[partId];
  const out = { ...entry, links };
  if (!Object.keys(links).length) delete out.links;
  return out;
}
// The link of a part, when valid: the stored part still has the hex of the link.
export function linkOf(entry, part) {
  const l = linksOf(entry)[part.id];
  if (!l || typeof l.id !== 'string' || typeof l.hex !== 'string') return null;
  return l.hex.toUpperCase() === String(part.hex).toUpperCase() ? l : null;
}

// What every screen shows for an entry: { name, hex, cw, color }.
// cw: the colorway with the anchor hex of each validly linked part that is on the phone.
// name: the saved color name for a solid entry with a valid link, else entry.name.
export function viewOf(entry, colors) {
  const cw = colorwayOf(entry);
  const map = new Map((colors || []).map((c) => [c.id, c]));
  let first = null;
  const parts = cw.parts.map((p, i) => {
    const l = linkOf(entry, p);
    const c = l && map.get(l.id);
    if (i === 0) first = c || null;
    return c ? { ...p, hex: hexOf(c), colorId: c.id, colorName: c.name } : p;
  });
  const solid = cw.style === 'solid' || parts.length === 1;
  const color = solid ? first : null;
  return {
    name: color ? color.name : (entry && entry.name) || '',
    hex: color ? hexOf(color) : (entry && entry.hex) || parts[0].hex,
    cw: { ...cw, parts },
    color,
  };
}

// Entries that use a color (a valid link on any part), for "used in" and counts.
export function usesOf(entries, colorId) {
  return entries.filter((e) => colorwayOf(e).parts.some((p) => {
    const l = linkOf(e, p);
    return l && l.id === colorId;
  }));
}

// ---- Bins of a color ----
// The bins that hold an entry linked to the color: each bin one time, only bins on the phone.
// Entries in no bin do not count. Order: the order of the folders list.
export function binsOf(entries, colorId, folders) {
  const held = new Set(usesOf(entries, colorId).map((e) => e.folderId).filter(Boolean));
  return (folders || []).filter((f) => held.has(f.id));
}
export const binWords = (n) => (n === 0 ? 'not in a bin yet' : n === 1 ? 'in 1 bin' : `in ${n} bins`);

// The entry to copy into a new bin: the newest solid entry linked to the color, one with a photo first.
export function sourceOf(entries, color) {
  const solid = usesOf(entries, color.id).filter((e) => {
    const v = viewOf(e, [color]);
    return v.color && v.color.id === color.id;
  });
  const newest = (list) => list.reduce((a, e) => (!a || String(e.savedAt || '') > String(a.savedAt || '') ? e : a), null);
  return newest(solid.filter((e) => e.photoId)) || newest(solid);
}

// A NEW journal entry for the bin, linked to the color. From a source entry: its recipe settings, mix,
// colorway and photo (crops are copied by the caller). With no source: base ({ hex, name, mix, conf, settings }).
export function copyToBin(source, color, folderId, { id, now = Date.now(), base = null }) {
  const savedAt = new Date(now).toISOString();
  if (source) return { ...source, id, folderId: folderId ?? null, savedAt, note: '' };
  const hex = hexOf(color);
  const entry = { ...(base || {}), id, hex, name: color.name, folderId: folderId ?? null, savedAt, note: '' };
  const cw = colorwayOf(entry);
  return setLink({ ...entry, colorway: cw }, cw.parts[0].id, color.id, hex);
}

// A one-part solid copy of an entry for a bin mix: parts[0] keeps its id, hex and depth (so a named
// color link on it stays valid); links on other parts go away.
export function solidCopy(entry) {
  const cw = colorwayOf(entry);
  const p = { ...cw.parts[0], share: 100 };
  const links = linksOf(entry);
  const out = { ...entry, colorway: { style: 'solid', parts: [p] } };
  delete out.links;
  if (links[p.id]) out.links = { [p.id]: links[p.id] };
  return out;
}

// "Add color" on a bin mix with an entry from outside the bin: a NEW entry in the bin with the
// recipe settings, mix, name, links and photo of the entry (crops are copied by the caller).
export function copyEntryToBin(entry, folderId, { id, now = Date.now() }) {
  const out = { ...solidCopy(entry), id, folderId: folderId ?? null, savedAt: new Date(now).toISOString(), note: '' };
  delete out.hasThumb;
  delete out.hasCard;
  return out;
}
