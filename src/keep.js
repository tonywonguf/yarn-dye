// Photos that the phone did not store. They wait in memory until the phone stores them or
// the app closes. No DOM and no Preact here: src/ui/photo-sheet.jsx shows them, src/ui/services.js makes the one keeper.
//
//   keepPhoto(ref, id, { batch })  stores the photo and the crops of a new color or batch, and gives the fields for it
//   keepYarn(id, blob)             true when the photo of a yarn is stored
//   waiting(id)                    { full } for a photo that is not stored (full: no more room), else null
//   any()                          true while a photo waits
//   again(id)                      tries it one more time, then the others. True: it is stored
//   fileOf(id, name)               the photo as a file, for the share sheet or a download
//   onStored(fn), onChange(fn)     fn(id, kind, fields) for a waiting photo that is stored now; fn() for each change
import { blobOf, norm } from './photo.js';
import { track } from './update.js';

const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'color';
const EXT = { 'image/webp': 'webp', 'image/png': 'png' };

// Each file fails alone: a crop that is not stored does not take the photo away. error: of the photo. lost: of a crop.
async function storeFiles(media, files, id, batch) {
  const fields = { photoId: files.photoId || null, ...files.spot, hasThumb: false, hasCard: false };
  let error = null;
  let lost = null;
  if (!files.photoId)
    try {
      fields.photoId = await media[batch ? 'putBatchPhoto' : 'putPhoto'](blobOf(files.photo));
      files.done(fields.photoId);
    } catch (e) {
      error = e;
      // A crop is small, so it can have room. After another error the store does not answer.
      if (e.name !== 'QuotaExceededError') return { fields, error, lost };
    }
  for (const [kind, flag] of [['thumb', 'hasThumb'], ['card', 'hasCard']])
    if (files[kind])
      await media[batch ? 'putBatchCrop' : 'putCrop'](id, kind, blobOf(files[kind])).then(
        () => (fields[flag] = true),
        (e) => (lost = e),
      );
  return { fields, error, lost };
}

// For the error log. e: the answer of navigator.storage.estimate().
export const roomText = (e) => (e && e.quota ? `free ${Math.round((e.quota - e.usage) / 1e6)} MB` : 'free space not known');

// capture: () => the module src/capture.js. log(what, error, tries): the error log.
export function createKeeper({ media, capture, log }) {
  const list = new Map(); // id -> { kind, ref | blob, files, tries, full }
  const changed = new Set();
  let stored = () => {};
  const tell = () => changed.forEach((fn) => fn());

  // One try. The files stay on x for the next one.
  async function attempt(id, x) {
    const batch = x.kind === 'batch';
    x.tries += 1;
    try {
      if (x.kind === 'yarn') {
        x.files ||= { photo: { bytes: await x.blob.arrayBuffer(), type: x.blob.type } };
        await media.put('yarn:' + id, blobOf(x.files.photo));
        return { fields: { photo: true }, error: null };
      }
      x.files ||= await (await capture()).encodeRef(x.ref, { batch });
      const r = await storeFiles(media, x.files, id, batch);
      if (r.lost && !r.error) log('crop', r.lost, x.tries);
      return r;
    } catch (error) {
      // tap: the entry still knows that it was sampled from a photo.
      const { ref } = x;
      return { fields: ref ? { photoId: null, tap: norm(ref.tap.x, ref.tap.y, ref.canvas.width, ref.canvas.height) } : {}, error };
    }
  }
  function failed(id, x, e) {
    x.full = e.name === 'QuotaExceededError';
    list.set(id, x);
    log(x.kind === 'yarn' ? 'yarn photo' : 'photo', e, x.tries);
    tell();
  }
  // The waiting photos, `first` before the others. The first error ends it: the next one would fail too.
  async function drain(first) {
    for (const [id, x] of [...list].sort(([a], [b]) => (b === first) - (a === first))) {
      const { fields, error } = await attempt(id, x);
      if (error) return failed(id, x, error);
      list.delete(id);
      stored(id, x.kind, fields);
      tell();
    }
  }
  async function keep(id, x) {
    list.delete(id); // a new photo of a yarn takes the place of the one that waits
    const { fields, error } = await attempt(id, x);
    if (error) failed(id, x, error);
    else drain().catch(() => {});
    return fields;
  }
  return {
    keepPhoto: (ref, id, { batch = false } = {}) => track(keep(id, { kind: batch ? 'batch' : 'journal', ref, tries: 0 })),
    keepYarn: async (id, blob) => !!(await track(keep(id, { kind: 'yarn', blob, tries: 0 }))).photo,
    waiting: (id) => (list.has(id) ? { full: list.get(id).full } : null),
    any: () => list.size > 0,
    again: async (id) => {
      await drain(id);
      return !list.has(id);
    },
    fileOf(id, name) {
      const x = list.get(id);
      const p = x && x.files && x.files.photo;
      return p ? new File([p.bytes], `${slug(name)}-photo.${EXT[p.type] || 'jpg'}`, { type: p.type }) : null;
    },
    onStored: (fn) => void (stored = fn),
    onChange(fn) {
      changed.add(fn);
      return () => changed.delete(fn);
    },
  };
}
