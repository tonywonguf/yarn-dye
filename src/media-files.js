// The photos and crops of an export or an import. One picture that fails does not stop the others.

// Every picture on this phone: { files: [{ key, type, bytes }], gone }. gone: how many did not open; null: the photo store
// itself does not open.
export async function readFiles(media) {
  const keys = await media.keys().catch(() => null);
  const files = [];
  if (!keys) return { files, gone: null };
  let gone = 0;
  for (const key of keys)
    try {
      const rec = await media.get(key);
      if (rec && rec.blob) files.push({ key, type: rec.type, bytes: new Uint8Array(await rec.blob.arrayBuffer()) });
    } catch {
      gone += 1;
    }
  return { files, gone };
}

const GIVE_UP = 3; // so many errors and no picture stored: the photo store does not work, so do not wait for each one
// Stores the pictures of a zip: { images, lost, error }. A picture that is on this phone already stays. error: the first one.
export async function writeFiles(media, files) {
  let images = 0;
  let lost = 0;
  let error = null;
  for (const x of files)
    try {
      if (await media.get(x.key)) continue;
      await media.put(x.key, new Blob([x.bytes], { type: x.type }));
      images += 1;
    } catch (e) {
      error ||= e;
      lost += 1;
      if (lost === GIVE_UP && !images) return { images, lost: files.length, error };
    }
  return { images, lost, error };
}
