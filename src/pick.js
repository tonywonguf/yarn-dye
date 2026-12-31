// The mix that the user picked for a color: the id of the dye for each role, for example
// { cyan: 'Jacquard 624', black: 'Dharma 476' }. No pick (null): the best match of src/mix.js.
// It is the optional field `jars` in the settings of a journal entry and in their recipe for a yarn base. Older
// versions of the app keep the field and show the best match.
import { ROLES } from './recipe.js';

const ID_MAX = 80;

// Only known roles with an id. Null when nothing is left.
export function cleanPick(v) {
  const out = {};
  if (v && typeof v === 'object') for (const role of ROLES) if (typeof v[role] === 'string' && v[role] && v[role].length <= ID_MAX) out[role] = v[role];
  return Object.keys(out).length ? out : null;
}
export const samePick = (a, b) => JSON.stringify(cleanPick(a)) === JSON.stringify(cleanPick(b));

// The ids of a list of jars.
export const pickOfJars = (jars) => cleanPick(Object.fromEntries(jars.map((j) => [j.role, j.id])));
export const pickOfEntry = (entry) => cleanPick(entry && entry.settings && entry.settings.jars);

// The entry with this pick, or with none. settings: for an entry that has no settings of its own.
export function withPick(entry, pick, settings = {}) {
  const jars = cleanPick(pick);
  if (!jars && !pickOfEntry(entry)) return entry;
  const { jars: old, ...rest } = entry.settings || settings;
  return { ...entry, settings: jars ? { ...rest, jars } : rest };
}

// A color that is not in the journal has its pick in the state of the history entry (as src/navlog.js), so a reload keeps it.
export const heldPick = (state) => cleanPick(state && state.jars);
export const holdPick = (state, pick) => ({ ...(state && typeof state === 'object' ? state : {}), jars: cleanPick(pick) });
