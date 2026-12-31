// The share card of a color (src/ui/ops.js share): the texts that it draws, on a canvas that only keeps them.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { BRAND } from '../src/brand.js';
import { recipe } from '../src/recipe.js';
import { share } from '../src/ui/ops.js';

const JARS = { magenta: { number: '620', name: 'Hot Fuchsia' }, yellow: { number: '', name: 'Lemon' } };
const pot = (hex, settings) => {
  const rec = recipe(hex, settings);
  return { rec, jars: { lines: rec.channels.map((c) => ({ ...c, jar: JARS[c.role] })), missing: [] } };
};
const saved = { id: 'c-1', name: 'Coral', hex: '#FF6F61', settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' } };
const media = { get: async () => null };

let drawn, shared;
const before = {};
beforeEach(() => {
  drawn = [];
  const ink = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (t) => drawn.push(t) : () => {}), set: () => true });
  before.document = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => ink, toBlob: (f) => f(new Blob(['png'])) }) };
  for (const [k, f] of [['canShare', () => true], ['share', async (d) => void (shared = d.files[0].name)]]) Object.defineProperty(navigator, k, { value: f, configurable: true });
});
afterEach(() => {
  globalThis.document = before.document;
  delete navigator.canShare;
  delete navigator.share;
});

test('the line of settings belongs to the grams on the card, not to the save', async () => {
  // The user opened the saved color and changed the yarn to 250 g and the depth to 2 percent.
  const card = { ...saved.settings, yarnG: 250, dosPct: 2 };
  await share({ media, work: card, setToast() {} }, saved, pot(saved.hex, card));
  expect(drawn).toEqual(['Coral', '#FF6F61', 'M  620 Hot Fuchsia: 72.0\u00a0g stock', 'Y  Lemon: 78.0\u00a0g stock', '250 g yarn · 2% depth · 1% stock', BRAND.name]);
  expect(shared).toBe('coral-FF6F61.png');
});
test('a dye with no jar on the shelf is on the card, in its place', async () => {
  const p = pot(saved.hex, saved.settings);
  const yellow = p.jars.lines[1];
  await share({ media, work: saved.settings, setToast() {} }, saved, { rec: p.rec, jars: { lines: [yellow], missing: ['magenta'] } });
  expect(drawn.slice(2, 4)).toEqual(['M  no magenta jar yet: 14.0\u00a0g stock', 'Y  Lemon: 16.0\u00a0g stock']);
  drawn.length = 0;
  // An empty shelf is not a white yarn.
  await share({ media, work: saved.settings, setToast() {} }, saved, { rec: p.rec, jars: { lines: [], missing: ['magenta', 'yellow'] } });
  expect(drawn.slice(2, 4)).toEqual(['M  no magenta jar yet: 14.0\u00a0g stock', 'Y  no yellow jar yet: 16.0\u00a0g stock']);
});
test('a color that is not saved, and the name and color of theirs', async () => {
  const card = { yarnG: 50, dosPct: 1.5, stockPct: 2, rounding: 'precise' };
  await share({ media, work: saved.settings, setToast() {} }, { ...saved, id: 'unsaved', settings: card }, pot('#FFFFFF', card), { name: 'Sea Glass', hex: '#4FA39A' });
  expect(drawn).toEqual(['Sea Glass', '#4FA39A', 'no dye', '50 g yarn · 1.5% depth · 2% stock', BRAND.name]);
});
