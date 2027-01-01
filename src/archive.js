// Export and import of the whole journal as one zip: journal.json plus every photo and crop.
import { isEntry, migrateJournal } from './colorway.js';
import { cleanFolders } from './binclean.js';
import { makeZip, readZip } from './zip.js';
import { cleanColors } from './owncolor.js';
import { cleanRecipes } from './recipes.js';
import { cleanBatches } from './batch.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const ext = (type) => (type === 'image/jpeg' ? 'jpg' : 'webp');
const typeOf = (name) => (name.endsWith('.jpg') ? 'image/jpeg' : 'image/webp');
const KEY = /^media\/((?:photo|thumb|card|yarn|bphoto|bthumb|bcard):[A-Za-z0-9_-]{1,80})\.(webp|jpg)$/;

// files: [{ key, type, bytes: Uint8Array }]
export function buildExport({ journal, folders, shelf, yarn = [], colors = [], recipes = [], batches = [] }, files, now = new Date()) {
  const doc = { app: 'yarn-dye', version: 1, exportedAt: now.toISOString(), journal, folders, shelf, yarn, colors, recipes, batches };
  return makeZip([{ name: 'journal.json', data: enc.encode(JSON.stringify(doc, null, 1)) }, ...files.map((f) => ({ name: `media/${f.key}.${ext(f.type)}`, data: f.bytes }))]);
}

// Returns { doc, files, damaged } or throws with a short message for them. damaged: the images that do not open.
export function parseImport(u8) {
  let entries;
  try {
    entries = readZip(u8);
  } catch {
    throw new Error('This file is not a journal export, or a part of it is missing.');
  }
  const j = entries.find((f) => f.name === 'journal.json');
  if (!j) throw new Error('This zip has no journal.json.');
  let doc;
  try {
    doc = j.bad ? null : JSON.parse(dec.decode(j.data));
  } catch {
    j.bad = true;
  }
  if (j.bad) throw new Error('The journal in this zip is damaged.');
  if (!doc || doc.app !== 'yarn-dye' || !Array.isArray(doc.journal)) throw new Error('This file is not a journal export.');
  const files = [];
  let damaged = 0;
  for (const f of entries) {
    const m = KEY.exec(f.name);
    if (m && f.bad) damaged += 1;
    else if (m) files.push({ key: m[1], type: typeOf(f.name), bytes: f.data });
  }
  return { doc: { journal: migrateJournal(doc.journal.filter(isEntry)), folders: cleanFolders(doc.folders), shelf: Array.isArray(doc.shelf) ? doc.shelf : null, yarn: Array.isArray(doc.yarn) ? doc.yarn : [], colors: cleanColors(doc.colors), recipes: cleanRecipes(doc.recipes), batches: cleanBatches(doc.batches) }, files, damaged };
}

const WORDS = {
  journal: ['color', 'colors'],
  folders: ['bin', 'bins'],
  shelf: ['jar', 'jars'],
  yarn: ['yarn', 'yarns'],
  colors: ['named color', 'named colors'],
  recipes: ['recipe', 'recipes'],
  batches: ['lot', 'lots'],
};
const str = JSON.stringify;

// The import adds what is not on this phone. An item that is on the phone stays as it is, so an old file cannot
// undo their later work. One exception: a jar of the first shelf (firstShelf) that the user did not change takes the
// copy of the file, because a new phone starts with these jars.
// Returns { next: only the lists that change, added: { kind: count }, kept: items that differ and stayed }.
export function mergeImport(cur, doc, firstShelf = []) {
  const untouched = new Set(firstShelf.map((j) => str(j)));
  const next = {};
  const added = {};
  let kept = 0;
  for (const k of Object.keys(WORDS)) {
    const file = new Map((doc[k] || []).filter((x) => x && typeof x.id === 'string').map((x) => [x.id, x]));
    let n = 0;
    const list = (cur[k] || []).map((x) => {
      const y = file.get(x.id);
      file.delete(x.id);
      if (!y || str(x) === str(y)) return x;
      if (k === 'shelf' && untouched.has(str(x))) {
        n += 1;
        return y;
      }
      kept += 1;
      return x;
    });
    n += file.size;
    added[k] = n;
    if (n) next[k] = [...list, ...file.values()];
  }
  return { next, added, kept };
}

// What the import did, in one or two sentences.
// lost: the images that this phone did not store. damaged: the images that do not open.
export function importText(added, images, kept, lost = 0, damaged = 0) {
  const parts = Object.entries({ ...WORDS, images: ['image', 'images'] })
    .map(([k, w]) => [k === 'images' ? images : added[k], w])
    .filter(([n]) => n > 0)
    .map(([n, [one, more]]) => `${n} ${n === 1 ? one : more}`);
  const stayed = kept ? ` ${kept} ${kept === 1 ? 'item on this phone stayed as it is' : 'items on this phone stayed as they are'}.` : '';
  const missed = lost ? ` This phone did not store ${lost} ${lost === 1 ? 'image' : 'images'}. Make room on it, then import this file again.` : '';
  const bad = damaged ? ` ${damaged} ${damaged === 1 ? 'image in this file is' : 'images in this file are'} damaged.` : '';
  if (!parts.length && (lost || damaged)) return `Nothing new is on this phone.${stayed}${missed}${bad}`;
  if (!parts.length) return kept ? `Nothing new in this file.${stayed}` : 'Everything in this file is on this phone already.';
  const last = parts.pop();
  return `Imported ${parts.length ? `${parts.join(', ')} and ${last}` : last}.${stayed}${missed}${bad}`;
}

// What is in the export. gone: the images that did not open, or null when the photo store itself did not open.
export function exportText(colors, images, gone) {
  if (gone === null) return `Exported ${colors} colors. The photos are not in this file, because the phone did not open them.`;
  return `Exported ${colors} colors and ${images} images.${gone ? ` ${gone} more did not open and ${gone === 1 ? 'is' : 'are'} not in this file.` : ''}`;
}
