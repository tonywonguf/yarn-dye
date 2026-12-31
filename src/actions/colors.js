// Change their named colors: name, link, target, note, kept recipes, batches, and copies into a bin.
import { removeBatch as dropBatch } from '../batch.js';
import { colorwayOf } from '../colorway.js';
import { addIntoNewBin } from '../folders.js';
import { addColor, byId, copyToBin, firstPartId, hexOf, labOfHex, removeColor, renameColor, restoreColor, setAnchor, setLink, setNote as setColorNote, setTol as setColorTol, sourceOf, viewOf } from '../owncolor.js';
import { depthFits, keepRecipe } from '../recipes.js';
import { addEntry, newId } from '../store.js';
import { copyMedia } from './crops.js';

// setNaming opens the name sheet (src/ui/naming-sheet.jsx).
export function createColorActions({ cur, setToast, setColors, setJournal, setFolders, setRecipes, setBatches, media, work, saving, math, backupLater }, { setNaming }) {
  // Named colors.
  function nameColor(n, name) {
    const r = addColor(cur.current.colors, { name, lab: n.lab, hex: n.hex, conf: n.conf });
    if (!r.color) return null;
    setColors(r.colors);
    if (n.entryId) linkEntry(n.entryId, r.color, n.partId);
    if (n.onNamed) n.onNamed(r.color);
    setToast({ text: `Named ${r.color.name}. The app now knows it.`, ms: 3000 });
    return r.color;
  }
  function linkEntry(entryId, c, partId) {
    setJournal(cur.current.journal.map((e) => (e.id === entryId ? setLink(e, partId || firstPartId(e), c.id, colorwayOf(e).parts.find((p) => p.id === (partId || firstPartId(e))).hex) : e)));
  }
  // Name the color of a journal entry: a linked solid renames its color, a solid with no link names it,
  // a multi-color entry gets its own name (entry.name, own: true).
  function nameEntry(entry) {
    const v = viewOf(entry, cur.current.colors);
    const cw = colorwayOf(entry);
    if (v.color) return setNaming({ rename: v.color });
    if (cw.parts.length > 1) return setNaming({ entryName: entry });
    const lab = labOfHex(cw.parts[0].hex);
    setNaming({ lab, hex: cw.parts[0].hex, conf: (entry.conf && entry.conf.level) || 'typed', entryId: entry.id, partId: cw.parts[0].id });
  }
  // Add to bin: a NEW entry linked to the color goes into the bin. The crops
  // are copied first, so the flags say what is on this phone. Undo removes only what this add made.
  async function addColorToBin(colorId, to, name) {
    if (saving.current) return;
    saving.current = true;
    try {
      const color = byId(cur.current.colors, colorId);
      if (!color || color.gone) return;
      const src = sourceOf(cur.current.journal, color);
      const id = newId('c');
      let base = null;
      if (!src) base = { mix: (await math()).mixOfHex(hexOf(color), work, cur.current.shelf), conf: null, settings: work };
      const flags = src ? await copyMedia(media, src.id, id) : {};
      const make = (bin) => ({ ...copyToBin(src, color, bin, { id, base }), ...(src ? flags : {}) });
      let binId = to;
      let made = null;
      if (name != null) {
        const r = addIntoNewBin(cur.current.folders, cur.current.journal, make, name, newId('f'));
        if (!r) return setToast({ text: 'That bin could not be made here.', fail: true });
        made = r.bin;
        binId = r.bin.id;
        setFolders(r.folders);
        setJournal(r.entries);
      } else {
        if (!cur.current.folders.some((f) => f.id === to)) return setToast({ text: 'That bin is gone. Try again.', fail: true });
        setJournal(addEntry(cur.current.journal, make(to)));
      }
      const bin = made || cur.current.folders.find((f) => f.id === binId);
      setToast({
        text: `Added ${color.name} to ${bin ? bin.name : 'the bin'}`,
        action: {
          label: 'Undo',
          run: () => {
            setJournal(cur.current.journal.filter((e) => e.id !== id));
            if (made) setFolders(cur.current.folders.filter((f) => f.id !== made.id));
          },
        },
      });
      if (src && src.photoId) backupLater();
    } finally {
      saving.current = false;
    }
  }
  return {
    nameColor,
    nameEntry,
    linkEntry,
    rename: (id, name) => setColors(renameColor(cur.current.colors, id, name)),
    setTol: (id, tol) => setColors(setColorTol(cur.current.colors, id, tol)),
    setNote: (id, note) => setColors(setColorNote(cur.current.colors, id, note)),
    restore: (id) => setColors(restoreColor(cur.current.colors, id)),
    addToBin: (id, to) => addColorToBin(id, to, null),
    addToNewBin: (id, name) => addColorToBin(id, null, name),
    keepRecipe: (x) => {
      if (!depthFits(x.dos)) return setToast({ text: 'Not kept. The depth of a kept recipe is from 0.01% to 20%.', fail: true });
      const c = byId(cur.current.colors, x.colorId);
      const undo = setRecipes(keepRecipe(cur.current.recipes, x));
      setToast({ text: `Kept the ${c ? c.name : ''} recipe for ${x.base}`.replace('  ', ' '), action: { label: 'Undo', run: undo } });
    },
    // Batches: the anchor moves to the batch, old batches keep their own target.
    makeTarget: (id, b) => {
      const c = byId(cur.current.colors, id);
      const undo = setColors(setAnchor(cur.current.colors, id, b.lab, b.conf));
      setToast({ text: `The target of ${c ? c.name : 'this color'} is now lot ${b.lot}`, action: { label: 'Undo', run: undo } });
    },
    removeBatch: (b) => {
      const undo = setBatches(dropBatch(cur.current.batches, b.id));
      setToast({ text: `Removed lot ${b.lot}`, action: { label: 'Undo', run: undo } });
    },
    copyLabel: (text) => {
      const done = () => setToast({ text: 'Copied the label', ms: 2000 });
      const fail = () => setToast({ text: 'Could not copy. Press and hold the label to copy it.', fail: true });
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
      else fail();
    },
    remove: (id) => {
      const c = byId(cur.current.colors, id);
      setColors(removeColor(cur.current.colors, id));
      setToast({ text: `Removed ${c ? c.name : 'the color'}`, action: { label: 'Undo', run: () => setColors(restoreColor(cur.current.colors, id)) } });
    },
  };
}
