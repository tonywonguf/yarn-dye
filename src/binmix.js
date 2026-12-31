// The mix of a bin. A part links to a solid journal entry in the bin;
// its color, depth and dye factors come from that entry each time. All functions are pure and
// return the same folder when an edit is not valid.
import { colorwayOf, MAX_PARTS, MAX_DOS } from './colorway.js';
import { partPlans } from './partplans.js';
import { live, linkOf } from './owncolor.js';
import { cleanMix, floorShares, binStyle } from './binclean.js';

export {
  binStyle,
  isMixed,
  cleanMix,
  cleanFolder,
  cleanFolders,
  floorShares,
} from './binclean.js';

const posNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

export const mixOf = (folder) =>
  cleanMix(folder && folder.mix) || { parts: [] };
const withParts = (folder, parts) => ({ ...folder, mix: { parts } });

// A solid entry with exactly one part: the only kind a mix can link to.
export function isSolidEntry(e) {
  if (!e || typeof e !== 'object') return false;
  const cw = colorwayOf(e);
  return cw.style === 'solid' && cw.parts.length === 1;
}
const entryHex = (e) => colorwayOf(e).parts[0].hex;

// Each stored part with its entry and state: ok, missing (gone or not in this bin) or unusable
// (no longer a one-part solid).
export function mixParts(folder, journal) {
  const byId = new Map((journal || []).map((e) => [e.id, e]));
  return mixOf(folder).parts.map((p) => {
    const e = byId.get(p.entryId) || null;
    const here = e && e.folderId === folder.id;
    const state = !here ? 'missing' : isSolidEntry(e) ? 'ok' : 'unusable';
    return { ...p, entry: here ? e : null, state };
  });
}

const canLink = (folder, entry) =>
  !!entry && entry.folderId === folder.id && isSolidEntry(entry);
const linked = (parts, entryId, except = null) =>
  parts.some((p) => p.entryId === entryId && p.id !== except);

// A new part takes an equal share (a speckle after the base takes 10%); the others make room.
export function addLink(folder, entry, id) {
  const parts = mixOf(folder).parts;
  const n = parts.length;
  if (
    n >= MAX_PARTS ||
    !canLink(folder, entry) ||
    linked(parts, entry.id) ||
    parts.some((p) => p.id === id)
  )
    return folder;
  const share = !n
    ? 100
    : binStyle(folder) === 'speckled'
      ? 10
      : Math.round(100 / (n + 1));
  const rest = floorShares(
    parts.map((p) => p.share),
    100 - share,
  );
  return withParts(folder, [
    ...parts.map((p, i) => ({ ...p, share: rest[i] })),
    { id, entryId: entry.id, share, hex: entryHex(entry) },
  ]);
}

// Another entry for a part: the part keeps its id, place and share.
export function replaceLink(folder, partId, entry) {
  const parts = mixOf(folder).parts;
  if (
    !parts.some((p) => p.id === partId) ||
    !canLink(folder, entry) ||
    linked(parts, entry.id, partId)
  )
    return folder;
  return withParts(
    folder,
    parts.map((p) =>
      p.id === partId ? { ...p, entryId: entry.id, hex: entryHex(entry) } : p,
    ),
  );
}

export function removeLink(folder, partId) {
  const parts = mixOf(folder).parts;
  if (!parts.some((p) => p.id === partId)) return folder;
  const left = parts.filter((p) => p.id !== partId);
  const shares = floorShares(left.map((p) => p.share));
  return withParts(
    folder,
    left.map((p, i) => ({ ...p, share: shares[i] })),
  );
}

// Move a part to place `to` (0 based), by id.
export function moveLink(folder, partId, to) {
  const parts = mixOf(folder).parts.slice();
  const from = parts.findIndex((p) => p.id === partId);
  const t = Math.max(0, Math.min(parts.length - 1, Math.round(Number(to))));
  if (from < 0 || !Number.isFinite(t) || t === from) return folder;
  const [p] = parts.splice(from, 1);
  parts.splice(t, 0, p);
  return withParts(folder, parts);
}

// Set one share; the others share the rest in their old proportions, each at least 1 percent.
export function setLinkShare(folder, partId, v) {
  const parts = mixOf(folder).parts;
  const n = parts.length;
  const i = parts.findIndex((p) => p.id === partId);
  if (n < 2 || i < 0 || !posNum(v)) return folder;
  const mine = Math.round(Math.min(100 - (n - 1), Math.max(1, v)));
  const rest = floorShares(
    parts.filter((_, k) => k !== i).map((p) => p.share),
    100 - mine,
  );
  let k = 0;
  return withParts(
    folder,
    parts.map((p, j) => ({ ...p, share: j === i ? mine : rest[k++] })),
  );
}

// The depth of a linked entry, set from the mix card: the settings and the one part both change,
// because the recipe dyes at the part depth (colorwayOf, partPlans).
export function setEntryDepth(entry, dos) {
  if (!isSolidEntry(entry) || !posNum(dos)) return entry;
  const d = Math.min(MAX_DOS, dos);
  const cw = colorwayOf(entry);
  return {
    ...entry,
    settings: { ...(entry.settings || {}), dosPct: d },
    colorway: { ...cw, parts: [{ ...cw.parts[0], dos: d }] },
  };
}

// The card: the colorway drawn from the parts that are ok (shares scaled over them), and one plan
// per ok part on its share of the skein. Weight, stock and rounding from the work settings; the
// dye factors from the yarn of each entry.
export function binPlans(folder, journal, colors, recipes, work) {
  const parts = mixParts(folder, journal);
  const ok = parts.filter((p) => p.state === 'ok');
  const scaled = ok.length < parts.length;
  if (!ok.length) return { cw: null, plans: [], parts, scaled };
  const shares = floorShares(ok.map((p) => p.share));
  const yarnG = posNum(work && work.yarnG) ? work.yarnG : 100;
  const plans = ok.map((p, i) => {
    const e = p.entry;
    const yarnId =
      (e.settings && e.settings.yarnId) || (work && work.yarnId) || null;
    const pl = partPlans(e, colors, recipes, {
      ...work,
      yarnG: (yarnG * shares[i]) / 100,
      yarnId,
    })[0];
    const name = pl.color ? pl.color.name : e.name || 'unnamed';
    return {
      id: p.id,
      entry: e,
      color: pl.color,
      name,
      part: { id: p.id, hex: pl.part.hex, dos: pl.part.dos, share: shares[i] },
      yarnG: pl.yarnG,
      k: pl.k,
      pick: pl.pick,
      rec: pl.rec,
    };
  });
  return {
    cw: { style: binStyle(folder), parts: plans.map((p) => p.part) },
    plans,
    parts,
    scaled,
  };
}

// The add sheet: solid entries in this bin (newest first, marked when in the mix), then one list
// of their other colors by name: live named colors that this bin does not hold yet, and solid
// entries outside the bin that do not link to one of those colors.
export function addChoices(folder, journal, colors) {
  const inMix = new Set(mixOf(folder).parts.map((p) => p.entryId));
  const newest = (a, b) =>
    String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
  const solid = (journal || []).filter(isSolidEntry);
  const mine = live(colors || []);
  const linkId = (e) => {
    const l = linkOf(e, colorwayOf(e).parts[0]);
    return l ? l.id : null;
  };
  const here = solid.filter((e) => e.folderId === folder.id).sort(newest);
  const held = new Set(here.map(linkId).filter(Boolean));
  const liveIds = new Set(mine.map((c) => c.id));
  const others = [
    ...mine
      .filter((c) => !held.has(c.id))
      .map((c) => ({ kind: 'color', id: c.id, name: c.name, color: c })),
    ...solid
      .filter((e) => e.folderId !== folder.id && !liveIds.has(linkId(e)))
      .map((e) => ({
        kind: 'entry',
        id: e.id,
        name: e.name || 'unnamed',
        entry: e,
        hex: entryHex(e),
      })),
  ].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return {
    inBin: here.map((e) => ({ entry: e, inMix: inMix.has(e.id) })),
    others,
  };
}
