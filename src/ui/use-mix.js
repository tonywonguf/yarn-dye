// The mix of the open recipe card (src/pick.js): what the user picked here, else the mix of their kept recipe, else the best match.
import { holdPick } from '../pick.js';

// kept: the mix of their recipe for the yarn base, or null. saved: the journal entry of the card, or null. onMix(id, pick) saves it there.
// Gives the pick in use (null: the best match) and choose(pick, best), which changes and saves it. best: the pick is the best match now.
export function useMix({ settings, setSettings, kept, saved, entryId, onMix }) {
  const choose = (ids, best = false) => {
    // The best match is no pick, so it follows the shelf. Only over a kept recipe with another mix it has to be said.
    const pick = best && !kept ? null : ids;
    setSettings({ ...settings, jars: pick || undefined });
    if (saved) onMix(saved.id, pick);
    // A card that the journal does not open: a reload finds the pick in the history entry.
    if (!entryId) history.replaceState(holdPick(history.state, pick), '');
  };
  return [settings.jars || kept || null, choose];
}
