// The photo picks that a recipe card saved by itself, and the journal entry of each one.
// A pick (a sample that the user links or names stays the same pick) -> { id, done }. id: its entry. done: the save ended.
const kept = new WeakMap();
// The last one of each photo: the canvas -> { state, hex, tap, text }. text: the entry as it was saved.
const photos = new WeakMap();

const pickOf = (color) => color.of || color;
const canvasOf = (color) => (color.ref && color.ref.canvas) || null;
const photoOf = (color) => (canvasOf(color) && photos.get(canvasOf(color))) || null;

// The card of a new pick from a photo saves itself. The card of a journal entry does not.
export const savesItself = (color, entryId) => !!color && color.source === 'photo' && !entryId;

// The same color again in the same photo is the same pick, so it makes no second entry.
export function pickState(color) {
  if (!color) return null;
  const p = photoOf(color);
  return kept.get(pickOf(color)) || (p && p.hex === color.hex ? p.state : null);
}
export function startPick(color) {
  const state = { id: null, done: false };
  kept.set(pickOf(color), state);
  return state;
}
// After the save. entry: as it is in the journal.
export function endPick(color, entry) {
  if (entry && canvasOf(color)) photos.set(canvasOf(color), { state: pickState(color), hex: color.hex, tap: { ...color.ref.tap }, text: JSON.stringify(entry) });
}
// The entry that this pick takes the place of: the same spot of the same photo with another light (the user tapped the white
// card after the save), and the user changed nothing in it. Null when there is none.
export function corrected(color, journal) {
  const p = photoOf(color);
  const tap = color.ref && color.ref.tap;
  if (!p || !tap || p.tap.x !== tap.x || p.tap.y !== tap.y) return null;
  const e = journal.find((x) => x.id === p.state.id);
  return e && JSON.stringify(e) === p.text ? e : null;
}

// The entry of the open card. state: of the history entry, so a reload finds it (as heldPick in src/pick.js).
export function keptEntry(color, hex, journal, state = null) {
  const own = color && color.hex === hex ? pickState(color) : null;
  const id = own ? own.id : state && state.kept;
  return (id && journal.find((e) => e.id === id && e.hex === hex)) || null;
}
export const holdKept = (state, id) => ({ ...(state && typeof state === 'object' ? state : {}), kept: id });
