// The files of one color from a picture (src/capture.js): bytes, one photo for each picture, and a crop that fails
// does not take the photo away.
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { encodeRef } from '../src/capture.js';

const doc = globalThis.document;
let made; // each canvas that the code makes, with what was drawn on it
let broken; // the size of a canvas that gives no picture, or no drawing area
const pen = (c) => new Proxy({}, { get: (_, k) => (...a) => c.did.push([k, ...a]), set: (_, k, v) => (c.did.push([k, v]), true) });
beforeEach(() => {
  made = [];
  broken = {};
  globalThis.document = {
    createElement: (tag) => {
      const c = { tag, did: [], getContext: (kind) => (broken.pen === c.width ? null : ((c.kind = kind), pen(c))) };
      c.toBlob = (done, type, q) => done(broken.blob === c.width ? null : new Blob([`${type} ${c.width}x${c.height} ${q}`], { type }));
      made.push(c);
      return c;
    },
  };
});
afterAll(() => (globalThis.document = doc));

const text = (f) => new TextDecoder().decode(f.bytes);
const ref = (more = {}) => ({ canvas: { width: 4096, height: 1024 }, tap: { x: 1024, y: 256 }, light: { level: 'high' }, ...more });

describe('the files of one color', () => {
  test('the photo at 2048 px, the crop of the spot, and the fields of the entry', async () => {
    const r = ref();
    const f = await encodeRef(r);
    expect(f.photo).toEqual({ bytes: expect.any(ArrayBuffer), type: 'image/webp' });
    expect([text(f.photo), text(f.thumb), f.card, f.photoId]).toEqual(['image/webp 2048x512 0.85', 'image/webp 256x256 0.85', null, undefined]);
    expect(f.spot).toEqual({ photoSize: { w: 4096, h: 1024 }, tap: { x: 0.25, y: 0.25 }, card: null, light: { level: 'high' } });
    expect(made[0].did).toEqual([['drawImage', r.canvas, 0, 0, 2048, 512]]);
    expect(made[0].kind).toBe('2d');
    // The crop: 30 percent of the short side around the tap, with a round ring in two colors.
    expect(made[1].did[0]).toEqual(['drawImage', r.canvas, 871, 103, 307, 307, 0, 0, 256, 256]);
    const px = 256 / 307;
    const at = [expect.closeTo((1024 - 871) * px, 6), expect.closeTo((256 - 103) * px, 6)];
    const round = [['beginPath'], ['arc', ...at, expect.closeTo(1024 * 0.025 * px + 6, 6), 0, Math.PI * 2], ['stroke']];
    expect(made[1].did.slice(1)).toEqual([['lineWidth', 6], ['strokeStyle', '#2b2a33'], ...round, ['lineWidth', 3], ['strokeStyle', '#fbf7f0'], ...round]);
  });
  test('the white card has its own crop with a square ring', async () => {
    const f = await encodeRef(ref({ card: { x: 2048, y: 512 } }));
    expect(f.card.type).toBe('image/webp');
    expect(f.spot.card).toEqual({ x: 0.5, y: 0.5 });
    const px = 256 / 307;
    const r = 1024 * 0.025 * px + 6;
    const box = ['strokeRect', expect.closeTo((2048 - 1895) * px - r, 6), expect.closeTo((512 - 359) * px - r, 6), expect.closeTo(r * 2, 6), expect.closeTo(r * 2, 6)];
    expect(made[2].did.slice(1)).toEqual([['lineWidth', 6], ['strokeStyle', '#2b2a33'], box, ['lineWidth', 3], ['strokeStyle', '#fbf7f0'], box]);
  });
  test('a second color of the same picture has no second photo. A batch has its own', async () => {
    const r = ref();
    (await encodeRef(r)).done('h1');
    const two = await encodeRef(r);
    expect([two.photoId, two.photo, two.thumb.type]).toEqual(['h1', undefined, 'image/webp']);
    const batch = await encodeRef(r, { batch: true });
    expect([batch.photoId, batch.photo.type]).toEqual([undefined, 'image/webp']);
    batch.done('h2');
    expect((await encodeRef(r, { batch: true })).photoId).toBe('h2');
    expect((await encodeRef(r)).photoId).toBe('h1');
    expect((await encodeRef(ref())).photoId).toBeUndefined();
  });
  test('the browser makes no picture of the photo: an error, so the photo waits', async () => {
    broken.blob = 2048;
    await expect(encodeRef(ref())).rejects.toMatchObject({ name: 'EncodingError', message: 'the browser made no picture' });
    broken = { pen: 2048 };
    await expect(encodeRef(ref())).rejects.toThrow();
  });
  test('a small picture has a ring of at least 14 px', async () => {
    await encodeRef(ref({ canvas: { width: 100, height: 100 }, tap: { x: 50, y: 50 } }));
    expect(made[1].did.find(([k]) => k === 'arc')[3]).toBe(16);
    await encodeRef(ref({ canvas: { width: 200, height: 4000 }, tap: { x: 50, y: 50 } }));
    expect(made[3].did.find(([k]) => k === 'arc')[3]).toBeCloseTo((200 * 0.025 * 256) / 64 + 6, 6);
  });
  test('no crop is better than no photo', async () => {
    for (const how of ['blob', 'pen']) {
      broken = { [how]: 256 };
      const f = await encodeRef(ref({ card: { x: 1, y: 1 } }));
      expect([f.photo.type, f.thumb, f.card]).toEqual(['image/webp', null, null]);
    }
  });
});
