// Change the dye shelf and the yarn shelf.
import { addJar, removeJar, setRole } from '../store.js';
import { removeYarn, upsertYarn, useSkeins, yarnTitle } from '../yarn.js';

// onForm: the page of one yarn is open.
export function createShelfActions({ cur, nav, go, setToast, tell, setShelf, setYarn, saving, keepYarn }, { onForm }) {
  function removeDye(d) {
    const undo = setShelf(removeJar(cur.current.shelf, d.id));
    setToast({ text: `Removed ${d.name}`, action: { label: 'Undo', run: undo } });
  }
  function addDye(d) {
    setShelf(addJar(cur.current.shelf, d));
    setToast({ text: `Added ${d.name} to your shelf`, ms: 2500 });
  }
  const setDyeRole = (id, role) => setShelf(setRole(cur.current.shelf, id, role));
  // Yarn shelf: save, delete with undo (the photo stays until the next start, so Undo keeps it), use skeins.
  // photo: a new photo, or null. The yarn has it only when the phone stored it; an old photo stays.
  async function saveYarn(y, photo) {
    if (saving.current) return;
    saving.current = true;
    try {
      const lost = photo && !(await keepYarn(y.id, photo));
      const old = cur.current.yarn.find((x) => x.id === y.id);
      setYarn(upsertYarn(cur.current.yarn, lost ? { ...y, photo: !!old && old.photo } : y));
      nav.done('#/shelf/yarn', { top: !old });
      const name = yarnTitle(y);
      tell({ text: `${old ? `Saved ${name}` : `Added ${name} to your yarn shelf`}${lost ? ', without its photo' : ''}`, ms: 2500 }, lost ? { id: y.id, name } : null, true);
    } finally {
      saving.current = false;
    }
  }
  const leftYarn = (id) => setToast({ text: 'That yarn is not saved yet.', action: { label: 'Go back', run: () => go('#/yarn/' + id) } });
  function deleteYarn(y) {
    const undo = setYarn(removeYarn(cur.current.yarn, y.id));
    if (onForm) nav.done('#/shelf/yarn');
    setToast({ text: `Removed ${yarnTitle(y)}`, action: { label: 'Undo', run: undo } });
  }
  function markDyed(id, skeins) {
    const before = cur.current.yarn;
    const y = before.find((x) => x.id === id);
    if (!y) return false;
    const undo = setYarn(useSkeins(before, id, skeins));
    const now = cur.current.yarn.find((x) => x.id === id);
    if (!now) return false; // removed in a second tab
    setToast({ text: `Dyed ${skeins} ${skeins === 1 ? 'skein' : 'skeins'} of ${yarnTitle(y)}. ${now.skeins} left.`, action: { label: 'Undo', run: undo } });
    return true;
  }
  return { removeDye, addDye, setDyeRole, saveYarn, leftYarn, deleteYarn, markDyed };
}
