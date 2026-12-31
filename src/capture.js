// Turns a camera reference (canvas + taps) into stored media for one saved color:
// the full photo (shared when several colors come from one picture) and small crops.
import { fitLong, cropRect, norm, encodeUnder, PHOTO_MAX, PHOTO_BYTES, CROP_SIZE, CROP_BYTES } from './photo.js';

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const toBlob = (c) => (type, q) => new Promise((res) => c.toBlob(res, type, q));

function crop(src, at, ring) {
  const { sx, sy, side } = cropRect(at.x, at.y, src.width, src.height);
  const c = canvasOf(CROP_SIZE, CROP_SIZE);
  const g = c.getContext('2d');
  g.drawImage(src, sx, sy, side, side, 0, 0, CROP_SIZE, CROP_SIZE);
  const k = CROP_SIZE / side;
  const cx = (at.x - sx) * k;
  const cy = (at.y - sy) * k;
  const r = Math.max(14, Math.min(src.width, src.height) * 0.025 * k + 6);
  g.lineWidth = 6;
  g.strokeStyle = '#2b2a33';
  if (ring === 'square') g.strokeRect(cx - r, cy - r, r * 2, r * 2);
  else {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 3;
  g.strokeStyle = '#fbf7f0';
  if (ring === 'square') g.strokeRect(cx - r, cy - r, r * 2, r * 2);
  else {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  return c;
}

// One stored photo per picture: colors picked from the same canvas share it. Batches keep their own copy
// under the batch prefixes (src/media.js).
const saved = new WeakMap();
const savedBatch = new WeakMap();
const cacheOf = (batch) => (batch ? savedBatch : saved);

// The files are bytes and not Blobs: iOS can take a Blob away while the app is in the background.
const small = async (canvas, max) => {
  const b = await encodeUnder(toBlob(canvas), max);
  if (!b) throw new DOMException('the browser made no picture', 'EncodingError');
  return { bytes: await b.arrayBuffer(), type: b.type };
};

// The files of one color: { photo | photoId, thumb, card, spot }. spot: the fields that the entry has also without a photo.
export async function encodeRef(ref, { batch = false } = {}) {
  const src = ref.canvas;
  const photoId = cacheOf(batch).get(src);
  const files = {
    spot: {
      photoSize: { w: src.width, h: src.height },
      tap: norm(ref.tap.x, ref.tap.y, src.width, src.height),
      card: ref.card ? norm(ref.card.x, ref.card.y, src.width, src.height) : null,
      light: ref.light,
    },
    photoId,
    done: (id) => cacheOf(batch).set(src, id),
  };
  if (!photoId) {
    const { w, h } = fitLong(src.width, src.height, PHOTO_MAX);
    const c = canvasOf(w, h);
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    files.photo = await small(c, PHOTO_BYTES);
  }
  // No crop is better than no photo.
  const spot = async (at, ring) => small(crop(src, at, ring), CROP_BYTES);
  files.thumb = await spot(ref.tap, 'ring').catch(() => null);
  files.card = ref.card ? await spot(ref.card, 'square').catch(() => null) : null;
  return files;
}
