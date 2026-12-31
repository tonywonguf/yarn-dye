// Batches of a named color. A batch is one dyed lot, photographed dry,
// compared with the anchor of the color at that time.
// { id: 'b-<time>-<random>', colorId, baseKey, base, at, lot, lab, target,
//   photoId, photoSize, tap, card, light, conf, hasThumb, hasCard, used, note }
// Batch media have their own key prefixes (src/media.js), so the cleanup of an old build cannot delete them.
import { deltaE2000, deltaE2000Parts } from './color.js';
import { CONF, NOTE_MAX, hexOf } from './owncolor.js';
import { recipe } from './recipe.js';
import { recipeFor } from './recipes.js';

export const OFF_AT = 6; // "a little off" below this, "off" from it
const ITEM_MAX = 3500; // below MAX_DATA (4096) of src/sync.js, with room for JSON escapes
const BASE_MAX = 60;
const KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;
const LOT_RE = /^\d{4}-[A-Z0-9]{2}$/;
const KNOWN = new Set(['id', 'colorId', 'baseKey', 'base', 'at', 'lot', 'lab', 'target', 'photoId', 'photoSize', 'tap', 'card', 'light', 'conf', 'hasThumb', 'hasCard', 'used', 'note']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const r2 = (x) => Math.round(x * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const isLab = (v) => Array.isArray(v) && v.length === 3 && v.every(fin);
const lab2 = (v) => [Math.min(100, Math.max(0, r2(v[0]))), r2(v[1]), r2(v[2])];
const isPt = (p) => p && typeof p === 'object' && fin(p.x) && fin(p.y);

// The lot code: month and day of the batch, and 2 characters of its id. No counter, so two offline phones
// cannot make the same lot in the same minute.
export function lotCode(id, at) {
  const d = new Date(at);
  const tail = String(id).replace(/[^A-Za-z0-9]/g, '').slice(-2).toUpperCase().padStart(2, '0');
  return `${pad(d.getMonth() + 1)}${pad(d.getDate())}-${tail}`;
}

export function newBatchId(now = Date.now(), rnd = Math.random) {
  return 'b-' + now.toString(36) + '-' + Math.floor(rnd() * 36 ** 6).toString(36).padStart(6, '0');
}

// A new batch from a pick. `pick`: { lab, conf, media } where media are the fields of src/capture.js.
export function makeBatch({ id = null, color, baseKey, base, lab, conf, media = {}, used = null, note = '', now = Date.now(), rnd = Math.random }) {
  id = id || newBatchId(now, rnd);
  const at = new Date(now).toISOString();
  return cleanBatch({ id, colorId: color.id, baseKey, base, at, lot: lotCode(id, at), lab, target: color.lab, conf, used, note, ...media });
}

// What the user dyed with: their recipe for the color on this base (src/recipes.js), as dye lines in grams.
// settings: their defaults (yarnG, dosPct, stockPct, rounding); yarnG: the weight of the yarn, when the shelf knows it.
export function usedFor(color, baseKey, recipes, settings, yarnG = null) {
  const rf = recipeFor(color.id, baseKey, recipes, settings);
  const g = yarnG > 0 ? yarnG : settings.yarnG;
  const r = recipe(hexOf(color), { yarnG: g, dosPct: rf.dos, stockPct: settings.stockPct, rounding: settings.rounding, k: rf.k });
  return { rev: rf.rev, dos: rf.dos, yarnG: g, stockPct: settings.stockPct, rounding: settings.rounding, lines: r.channels.map((c) => ({ role: c.role, g: c.dyeG })) };
}

function cleanUsed(u) {
  if (!u || typeof u !== 'object') return null;
  const out = {};
  for (const k of ['rev', 'dos', 'yarnG', 'stockPct']) if (fin(u[k])) out[k] = u[k];
  if (typeof u.rounding === 'string') out.rounding = u.rounding.slice(0, 20);
  out.lines = Array.isArray(u.lines)
    ? u.lines
        .filter((l) => l && typeof l.role === 'string' && fin(l.g))
        .slice(0, 8)
        .map((l) => ({ role: l.role.slice(0, 20), g: r2(l.g), ...(typeof l.jar === 'string' ? { jar: l.jar.slice(0, 80) } : {}), ...(typeof l.name === 'string' ? { name: l.name.slice(0, 60) } : {}) }))
    : [];
  return out;
}

export function cleanBatch(b) {
  if (!b || typeof b !== 'object') return null;
  if (typeof b.id !== 'string' || !KEY_RE.test(b.id)) return null;
  if (typeof b.colorId !== 'string' || !KEY_RE.test(b.colorId)) return null;
  if (typeof b.baseKey !== 'string' || !KEY_RE.test(b.baseKey)) return null;
  if (!isLab(b.lab) || !isLab(b.target)) return null;
  if (typeof b.at !== 'string' || Number.isNaN(Date.parse(b.at))) return null;
  const out = {
    id: b.id,
    colorId: b.colorId,
    baseKey: b.baseKey,
    base: typeof b.base === 'string' ? b.base.replace(/\s+/g, ' ').trim().slice(0, BASE_MAX) : '',
    at: b.at.slice(0, 40),
    // The lot is stored one time and never changed; a missing or bad lot is made again from the id.
    lot: typeof b.lot === 'string' && LOT_RE.test(b.lot) ? b.lot : lotCode(b.id, b.at),
    lab: lab2(b.lab),
    target: lab2(b.target),
    conf: CONF.includes(b.conf) ? b.conf : 'typed',
    note: typeof b.note === 'string' ? b.note.slice(0, NOTE_MAX) : '',
  };
  if (typeof b.photoId === 'string' && b.photoId.length <= 80) out.photoId = b.photoId;
  if (b.photoSize && fin(b.photoSize.w) && fin(b.photoSize.h)) out.photoSize = { w: b.photoSize.w, h: b.photoSize.h };
  if (isPt(b.tap)) out.tap = { x: b.tap.x, y: b.tap.y };
  if (isPt(b.card)) out.card = { x: b.card.x, y: b.card.y };
  if (b.light && typeof b.light === 'object') out.light = { method: String(b.light.method || '').slice(0, 30), level: String(b.light.level || '').slice(0, 20) };
  if (b.hasThumb === true) out.hasThumb = true;
  if (b.hasCard === true) out.hasCard = true;
  const used = cleanUsed(b.used);
  if (used) out.used = used;
  let size = JSON.stringify(out).length;
  for (const [k, v] of Object.entries(b)) {
    if (KNOWN.has(k) || v === undefined) continue;
    const add = JSON.stringify({ [k]: v }).length;
    if (size + add > ITEM_MAX) continue;
    out[k] = v;
    size += add;
  }
  return out;
}
export const cleanBatches = (list) => (Array.isArray(list) ? list.map(cleanBatch).filter(Boolean) : []);

// The batches of one color, the newest first.
export const batchesOf = (batches, colorId) => batches.filter((b) => b.colorId === colorId).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
export const removeBatch = (batches, id) => batches.filter((b) => b.id !== id);

// Status of a batch against its own target (section 6).
export function batchStatus(b, tol) {
  const d = deltaE2000(b.target, b.lab);
  return d < tol ? 'on target' : d < OFF_AT ? 'a little off' : 'off';
}

const DEGREE = (s) => (s < 2 ? 'a touch ' : s < 4 ? 'a little ' : s <= 8 ? '' : 'much ');

// The hue word: the change of a* and b* across the hue circle (the part of the change that is not chroma).
// A near-gray target has no hue to turn, so the raw change of a* and b* is read.
export function hueWord(T, M) {
  let da = M[1] - T[1];
  let db = M[2] - T[2];
  const c = Math.hypot(T[1], T[2]);
  if (c >= 5) {
    const ua = T[1] / c;
    const ub = T[2] / c;
    const radial = da * ua + db * ub;
    da -= radial * ua;
    db -= radial * ub;
  }
  if (Math.abs(da) >= Math.abs(db)) return da >= 0 ? 'redder' : 'greener';
  return db >= 0 ? 'yellower' : 'bluer';
}

// Drift words from the target T to the batch M: at most two, the largest first. A term is said when it is
// 1 or more and at least 40 percent of the largest term (section 6). No ΔE number (DESIGN.md rule 7).
export function driftWords(T, M) {
  const p = deltaE2000Parts(T, M);
  const terms = [
    { s: Math.abs(p.L), w: p.L >= 0 ? 'lighter' : 'deeper' },
    { s: Math.abs(p.C), w: p.C >= 0 ? 'brighter' : 'duller' },
    { s: Math.abs(p.H), w: null },
  ];
  const max = Math.max(...terms.map((t) => t.s));
  return terms
    .filter((t) => t.s >= 1 && t.s >= 0.4 * max)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
    .map((t) => DEGREE(t.s) + (t.w || hueWord(T, M)));
}

// The words for a batch on its page: "on target", or the status and the drift words.
export function batchWords(b, tol) {
  const st = batchStatus(b, tol);
  if (st === 'on target') return 'on target';
  const w = driftWords(b.target, b.lab);
  return w.length ? `${st}: ${w.join(', ')}` : st;
}

export function dateLine(at) {
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// The tag line that dyers write for each lot: "Sea Glass · lot 1221-K7 · Merino Sock · 21 Dec 2026".
export function labelLine(name, b) {
  return [name, 'lot ' + b.lot, b.base, dateLine(b.at)].filter(Boolean).join(' · ');
}

// "4 of 5 on target" (the number first, DESIGN.md rule 10). Null with no batch.
export function consistency(list, tol) {
  if (!list.length) return null;
  const on = list.filter((b) => batchStatus(b, tol) === 'on target').length;
  return `${on} of ${list.length} on target`;
}

// The anchor came from poor light: low confidence or no white card.
export const poorLight = (color) => color.conf === 'low' || color.conf === 'approximate';
