// Bins (folders) for saved colors. A folder: { id, name, parent } where parent is null for the top.
// Journal entries carry folderId (null = top level). All functions are pure.
import { STYLES } from './colorway.js';

const STYLE_IDS = new Set(STYLES.map((s) => s.id));
export const MAX_DEPTH = 6;

export function cleanName(name) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return n || 'new bin';
}
export const childrenOf = (folders, parent) => folders.filter((f) => (f.parent ?? null) === (parent ?? null));

export function pathOf(folders, id) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = [];
  let cur = byId.get(id);
  while (cur && out.length <= folders.length) {
    out.unshift(cur);
    cur = byId.get(cur.parent);
  }
  return out;
}
export const depthOf = (folders, id) => (id ? pathOf(folders, id).length : 0);

export function isInside(folders, id, ancestor) {
  return pathOf(folders, id).some((f) => f.id === ancestor);
}

// style: a dye style id (src/colorway.js STYLES); solid or none makes a plain bin.
export function addFolder(folders, name, parent, id, style = null) {
  if (parent && !folders.some((f) => f.id === parent)) return folders;
  if (depthOf(folders, parent) >= MAX_DEPTH) return folders;
  const f = { id, name: cleanName(name), parent: parent ?? null };
  if (typeof style === 'string' && style !== 'solid' && STYLE_IDS.has(style)) f.style = style;
  return [...folders, f];
}
// Change the style of a bin. The mix stays, also when the style is solid (it is only hidden).
export function setFolderStyle(folders, id, style) {
  if (!STYLE_IDS.has(style) || !folders.some((f) => f.id === id)) return folders;
  return folders.map((f) => (f.id === id ? { ...f, style } : f));
}
export const renameFolder = (folders, id, name) => folders.map((f) => (f.id === id ? { ...f, name: cleanName(name) } : f));

// Move a folder under another (or to the top with null). Refuses a move into itself or its own subfolder.
export function moveFolder(folders, id, parent) {
  if (!folders.some((f) => f.id === id)) return folders;
  if (parent && (!folders.some((f) => f.id === parent) || isInside(folders, parent, id))) return folders;
  const below = subtreeDepth(folders, id);
  if (depthOf(folders, parent) + below > MAX_DEPTH) return folders;
  return folders.map((f) => (f.id === id ? { ...f, parent: parent ?? null } : f));
}
function subtreeDepth(folders, id) {
  const kids = childrenOf(folders, id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => subtreeDepth(folders, k.id))) : 0);
}

// Delete a folder: its subfolders and colors move up to its parent, so nothing is lost.
export function deleteFolder(folders, entries, id) {
  const f = folders.find((x) => x.id === id);
  if (!f) return { folders, entries };
  const up = f.parent ?? null;
  return {
    folders: folders.filter((x) => x.id !== id).map((x) => (x.parent === id ? { ...x, parent: up } : x)),
    entries: entries.map((e) => (e.folderId === id ? { ...e, folderId: up } : e)),
  };
}

// Undo of deleteFolder on the lists of now: the bin comes back (with its style and mix), and only
// its old subfolders and colors that are still at its parent go back into it.
export function restoreFolder(now, before, id) {
  const f = before.folders.find((x) => x.id === id);
  if (!f || now.folders.some((x) => x.id === id)) return null;
  const up = f.parent ?? null;
  const kids = new Set(before.folders.filter((x) => x.parent === id).map((x) => x.id));
  const mine = new Set(before.entries.filter((e) => e.folderId === id).map((e) => e.id));
  return {
    folders: [...now.folders.map((x) => (kids.has(x.id) && (x.parent ?? null) === up ? { ...x, parent: id } : x)), f],
    entries: now.entries.map((e) => (mine.has(e.id) && (e.folderId ?? null) === up ? { ...e, folderId: id } : e)),
  };
}

export const moveEntry = (entries, entryId, folderId) => entries.map((e) => (e.id === entryId ? { ...e, folderId: folderId ?? null } : e));

// Colors in a folder and all its subfolders.
export function countIn(folders, entries, id) {
  return entries.filter((e) => e.folderId && (e.folderId === id || isInside(folders, e.folderId, id))).length;
}

// "New bin" in the move sheet: make the bin (top level, or inside parent) and put the color in it,
// in one step. Returns the new lists and the bin, or null when the bin cannot be made.
export function moveIntoNewBin(folders, entries, entryId, name, id, parent = null) {
  if (!entries.some((e) => e.id === entryId)) return null;
  const next = addFolder(folders, name, parent, id);
  if (next === folders) return null;
  return { folders: next, entries: moveEntry(entries, entryId, id), bin: next[next.length - 1] };
}

// "New bin" in the add to bin sheet: make the bin (top level, or inside parent) and add a new entry
// to it, in one step. Returns the new lists and the bin, or null when the bin cannot be made.
export function addIntoNewBin(folders, entries, makeEntry, name, id, parent = null) {
  const next = addFolder(folders, name, parent, id);
  if (next === folders) return null;
  const entry = makeEntry(id);
  if (!entry) return null;
  return { folders: next, entries: [entry, ...entries], bin: next[next.length - 1], entry };
}
