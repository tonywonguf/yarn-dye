// The crops (thumb and card) of one entry, copied for a new entry. The flags say what is on this phone.
// A crop that fails goes to the error log. The user sees no message: the full photo is there for both entries.
import { saveFailed } from '../store.js';

export async function copyMedia(media, fromId, toId) {
  const flags = {};
  const failed = (e) => void saveFailed('crop copy', e);
  for (const [kind, flag] of [['thumb', 'hasThumb'], ['card', 'hasCard']]) {
    const r = await media.get(kind + ':' + fromId).catch(failed);
    flags[flag] = !!(r && r.blob && (await media.put(kind + ':' + toId, r.blob).then(() => true, failed)));
  }
  return flags;
}
