// The recipe card of a photo pick saves itself, one time for each pick, and its entry follows what the user changes on the
// card. Only their own change goes into the entry: the settings also change when the user comes back
// from another screen, and that must never write over what the user saved.
import { useEffect, useRef, useState } from 'preact/hooks';
import { holdKept, keptEntry, pickState, savesItself } from '../kept.js';

// setWork: the settings of the card. onFollow(id, settings): writes them into the entry.
export function useSelfSave({ color, entryId, journal, setWork, onFollow }) {
  const photo = savesItself(color, entryId);
  const entry = entryId ? null : keptEntry(color, color.hex, journal, history.state);
  // What the user changed while the photo was still on its way into the store.
  const early = useRef(null);
  const setSettings = (next) => {
    setWork(next);
    if (entry) onFollow(entry.id, next);
    else early.current = next;
  };
  const [, draw] = useState(0);
  // save: gives a promise. It runs one time, when the card opens.
  const useSave = (save) =>
    useEffect(() => {
      if (!photo) return undefined;
      let here = true;
      save().finally(() => {
        const { id } = pickState(color) || {};
        if (id && early.current) onFollow(id, early.current);
        early.current = null;
        if (!here) return;
        if (id) history.replaceState(holdKept(history.state, id), '');
        draw((n) => n + 1);
      });
      return () => (here = false);
    }, []);
  const state = photo ? pickState(color) : entry && { id: entry.id, done: true };
  return { photo, entry, state, setSettings, useSave };
}
