// The dye settings of the open recipe card (yarn grams, depth, rounding, and jars: their pick of a mix, src/pick.js). They start from their defaults, or from what the card was saved with.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { keptEntry } from '../kept.js';
import { heldPick, pickOfEntry } from '../pick.js';
import { openSettings, withRecipe } from '../recipe-target.js';

export function useWork({ route, journal, cur, color }) {
  // Defaults from the profile; the recipe card works on its own copy (work).
  const [work, setWork] = useState(cur.current.settings);
  // A journal entry opens with the settings it was saved with (src/recipe-target.js).
  // Before the paint, so the card never shows the grams of the card before.
  const openEntry = route.name === 'recipe' ? route.params.get('j') : null;
  useLayoutEffect(() => {
    setWork(openSettings(openEntry && journal.find((x) => x.id === openEntry), cur.current));
  }, [openEntry]);
  // A recipe card from the page of a color starts from their defaults on that yarn base.
  const openColor = route.name === 'recipe' && !openEntry ? route.params.get('c') : null;
  const openBase = openColor ? route.params.get('y') : null;
  useLayoutEffect(() => {
    if (!openColor) return;
    const y = openBase && cur.current.yarn.find((x) => x.id === openBase);
    const w = withRecipe(y ? { ...cur.current.settings, yarnId: y.id, skeins: 1, yarnG: y.g || cur.current.settings.yarnG } : cur.current.settings, openColor, cur.current.recipes);
    setWork({ ...w, jars: heldPick(history.state) || undefined });
  }, [openColor, openBase]);
  // Any other card (a sample, a link) has no entry in its address. Its pick is in the history entry after a reload, in
  // the work after a look at the camera, or with the color when it is in the journal already.
  const openHex = route.name === 'recipe' && !openEntry && !openColor ? route.arg : null;
  const lastHex = useRef(null);
  useLayoutEffect(() => {
    if (!openHex) return;
    const same = lastHex.current === openHex;
    lastHex.current = openHex;
    // A pick that saved itself opens with what the user saved, also after a look at another screen and after a reload.
    const e = keptEntry(color, `#${openHex.toUpperCase()}`, cur.current.journal, history.state);
    if (e) return setWork(openSettings(e, cur.current));
    setWork((w) => ({ ...w, jars: heldPick(history.state) || (same && w.jars) || pickOfEntry(journal.find((e) => e.hex === `#${openHex.toUpperCase()}`)) || undefined }));
  }, [openHex]);
  // The recipe card and the camera share the grams and the depth of one color. Every other screen uses their defaults:
  // the grams of a bin mix must not depend on the recipe card that was open before.
  const onCard = route.name === 'recipe' || route.name === 'camera';
  useLayoutEffect(() => {
    if (!onCard) setWork(cur.current.settings);
  }, [onCard]);
  // A new sample starts from their defaults. A sample that the user links or names stays the same sample (of).
  const sample = color && (color.of || color);
  useLayoutEffect(() => {
    if (sample) setWork(cur.current.settings);
  }, [sample]);
  return [work, setWork];
}
