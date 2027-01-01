// The lists on this phone in one place: change, stamp, save, merge and Undo.
// The app shell (src/ui/main.jsx) shows `cur`, src/actions changes the lists, and src/ui/use-account.js sends the bodies. No DOM and no network here.
//
//   put(kind, next)       a change by the user: stamps it, saves it, and returns its Undo
//   applyAnswer(res, s)   the answer of a sync: the newest change of each item wins
//   absorb()              adds what a second tab wrote since the last read
//   onFull(local)         a write failed; local: at a change by the user, not at a sync
//
// Rules: a list is saved first and its change times second, so no change time on the phone is ahead of its
// data. When a write fails, the change stays in memory, a sync still sends it, and the next write tries again.
import { stamp, toItems, mergeItems, applyItems, healTimes } from './sync.js';
import { isEntry, migrateJournal } from './colorway.js';
import { cleanFolders, openedRings } from './binclean.js';
import { cleanYarn } from './yarn.js';
import { cleanColors } from './owncolor.js';
import { cleanRecipes } from './recipes.js';
import { cleanBatches } from './batch.js';
import { cleanSettings } from './store.js';
import { cleanProfile, toPref, fromPref } from './profile.js';
import { revert } from './undo.js';

const newest = (key) => (a, b) => String(b[key] || '').localeCompare(String(a[key] || ''));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The parts of the profile that stay on this phone (they do not sync).
const PHONE_ONLY = ['syncOn', 'backupOff', 'recent'];

// kind (sync and change times) -> the name of the list in `cur`, its store functions, its cleaning and order.
const KINDS = {
  shelf: { list: 'shelf', load: 'loadShelf', save: 'saveShelf', meta: 'meta', clean: (l) => l },
  journal: { list: 'journal', load: 'loadJournal', save: 'saveJournal', meta: 'meta', clean: (l) => migrateJournal(l.filter(isEntry)), sort: newest('savedAt') },
  folder: { list: 'folders', load: 'loadFolders', save: 'saveFolders', meta: 'meta', clean: cleanFolders },
  yarn: { list: 'yarn', load: 'loadYarn', save: 'saveYarn', meta: 'meta', clean: (l) => l.map(cleanYarn).filter(Boolean) },
  color: { list: 'colors', load: 'loadColors', save: 'saveColors', meta: 'meta2', clean: cleanColors },
  recipe: { list: 'recipes', load: 'loadRecipes', save: 'saveRecipes', meta: 'meta2', clean: cleanRecipes },
  batch: { list: 'batches', load: 'loadBatches', save: 'saveBatches', meta: 'meta2', clean: cleanBatches, sort: newest('at') },
  // Profile and recipe defaults sync as one item with the id 'profile'.
  pref: { meta: 'meta' },
};
const ALL = Object.keys(KINDS);
const LISTS = ALL.filter((k) => k !== 'pref');

export function createData({ store, now = () => Date.now(), onChange = () => {}, onLocal = () => {}, onFull = () => {} }) {
  const owner = () => (store.loadAccount() || {}).id || 'guest';
  const cur = { profile: cleanProfile(store.loadProfile(), owner()), settings: store.loadSettings(), meta: store.loadMeta(), meta2: store.loadMeta2() };
  for (const k of LISTS) cur[KINDS[k].list] = store[KINDS[k].load]();
  store.othersWrote(); // this read is up to date

  const get = (kind) => (kind === 'pref' ? [toPref(cur.profile, cur.settings)] : cur[KINDS[kind].list]);
  const metaOf = (kind) => cur[KINDS[kind].meta][kind] || {};
  const setMeta = (kind, m) => (cur[KINDS[kind].meta] = { ...cur[KINDS[kind].meta], [kind]: m });
  function set(kind, list) {
    if (kind !== 'pref') return (cur[KINDS[kind].list] = list);
    const p = fromPref(list.find((x) => x.id === 'profile'), cur.profile, cur.settings, owner());
    cur.profile = p.profile;
    cur.settings = p.settings;
  }

  // Changes that no completed sync has sent yet: `kind/id` -> change time.
  const changed = new Map();
  const mark = (kind, before) => {
    const m = metaOf(kind);
    for (const id of Object.keys(m)) if (m[id].t > 0 && (!before[id] || before[id].t !== m[id].t)) changed.set(`${kind}/${id}`, m[id].t);
  };

  // What is on the phone: the change times go there only after their list.
  const disk = Object.fromEntries(ALL.map((k) => [k, metaOf(k)]));
  const unsaved = new Set();
  const save = (kind) => {
    if (kind !== 'pref') return store[KINDS[kind].save](get(kind));
    const a = store.saveProfile(cur.profile);
    return store.saveSettings(cur.settings) && a;
  };
  function persist(kinds, local = false) {
    for (const k of new Set([...unsaved, ...kinds])) {
      if (save(k)) {
        unsaved.delete(k);
        disk[k] = metaOf(k);
      } else unsaved.add(k);
    }
    const part = (name) => Object.fromEntries(ALL.filter((k) => KINDS[k].meta === name).map((k) => [k, disk[k]]));
    const a = store.saveMeta({ ...part('meta'), last: cur.meta.last });
    const b = store.saveMeta2(part('meta2'));
    store.markWrite();
    if (unsaved.size || !a || !b) onFull(local);
  }

  // A bin that comes out of a ring gets the change time after its old one. So the server and their other phone take it, and
  // a move of the second bin does not close the ring again; each newer change of the bin still wins.
  let rings = 0;
  function sendOpened(ids) {
    for (const id of ids) {
      const t = metaOf('folder')[id].t + 1;
      setMeta('folder', { ...metaOf('folder'), [id]: { t } });
      changed.set(`folder/${id}`, t);
      rings += 1;
    }
  }
  // Adds items to one list. True: the list is different now.
  function mergeIn(kind, items) {
    const mine = get(kind);
    const r = applyItems(mergeItems(toItems(mine, metaOf(kind)), items), kind === 'pref' ? [] : mine, KINDS[kind].sort);
    setMeta(kind, r.meta);
    const list = kind === 'pref' ? r.list : KINDS[kind].clean(r.list);
    if (kind === 'folder') sendOpened(openedRings(r.list, list));
    if (same(list, mine)) return false;
    set(kind, list);
    return true;
  }
  // A second tab wrote: its lists and change times are in the store. The newest change of each item wins.
  // The settings of this phone have no change time: the store wins, except for mine (the user changed those here now).
  function mergeStored(mine = []) {
    if (!store.othersWrote()) return [];
    const m = { ...store.loadMeta(), ...store.loadMeta2() };
    for (const k of ALL) disk[k] = m[k] || {}; // the next write must not put older change times next to the lists of the other tab
    const p = cleanProfile(store.loadProfile(), owner());
    const pref = toPref(p, store.loadSettings());
    const here = cur.profile;
    cur.profile = { ...here, ...Object.fromEntries(PHONE_ONLY.filter((k) => !mine.includes(k)).map((k) => [k, p[k]])) };
    const moved = PHONE_ONLY.some((k) => !same(here[k], cur.profile[k]));
    return ALL.filter((k) => {
      const before = metaOf(k);
      const diff = mergeIn(k, toItems(k === 'pref' ? [pref] : store[KINDS[k].load](), m[k]));
      mark(k, before); // the other tab can close before it syncs, so this tab sends it too
      return diff || (k === 'pref' && moved);
    });
  }

  function absorb() {
    const kinds = mergeStored();
    if (kinds.length) onChange();
    return kinds.length > 0;
  }

  // A change by the user. Returns its Undo, which touches only the items of this change.
  function change(kind, apply) {
    const prev = get(kind);
    const before = metaOf(kind);
    const was = cur.profile;
    apply();
    const next = get(kind);
    setMeta(kind, stamp(prev, next, before, now()));
    mark(kind, before);
    persist([kind, ...mergeStored(PHONE_ONLY.filter((k) => !same(was[k], cur.profile[k])))], true);
    onChange();
    onLocal();
    return () => change(kind, () => set(kind, revert(get(kind), prev, next)));
  }

  return {
    cur,
    put: (kind, next) => change(kind, () => set(kind, next)),
    setProfile: (p) => change('pref', () => (cur.profile = cleanProfile(p, owner()))),
    setDefaults: (s) => change('pref', () => (cur.settings = cleanSettings(s))),
    // The account of this phone changed: the avatar color that follows from the account id, with no change time.
    newOwner() {
      absorb();
      if (cur.profile.colorSet) return;
      cur.profile = cleanProfile({ ...cur.profile, color: null }, owner());
      persist(['pref']);
      onChange();
    },
    absorb,
    // Every item of every kind with its change time (the full upload).
    body: () => Object.fromEntries(ALL.map((k) => [k, toItems(get(k), metaOf(k))])),
    changed: () => new Map(changed),
    // The answer of a sync. sent: changed() at the time of the request. healed: a wrong phone clock gave change times
    // that the server refused, or two bins were in each other. That is correct on the phone now, so sync again.
    applyAnswer(res, sent = new Map()) {
      const kinds = new Set(mergeStored());
      let healed = false;
      const open = rings;
      for (const k of ALL) {
        const before = metaOf(k);
        if (Number.isFinite(res.now)) setMeta(k, healTimes(before, res.now, res[k]));
        if (metaOf(k) !== before) {
          healed = true;
          mark(k, before);
        }
        if (mergeIn(k, res[k] || [])) kinds.add(k);
      }
      for (const [key, t] of sent) if (changed.get(key) === t) changed.delete(key);
      cur.meta = { ...cur.meta, last: now() };
      for (const k of ALL) if (!unsaved.has(k) && !kinds.has(k)) disk[k] = metaOf(k); // same data as on the phone
      persist([...kinds]);
      if (kinds.size) onChange();
      return { healed: healed || rings > open };
    },
    // The account is deleted: this phone keeps its lists, and the change times too. Without them, a jar that the user removed
    // comes back with the next account, and an older copy on their other phone wins. The next sync sends everything.
    forget() {
      absorb();
      cur.meta = { ...cur.meta, last: 0 };
      changed.clear();
      persist(ALL);
    },
  };
}
