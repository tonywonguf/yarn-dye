// Local storage for shelf, journal and settings. Nothing leaves the phone.
import { DEFAULT_SHELF } from './data/default-shelf.js';
import { parseHex, toHex } from './color.js';
import { ROLES } from './recipe.js';
import { cleanYarn } from './yarn.js';
import { migrateEntry } from './colorway.js';
import { cleanColors } from './owncolor.js';
import { cleanRecipes } from './recipes.js';
import { cleanBatches } from './batch.js';
import { cleanUpload } from './upload.js';
import { cleanFolders } from './binclean.js';

const KEY = { shelf: 'yd.v1.shelf', journal: 'yd.v1.journal', settings: 'yd.v1.settings', ui: 'yd.v1.ui', sync: 'yd.v1.sync', account: 'yd.v1.account', folders: 'yd.v1.folders', profile: 'yd.v1.profile', yarn: 'yd.v1.yarn', colors: 'yd.v1.colors', recipes: 'yd.v1.recipes', batches: 'yd.v1.batches', sync2: 'yd.v1.sync2', rev: 'yd.v1.rev' };
// Sync kinds of named colors. Their change times live in yd.v1.sync2: older builds
// rebuild yd.v1.sync from the kinds that they know, and never touch yd.v1.sync2.
export const KINDS2 = ['color', 'recipe', 'batch'];
export const DEFAULT_SETTINGS = { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' };

function read(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
// Tell the error log that a save failed: the kind of data and the cause, never the data.
export function saveFailed(kind, e = null, ...more) {
  const what = e ? `${kind} (${[`${e.name}: ${e.message}`.slice(0, 120), ...more].join('; ')})` : kind;
  if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') globalThis.dispatchEvent(new CustomEvent('yd:save-failed', { detail: { what } }));
}
function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    saveFailed(key.split('.').pop(), e);
    return false;
  }
}

export const cleanJar = (j) => {
  if (!j || typeof j.id !== 'string' || !parseHex(j.hex) || !ROLES.includes(j.role)) return null;
  return {
    id: j.id,
    brand: String(j.brand || 'Custom').slice(0, 40),
    number: String(j.number || '').slice(0, 12),
    name: String(j.name || 'Unnamed').slice(0, 60),
    hex: toHex(parseHex(j.hex)),
    role: j.role,
    custom: !!j.custom,
    fluorescent: !!j.fluorescent,
  };
};

export function defaultShelf() {
  return DEFAULT_SHELF.map((d) => cleanJar(d)).filter(Boolean);
}

export function cleanSettings(v) {
  const s = { ...DEFAULT_SETTINGS };
  if (!v || typeof v !== 'object') return s;
  for (const k of ['yarnG', 'dosPct', 'stockPct']) if (Number.isFinite(v[k]) && v[k] > 0) s[k] = v[k];
  if (v.rounding === 'precise' || v.rounding === 'notebook') s.rounding = v.rounding;
  return s;
}

// Color data on the recipe card: closed at the start, unless the user chose to open it.
export const metaOpenAtStart = (ui) => ui.metaOpen === true;

export function createStore(storage = globalThis.localStorage, tab = Math.random().toString(36).slice(2)) {
  // Each tab marks its writes in yd.v1.rev, so a tab can see that a second tab wrote (src/data.js).
  let rev = read(storage, KEY.rev, null);
  let n = 0;
  return {
    othersWrote() {
      const r = read(storage, KEY.rev, null);
      if (r === rev) return false;
      rev = r;
      return true;
    },
    markWrite() {
      rev = `${tab}:${(n += 1)}`;
      return write(storage, KEY.rev, rev);
    },
    loadShelf() {
      const v = read(storage, KEY.shelf, null);
      if (!Array.isArray(v)) return defaultShelf();
      return v.map(cleanJar).filter(Boolean);
    },
    saveShelf(shelf) {
      return write(storage, KEY.shelf, shelf.map(cleanJar).filter(Boolean));
    },
    loadJournal() {
      const v = read(storage, KEY.journal, []);
      // Old entries gain a solid colorway (src/colorway.js); every other field stays.
      return Array.isArray(v) ? v.filter((e) => e && parseHex(e.hex) && typeof e.id === 'string').map(migrateEntry) : [];
    },
    saveJournal(list) {
      return write(storage, KEY.journal, list);
    },
    loadSettings() {
      return cleanSettings(read(storage, KEY.settings, {}));
    },
    saveSettings(s) {
      return write(storage, KEY.settings, s);
    },
    loadUi() {
      const v = read(storage, KEY.ui, {});
      // upload: the bounded upload state (src/upload.js); its undo flag is upload.off.
      // persistAsked and homeTip: the care after the first save runs one time on a phone.
      return { metaOpen: typeof v.metaOpen === 'boolean' ? v.metaOpen : null, upload: cleanUpload(v.upload), persistAsked: v.persistAsked === true, homeTip: v.homeTip === true };
    },
    saveUi(ui) {
      return write(storage, KEY.ui, ui);
    },
    // Change times and tombstones for sync (src/sync.js).
    loadMeta() {
      const v = read(storage, KEY.sync, {});
      const ok = (m) => (m && typeof m === 'object' && !Array.isArray(m) ? m : {});
      return { shelf: ok(v.shelf), journal: ok(v.journal), folder: ok(v.folder), pref: ok(v.pref), yarn: ok(v.yarn), last: Number.isFinite(v.last) ? v.last : 0 };
    },
    saveMeta(m) {
      return write(storage, KEY.sync, m);
    },
    loadMeta2() {
      const v = read(storage, KEY.sync2, {});
      const ok = (m) => (m && typeof m === 'object' && !Array.isArray(m) ? m : {});
      return Object.fromEntries(KINDS2.map((k) => [k, ok(v[k])]));
    },
    saveMeta2(m) {
      return write(storage, KEY.sync2, m);
    },
    // Named colors (src/owncolor.js cleans each one).
    loadColors() {
      return cleanColors(read(storage, KEY.colors, []));
    },
    saveColors(list) {
      return write(storage, KEY.colors, cleanColors(list));
    },
    // Recipes per yarn base (src/recipes.js cleans each one).
    loadRecipes() {
      return cleanRecipes(read(storage, KEY.recipes, []));
    },
    saveRecipes(list) {
      return write(storage, KEY.recipes, cleanRecipes(list));
    },
    // Dyed batches of named colors (src/batch.js cleans each one).
    loadBatches() {
      return cleanBatches(read(storage, KEY.batches, []));
    },
    saveBatches(list) {
      return write(storage, KEY.batches, cleanBatches(list));
    },
    // Undyed yarn (src/yarn.js cleans each one).
    loadYarn() {
      const v = read(storage, KEY.yarn, []);
      return Array.isArray(v) ? v.map(cleanYarn).filter(Boolean) : [];
    },
    saveYarn(list) {
      return write(storage, KEY.yarn, list.map(cleanYarn).filter(Boolean));
    },
    // Bins (folders) for journal colors: [{ id, name, parent }].
    loadFolders() {
      const v = read(storage, KEY.folders, []);
      return cleanFolders(v);
    },
    saveFolders(list) {
      return write(storage, KEY.folders, list);
    },
    // Profile: name, avatar color, sync switch, backup switch (src/profile.js cleans it).
    loadProfile() {
      return read(storage, KEY.profile, null);
    },
    saveProfile(p) {
      return write(storage, KEY.profile, p);
    },
    // Only a hint that this phone signed in; the session itself is an httpOnly cookie.
    loadAccount() {
      const v = read(storage, KEY.account, null);
      return v && v.signedIn === true ? { signedIn: true, id: String(v.id || ''), name: String(v.name || ''), email: String(v.email || '') } : null;
    },
    saveAccount(a) {
      if (!a) return storage.removeItem(KEY.account);
      return write(storage, KEY.account, { signedIn: true, id: a.id || '', name: a.name, email: a.email });
    },
  };
}

// Shelf operations (pure).
export function addJar(shelf, jar) {
  const j = cleanJar(jar);
  if (!j || shelf.some((d) => d.id === j.id)) return shelf;
  return [...shelf, j];
}
export const removeJar = (shelf, id) => shelf.filter((d) => d.id !== id);
export const setRole = (shelf, id, role) => (ROLES.includes(role) ? shelf.map((d) => (d.id === id ? { ...d, role } : d)) : shelf);

let seq = 0;
export function newId(prefix) {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

// Journal operations (pure).
export function addEntry(list, entry) {
  return [{ ...entry, id: entry.id || newId('c'), savedAt: entry.savedAt || new Date().toISOString() }, ...list];
}
export const removeEntry = (list, id) => list.filter((e) => e.id !== id);

