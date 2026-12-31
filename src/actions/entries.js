// Change one entry of the journal: remove it, move it to a bin, write its note, its name or its mix.
import { moveEntry, moveIntoNewBin } from '../folders.js';
import { setEntryDepth } from '../binmix.js';
import { endLink, firstPartId } from '../owncolor.js';
import { cleanPick, pickOfEntry, withPick } from '../pick.js';
import { newId, removeEntry } from '../store.js';

// entryId: the entry on the open recipe card, or null.
export function createEntryActions({ cur, go, setToast, setJournal, setFolders, work }, { entryId }) {
  function del(id, stay = false) {
    const e = cur.current.journal.find((x) => x.id === id);
    const bin = e && e.folderId && cur.current.folders.some((f) => f.id === e.folderId) ? e.folderId : null;
    const undo = setJournal(removeEntry(cur.current.journal, id));
    setToast({ text: 'Removed from journal', action: { label: 'Undo', run: undo } });
    if (entryId && !stay) go(bin ? `#/journal?f=${encodeURIComponent(bin)}` : '#/journal', true); // back does not open the removed color
  }
  function moveTo(id, to) {
    const undo = setJournal(moveEntry(cur.current.journal, id, to));
    const f = to && cur.current.folders.find((x) => x.id === to);
    setToast({ text: `Moved to ${f ? f.name : 'the journal'}`, action: { label: 'Undo', run: undo } });
  }
  // "New bin" in the move sheet: make the bin and move the color in one step, one Undo for both.
  function moveToNew(id, name) {
    const r = moveIntoNewBin(cur.current.folders, cur.current.journal, id, name, newId('f'));
    if (!r) return setToast({ text: 'That bin could not be made here.', fail: true });
    const undo = [setFolders(r.folders), setJournal(r.entries)];
    setToast({
      text: `Moved to the new bin ${r.bin.name}`,
      action: {
        label: 'Undo',
        run: () => undo.forEach((f) => f()),
      },
    });
  }
  const setNote = (id, note) => setJournal(cur.current.journal.map((e) => (e.id === id ? { ...e, note: String(note).slice(0, 500) } : e)));
  const setName = (id, name) => setJournal(cur.current.journal.map((e) => (e.id === id ? { ...e, name, own: true } : e)));
  // pick: the mix (src/pick.js), or null for the best match.
  const setMix = (id, pick) => setJournal(cur.current.journal.map((e) => (e.id === id ? withPick(e, pick, work) : e)));
  // A card that saved itself was saved before the user set their yarn and depth, so its entry follows the card. A mix that the
  // entry has goes its own way (setMix).
  function follow(id, settings) {
    const e = cur.current.journal.find((x) => x.id === id);
    if (!e) return;
    const { jars, ...rest } = settings;
    const mix = pickOfEntry(e) || cleanPick(jars);
    const next = { ...setEntryDepth(e, rest.dosPct), settings: mix ? { ...rest, jars: mix } : rest };
    if (JSON.stringify(next) !== JSON.stringify(e)) setJournal(cur.current.journal.map((x) => (x.id === id ? next : x)));
  }
  // "Not this color": the entry is not linked to their color.
  const unlink = (id) => setJournal(cur.current.journal.map((x) => (x.id === id ? endLink(x, firstPartId(x)) : x)));
  return { del, moveTo, moveToNew, setNote, setName, setMix, follow, unlink };
}
