// Save a sample: to the journal, to the mix of a bin, or as a batch of one of their colors.
import { makeBatch, newBatchId, usedFor } from '../batch.js';
import { addLink, isMixed, setEntryDepth } from '../binmix.js';
import { migrateEntry } from '../colorway.js';
import { addFolder } from '../folders.js';
import { corrected, endPick, pickState, startPick } from '../kept.js';
import { byId, copyEntryToBin, endLink, firstPartId, labOfHex, setLink } from '../owncolor.js';
import { addEntry, newId, removeEntry } from '../store.js';
import { screenChange } from '../vt.js';
import { yarnTitle } from '../yarn.js';
import { copyMedia } from './crops.js';

const NO_PHOTO = ', without its photo';
// When the Home Screen tip comes. After a card saved itself, its Undo has its full time first.
const TIP_MS = 2600;
const TIP_AFTER_UNDO_MS = 6500;
// The style of a new colorway. The user changes it in the bin options.
const COLORWAY_STYLE = 'variegated';
const SAVE_WAIT_MS = 50;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone;

// color: the sample on the camera. recipeColor: the color of the open card. mixTarget: the bin that waits for a sample.
export function createSaves(app, { route, color, setColor, recipeColor, mixTarget, setMixTarget }) {
  const { cur, nav, go, setToast, tell, setJournal, setFolders, setBatches, media, work, saving, keepPhoto, math, backupLater, loadUi, setUi } = app;
  // The card of a photo saves itself. One time for each pick, also after Undo, and after a
  // failure the card has its save button.
  async function keepPick(r, linkTo = null) {
    if (!recipeColor || recipeColor.source !== 'photo' || pickState(recipeColor)) return;
    const state = startPick(recipeColor);
    try {
      // The card before this one can still wait for its photo.
      while (saving.current) await new Promise((ok) => setTimeout(ok, SAVE_WAIT_MS));
      await save(r, linkTo, state);
      endPick(recipeColor, cur.current.journal.find((e) => e.id === state.id));
    } finally {
      state.done = true;
    }
  }
  // True: it is in the journal. auto: the state of a card that saves itself; its message has Undo.
  async function save(r, linkTo = null, auto = null) {
    if (saving.current) return false;
    saving.current = true;
    try {
      // Read the route and the mix target before any await.
      const target = mixTarget.current;
      const here = (target && target.binId) || route.params.get('f');
      const id = newId('c');
      const { entry, extra, lost, own } = await sample(r, id, linkTo, here);
      const bare = lost ? NO_PHOTO : '';
      // The same spot with the light corrected takes the place of the first one. Its Undo leaves none of the two.
      const old = auto && corrected(recipeColor, cur.current.journal);
      const back = setJournal(addEntry(old ? removeEntry(cur.current.journal, old.id) : cur.current.journal, entry));
      const undos = [old ? () => setJournal(removeEntry(cur.current.journal, id)) : back];
      // The card of this pick follows this entry, also after an Undo and a save by hand.
      const state = auto || pickState(recipeColor);
      if (state) state.id = id;
      const undo = { label: 'Undo', run: () => undos.forEach((f) => f()) };
      const name = own ? own.name : entry.name;
      if (target) {
        setMixTarget(null);
        const bin = cur.current.folders.find((f) => f.id === target.binId);
        const next = bin && isMixed(bin) ? addLink(bin, entry, newId('m')) : bin;
        if (bin && next !== bin) undos.unshift(setFolders(cur.current.folders.map((f) => (f.id === bin.id ? next : f))));
        const why = !bin ? 'That bin is gone, so it is in the journal.' : !isMixed(bin) ? `${bin.name} is solid now, so it is not in a mix.` : next === bin ? `The mix of ${bin.name} is full.` : '';
        tell({ text: (why || `Saved ${name} to the mix of ${bin.name}`) + bare, action: auto ? undo : bin ? { label: 'Open', run: () => go(`#/journal?f=${encodeURIComponent(bin.id)}`) } : undefined }, lost, true);
        go(bin ? `#/journal?f=${encodeURIComponent(bin.id)}` : '#/journal', true);
      } else if (auto) {
        tell({ text: `Saved${bare}`, action: undo, onCard: auto }, lost);
      } else {
        tell(
          own
            ? { text: `Saved ${name} to your journal${bare}`, action: { label: 'Not this color', run: () => setJournal(cur.current.journal.map((x) => (x.id === id ? endLink(x, firstPartId(x)) : x))) } }
            : { text: `Saved ${name} to your journal${bare}`, action: { label: 'Open', run: () => go('#/journal') } },
          lost,
        );
      }
      firstSaveCare(!!extra.photoId, auto ? TIP_AFTER_UNDO_MS : TIP_MS);
      if (extra.photoId) backupLater();
      return true;
    } finally {
      saving.current = false;
    }
  }
  // The journal entry of the open sample. here: the bin of the address or of the mix. lost: its photo is not stored.
  async function sample(r, id, linkTo, here) {
    const extra = recipeColor.ref ? await keepPhoto(recipeColor.ref, id) : {};
    const binNow = here && cur.current.folders.find((f) => f.id === here);
    let entry = migrateEntry({ id, hex: recipeColor.hex, name: r.name.name, mix: (await math()).mixSummary(r), conf: recipeColor.conf || null, settings: work, folderId: binNow ? here : null, note: '', ...extra });
    // Color: a pick the user named, a sure match, or a match the user confirmed with the chip.
    const own = linkTo && byId(cur.current.colors, linkTo);
    if (own) entry = setLink(entry, firstPartId(entry), own.id, entry.hex);
    const lost = recipeColor.ref && !extra.photoId ? { id, name: own ? own.name : entry.name, hex: entry.hex } : null;
    return { entry, extra, lost, own };
  }
  // "Make a colorway" on the recipe card: a new bin with a dye style, whose first
  // color of the mix is this one. saved: the journal entry of the card, or null for a fresh sample.
  async function saveColorway(r, name, linkTo = null, saved = null) {
    if (saving.current) return;
    saving.current = true;
    try {
      const binId = newId('f');
      const id = newId('c');
      let entry;
      let photo;
      let lost = null;
      if (saved) {
        const flags = await copyMedia(media, saved.id, id);
        // The numbers and the mix of the open card: the user can have changed them after the save.
        entry = setEntryDepth({ ...copyEntryToBin(saved, binId, { id }), settings: work, ...flags }, work.dosPct);
        photo = !!saved.photoId;
      } else {
        const made = await sample(r, id, linkTo, null);
        entry = { ...made.entry, folderId: binId };
        photo = !!made.extra.photoId;
        lost = made.lost;
      }
      // The lists of now: a sync can change them while the photo is kept.
      const bin = addFolder(cur.current.folders, name, null, binId, COLORWAY_STYLE).find((f) => f.id === binId);
      setFolders([...cur.current.folders, addLink(bin, entry, newId('m'))]);
      // An entry that the card saved by itself goes into the bin. It does not stay in the journal as a second one.
      const state = pickState(recipeColor);
      const loose = saved && state && state.id === saved.id && !saved.folderId;
      const back = setJournal(addEntry(loose ? removeEntry(cur.current.journal, saved.id) : cur.current.journal, entry));
      if (loose) state.id = id;
      const undo = () => {
        back();
        if (loose) state.id = saved.id;
        setFolders(cur.current.folders.filter((f) => f.id !== binId));
        go('#/journal', true);
      };
      tell({ text: `Made the colorway ${bin.name}. Add its other colors here.`, action: { label: 'Undo', run: undo } }, lost, true);
      go(`#/journal?f=${encodeURIComponent(binId)}`);
      if (!saved) firstSaveCare(photo);
      if (photo) backupLater();
    } finally {
      saving.current = false;
    }
  }
  // Ask the browser to keep the journal, once. On iPhone, Safari keeps it best as a Home Screen app.
  function firstSaveCare(withPhoto, after = TIP_MS) {
    const u = loadUi();
    if (!u.persistAsked && navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
      setUi({ ...u, persistAsked: true });
    }
    const u2 = loadUi();
    if (withPhoto && isIOS() && !u2.homeTip) {
      setUi({ ...u2, homeTip: true });
      setTimeout(() => setToast({ tip: true, text: 'Tip: tap Share, then “Add to Home Screen”. Safari then keeps your photos safe.', ms: 9000 }), after);
    }
  }
  async function saveBatch({ color: batchColor, baseKey: batchBase, yarn: batchYarn }) {
    if (saving.current || !color || !batchColor) return;
    saving.current = true;
    try {
      const id = newBatchId();
      const extra = color.ref ? await keepPhoto(color.ref, id, { batch: true }) : {};
      const b = makeBatch({
        id,
        color: batchColor,
        baseKey: batchBase,
        base: batchYarn ? yarnTitle(batchYarn) : '',
        lab: labOfHex(color.hex),
        conf: (color.conf && color.conf.level) || 'typed',
        media: extra,
        used: usedFor(batchColor, batchBase, cur.current.recipes, cur.current.settings, batchYarn && batchYarn.g),
      });
      if (!b) return;
      setBatches([b, ...cur.current.batches]);
      const there = screenChange();
      nav.done(`#/color/${batchColor.id}`);
      const lost = color.ref && !extra.photoId;
      tell({ text: `Saved lot ${b.lot} of ${batchColor.name}${lost ? NO_PHOTO : ''}`, ms: 3000 }, lost ? { id, name: `Lot ${b.lot} of ${batchColor.name}`, hex: color.hex } : null, true);
      if (extra.photoId) backupLater();
      // The camera keeps the sample until the other screen is there: without it, the page got short for one frame.
      await there;
      setColor(null);
    } finally {
      saving.current = false;
    }
  }
  return { save, keepPick, saveBatch, saveColorway };
}
