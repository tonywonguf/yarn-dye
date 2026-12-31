// Bins with a dye style and one mix. This file only cleans the stored
// shape, so store.js, the zip import and sync can use it without the rest of the mix logic.
// A folder: { id, name, parent, style?, mix? }. mix = { parts: [{ id, entryId, share, hex }] }.
// Every part gets at least 1 percent of the skein (floorShares).
import { parseHex, toHex } from './color.js';
import { STYLES, MAX_PARTS, normShares } from './colorway.js';

export const ITEM_MAX = 3500; // one sync item: below MAX_DATA (4096) of src/sync.js, with room for JSON escapes
const STYLE_IDS = new Set(STYLES.map((s) => s.id));
const posNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const idOk = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max;

export const binStyle = (folder) => (folder && STYLE_IDS.has(folder.style) ? folder.style : 'solid');
export const isMixed = (folder) => binStyle(folder) !== 'solid';

// Whole percents that add up to total, each part at least 1: 1 percent each first, then the
// rest by weight (a weight of 1 or less gets only its 1 percent).
export function floorShares(weights, total = 100) {
  const n = weights.length;
  if (!n) return [];
  const extra = normShares(weights.map((w) => (posNum(w) ? Math.max(0, w - 1) : 0)), total - n);
  return extra.map((x) => x + 1);
}

export function cleanMix(mix) {
  if (!mix || typeof mix !== 'object' || !Array.isArray(mix.parts)) return null;
  const seen = new Set();
  const parts = [];
  for (const p of mix.parts) {
    if (!p || typeof p !== 'object' || !idOk(p.id, 24) || !idOk(p.entryId, 80) || seen.has(p.id)) continue;
    seen.add(p.id);
    const rgb = parseHex(p.hex);
    parts.push({ id: p.id, entryId: p.entryId, share: posNum(p.share) ? p.share : 0, hex: rgb ? toHex(rgb) : '#B9B0A4' });
    if (parts.length === MAX_PARTS) break;
  }
  const shares = floorShares(parts.map((p) => p.share || 1));
  return { parts: parts.map((p, i) => ({ ...p, share: shares[i] })) };
}

// A stored folder, cleaned. Unknown folder fields stay (a newer app may add some); a bad style or
// mix goes away. When the item would not fit one sync item, extra fields go first, then the mix.
export function cleanFolder(f) {
  if (!f || typeof f !== 'object' || typeof f.id !== 'string' || typeof f.name !== 'string') return null;
  const out = { ...f };
  if (!STYLE_IDS.has(out.style)) delete out.style;
  const mix = cleanMix(out.mix);
  if (mix) out.mix = mix;
  else delete out.mix;
  if (JSON.stringify(out).length <= ITEM_MAX) return out;
  const core = { id: out.id, name: out.name, parent: out.parent ?? null };
  if (out.style) core.style = out.style;
  if (out.mix) core.mix = out.mix;
  if (JSON.stringify(core).length <= ITEM_MAX) return core;
  delete core.mix;
  return core;
}

// Two phones can change bins at the same time: one unpacks a bin while the other puts a bin into it, or each phone moves
// one of two bins into the other. Then the parent of a bin is gone, or a ring of bins has no top, and the journal has no
// way to them and their colors. Such a bin goes to the top. In a ring it is the smallest id, so each phone picks the same.
function toTop(list) {
  const up = new Map(list.map((f) => [f.id, f.parent ?? null]));
  for (const id of [...up.keys()].sort()) {
    const seen = new Set();
    let at = up.get(id);
    while (at !== id && up.has(at) && !seen.has(at)) {
      seen.add(at);
      at = up.get(at);
    }
    if (at === id || !up.has(up.get(id))) up.set(id, null);
  }
  return list.map((f) => ((f.parent ?? null) === up.get(f.id) ? f : { ...f, parent: null }));
}
// The bins that toTop took out of a ring: the parent is still in the list. raw: the same bins before cleanFolders.
export function openedRings(raw, list) {
  const up = new Map(raw.map((f) => [f.id, f.parent]));
  const ids = new Set(list.map((f) => f.id));
  return list.filter((f) => !f.parent && ids.has(up.get(f.id))).map((f) => f.id);
}
export const cleanFolders = (list) => (Array.isArray(list) ? toTop(list.map(cleanFolder).filter(Boolean)) : []);
