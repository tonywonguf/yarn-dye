// Change the mix of a bin: add, replace, remove and move its colors, their shares, and its style.
import { addLink, binStyle, isMixed, mixOf, mixParts, moveLink, removeLink, replaceLink, setEntryDepth, setLinkShare } from '../binmix.js';
import { styleOf } from '../colorway.js';
import { setFolderStyle } from '../folders.js';
import { byId, copyEntryToBin, copyToBin, hexOf, solidCopy, sourceOf, viewOf } from '../owncolor.js';
import { addEntry, newId } from '../store.js';
import { copyMedia } from './crops.js';

export function createMixActions({ cur, go, setToast, setJournal, setFolders, media, work, saving, math, backupLater }, { setMixTarget }) {
  // Bin mix. Every change reads the bin again from cur.current, and Undo
  // works on the lists of now, by ids.
  const binById = (id) => cur.current.folders.find((f) => f.id === id) || null;
  const putFolder = (f) => setFolders(cur.current.folders.map((x) => (x.id === f.id ? f : x)));
  const linkedAnywhere = (entryId) => cur.current.folders.some((f) => mixOf(f).parts.some((p) => p.entryId === entryId));
  const sameMix = (a, b) => JSON.stringify(mixOf(a)) === JSON.stringify(mixOf(b));
  // choice: { kind: 'bin', entry } (already in the bin), { kind: 'color', color } or { kind: 'entry', entry }
  // (from outside: copied into the bin first). partId: replace that part, else add a new one.
  async function mixAdd(binId, choice, partId = null) {
    if (saving.current) return;
    saving.current = true;
    try {
      if (!binById(binId)) return setToast({ text: 'That bin is gone. Try again.', fail: true });
      let copy = null;
      if (choice.kind === 'color') {
        const color = byId(cur.current.colors, choice.color.id);
        if (!color || color.gone) return;
        const src = sourceOf(cur.current.journal, color);
        const id = newId('c');
        const base = src ? null : { mix: (await math()).mixOfHex(hexOf(color), work, cur.current.shelf), conf: null, settings: work };
        const flags = src ? await copyMedia(media, src.id, id) : {};
        copy = { ...solidCopy(copyToBin(src, color, binId, { id, base })), ...flags };
      } else if (choice.kind === 'entry') {
        const id = newId('c');
        copy = { ...copyEntryToBin(choice.entry, binId, { id }), ...(await copyMedia(media, choice.entry.id, id)) };
      }
      const bin = binById(binId);
      if (!bin || !isMixed(bin)) return setToast({ text: !bin ? 'That bin is gone. Try again.' : `${bin.name} is solid now. Pick a style first.`, fail: true });
      const entry = copy || cur.current.journal.find((e) => e.id === choice.entry.id);
      const pid = partId || newId('m');
      const next = partId ? replaceLink(bin, partId, entry) : addLink(bin, entry, pid);
      if (next === bin) return setToast({ text: mixOf(bin).parts.length >= 8 && !partId ? 'A mix has room for 8 colors.' : 'That color is already in the mix.', fail: true });
      if (copy) setJournal(addEntry(cur.current.journal, copy));
      putFolder(next);
      const name = viewOf(entry, cur.current.colors).name || 'the color';
      const old = partId && mixOf(bin).parts.find((p) => p.id === partId);
      setToast({
        text: partId ? `Replaced with ${name}` : copy ? `Copied ${name} into ${bin.name} and added it to the mix` : `Added ${name} to the mix`,
        action: {
          label: 'Undo',
          run: () => {
            const f = binById(binId);
            if (f) {
              const cur2 = mixOf(f).parts;
              const back = sameMix(f, next) ? bin : partId ? { ...f, mix: { parts: cur2.map((p) => (p.id === partId && old ? old : p)) } } : removeLink(f, pid);
              if (back !== f) putFolder(back);
            }
            if (copy && !linkedAnywhere(copy.id)) setJournal(cur.current.journal.filter((e) => e.id !== copy.id));
          },
        },
      });
      if (copy && copy.photoId) backupLater();
    } finally {
      saving.current = false;
    }
  }
  return {
    add: (binId, choice) => mixAdd(binId, choice),
    replace: (binId, partId, choice) => mixAdd(binId, choice, partId),
    remove: (binId, partId) => {
      const bin = binById(binId);
      const next = bin && removeLink(bin, partId);
      if (!bin || next === bin) return;
      const p = mixParts(bin, cur.current.journal).find((x) => x.id === partId);
      putFolder(next);
      setToast({ text: `Removed ${(p && p.entry && viewOf(p.entry, cur.current.colors).name) || 'the color'} from the mix`, action: { label: 'Undo', run: () => { const f = binById(binId); if (f && sameMix(f, next)) putFolder({ ...f, mix: bin.mix }); } } });
    },
    move: (binId, partId, to) => {
      const bin = binById(binId);
      const next = bin && moveLink(bin, partId, to);
      if (bin && next !== bin) putFolder(next);
    },
    share: (binId, partId, v) => {
      const bin = binById(binId);
      const next = bin && setLinkShare(bin, partId, v);
      if (bin && next !== bin) putFolder(next);
    },
    depth: (entryId, dos) => setJournal(cur.current.journal.map((e) => (e.id === entryId ? setEntryDepth(e, dos) : e))),
    sample: (binId) => {
      setMixTarget({ binId });
      go('#/camera');
    },
    setStyle: (binId, style) => {
      const bin = binById(binId);
      if (!bin) return;
      const next = setFolderStyle(cur.current.folders, binId, style);
      if (next === cur.current.folders) return;
      setFolders(next);
      const hid = style === 'solid' && isMixed(bin) && mixOf(bin).parts.length > 0;
      setToast({ text: hid ? 'Solid now. The mix is hidden, and it is kept.' : `${bin.name} is ${styleOf(style).name} now`, action: { label: 'Undo', run: () => { const f = binById(binId); if (f) putFolder({ ...f, style: binStyle(bin) }); } } });
    },
  };
}
