// Change the bins of the journal: make, rename, move and unpack.
import { mixOf } from '../binmix.js';
import { addFolder, deleteFolder, moveFolder, renameFolder, restoreFolder } from '../folders.js';
import { newId } from '../store.js';

export function createBinActions({ cur, go, setToast, setJournal, setFolders }) {
  return {
    // Returns the new bin id, or null when the bin could not be made (parent gone, too deep).
    addFolder: (name, parent, style = null) => {
      const id = newId('f');
      const before = cur.current.folders;
      const next = addFolder(before, name, parent, id, style);
      if (next === before) {
        setToast({ text: 'That bin could not be made here.', fail: true });
        return null;
      }
      setFolders(next);
      setToast({ text: 'New bin made', ms: 2000 });
      if (style && style !== 'solid') go(`#/journal?f=${encodeURIComponent(id)}`);
      return id;
    },
    renameFolder: (id, name) => setFolders(renameFolder(cur.current.folders, id, name)),
    moveFolder: (id, to) => {
      const before = cur.current.folders;
      const next = moveFolder(before, id, to);
      if (next === before) return setToast({ text: 'A bin cannot go inside itself or nest deeper than 6.', fail: true });
      setFolders(next);
      const was = (before.find((f) => f.id === id) || {}).parent ?? null;
      setToast({ text: 'Bin moved', action: { label: 'Undo', run: () => setFolders(moveFolder(cur.current.folders, id, cur.current.folders.some((f) => f.id === was) ? was : null)) } });
    },
    deleteFolder: (id) => {
      const b = { folders: cur.current.folders, entries: cur.current.journal };
      const gone = b.folders.find((f) => f.id === id);
      const n = gone ? mixOf(gone).parts.length : 0;
      const r = deleteFolder(b.folders, b.entries, id);
      setFolders(r.folders);
      setJournal(r.entries);
      setToast({
        text: n ? `Bin unpacked. Its colors moved up, and its mix of ${n} ${n === 1 ? 'color' : 'colors'} went away.` : 'Bin unpacked. Its colors moved up.',
        action: {
          label: 'Undo',
          run: () => {
            const back = restoreFolder({ folders: cur.current.folders, entries: cur.current.journal }, b, id);
            if (!back) return;
            setFolders(back.folders);
            setJournal(back.entries);
          },
        },
      });
    },
  };
}
