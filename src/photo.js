// Geometry and encoding rules for saved reference photos and crops.
export const PHOTO_MAX = 2048; // long side of the saved full photo
export const PHOTO_BYTES = 600 * 1024;
export const CROP_SIZE = 256;
export const CROP_BYTES = 60 * 1024;

// Scale so the long side is at most max. Never scales up.
export function fitLong(w, h, max = PHOTO_MAX) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

// Square source area around a tap, inside the image. Side is 30% of the short side, at least 64 px.
export function cropRect(x, y, w, h) {
  const side = Math.min(w, h, Math.max(64, Math.round(Math.min(w, h) * 0.3)));
  const sx = Math.round(Math.min(Math.max(x - side / 2, 0), w - side));
  const sy = Math.round(Math.min(Math.max(y - side / 2, 0), h - side));
  return { sx, sy, side };
}

// Tap points are stored as fractions of the image size, so they fit any copy of the photo.
const r4 = (v) => Math.round(v * 10000) / 10000;
export const norm = (x, y, w, h) => ({ x: r4(Math.min(1, Math.max(0, x / w))), y: r4(Math.min(1, Math.max(0, y / h))) });

// Encode under a byte budget: WebP first, JPEG when the browser cannot write WebP (older Safari).
// encode(type, quality) must return a Blob-like { type, size }.
export async function encodeUnder(encode, maxBytes, qualities = [0.85, 0.75, 0.62, 0.5, 0.38]) {
  let last = null;
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const q of qualities) {
      const b = await encode(type, q);
      if (!b) break;
      if (b.type !== type) break; // not supported: try the next type
      last = b;
      if (b.size <= maxBytes) return b;
    }
    if (last) return last;
  }
  return last;
}

export async function hashBytes(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Pictures in memory are { bytes, type }.
export const blobOf = (p) => new Blob([p.bytes], { type: p.type });
