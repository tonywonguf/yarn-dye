// The data and the screens of the sweep. Three sets: nothing saved, the usual, and a lot of it.
import { SEED } from '../frames/scenarios.mjs';
import { hexOf as hexOfColor, labOfHex } from '../../src/owncolor.js';

const LONG = 'Willow’s very long rose and moss sock yarn, second dye day of the week';
const hexOf = (i) => '#' + ((i * 7919 + 0x336699) % 0xffffff).toString(16).padStart(6, '0').toUpperCase();
const [rust, saffron, walnut] = SEED.journal;
const yarn = (id, name, more = {}) => ({ id, brand: 'Malabrigo', name, fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', wpi: null, g: 100, len: 420, unit: 'yd', skeins: 3, photo: false, notes: '', ...more });
// A bin with a mix of three colors, and the three colors in it.
const mixed = [rust, saffron, walnut].map((e, i) => ({ ...e, id: 'c-mix-' + i, folderId: 'f-mix' }));
const mix = { id: 'f-mix', name: 'meadow mix', parent: null, style: 'gradient', mix: { parts: mixed.map((e, i) => ({ id: 'p-' + i, entryId: e.id, share: [40, 35, 25][i], hex: e.hex })) } };
// Named color with all that can hang on it: a sample in a bin, a mix of two colors, two recipes.
const sea = SEED.colors[0];
const seaHex = hexOfColor(sea);
const link = { p1: { id: sea.id, hex: seaHex } };
const uses = [
  { ...rust, id: 'c-sea', name: 'teal', hex: seaHex, links: link, colorway: { style: 'solid', parts: [{ id: 'p1', hex: seaHex, dos: 2, share: 100 }] } },
  { ...walnut, id: 'c-duo', name: 'sea and sun', hex: seaHex, links: link, colorway: { style: 'variegated', parts: [{ id: 'p1', hex: seaHex, dos: 2, share: 60 }, { id: 'p2', hex: saffron.hex, dos: 2, share: 40 }] } },
];
const recipe = (key, base, k) => ({ id: `${sea.id}~${key}`, colorId: sea.id, baseKey: key, base, dos: 2, k, rev: 1 });
const usual = {
  ...SEED,
  journal: [...SEED.journal, ...mixed, ...uses],
  folders: [...SEED.folders, mix],
  // The last one is what the test photo has at the place that the sweep taps.
  colors: [...SEED.colors, { ...sea, id: 'k-moss', name: 'Moss', lab: [50, -20, 30] }, { ...sea, id: 'k-warm', name: 'Coral', lab: labOfHex('#F67368') }],
  yarn: [yarn('y-1', 'Merino Sock'), yarn('y-2', 'Rios', { weight: 'worsted', fibers: [{ id: 'cotton', pct: 100 }] })],
  recipes: [recipe('y-2', 'Rios', { yellow: 1.1 }), recipe('y-9', 'Old base', {})],
};
// A bin with a mix that lost one of its colors.
const lost = { ...mix, mix: { parts: [...mix.mix.parts, { id: 'p-gone', entryId: 'c-gone', share: 0, hex: '#7BC47F' }] } };
const heavy = {
  journal: [{ ...walnut, name: LONG, note: `${LONG}. `.repeat(6) }, { ...rust, name: LONG }, saffron, ...mixed, ...uses, ...Array.from({ length: 192 }, (_, i) => ({ ...rust, id: 'c-' + i, name: i % 7 ? 'Color ' + i : `${LONG} ${i}`, hex: hexOf(i), folderId: i % 5 ? null : 'f-sun' }))],
  folders: [...[...SEED.folders, lost].map((f) => ({ ...f, name: `${f.name} ${LONG}`.slice(0, 40) })), ...Array.from({ length: 20 }, (_, i) => ({ id: 'f-' + i, name: i % 4 ? 'bin ' + i : `${i} ${LONG}`.slice(0, 40), parent: i % 6 ? null : 'f-sun' }))],
  colors: [{ ...SEED.colors[0], name: LONG.slice(0, 40), note: LONG }, ...Array.from({ length: 60 }, (_, i) => ({ ...SEED.colors[0], id: 'k-' + i, name: i % 5 ? 'Named ' + i : `${i} ${LONG}`.slice(0, 40), lab: [20 + i, 40 - i, i - 30] }))],
  yarn: Array.from({ length: 30 }, (_, i) => yarn('y-' + (i + 1), i % 4 ? 'Base ' + i : LONG, { brand: i % 4 ? 'Brand' : LONG, notes: i % 3 ? '' : LONG })),
  recipes: usual.recipes,
  batches: Array.from({ length: 12 }, (_, i) => ({ ...SEED.batches[0], id: 'b-' + (i + 1), lot: `${i} ${LONG}`.slice(0, 40) })),
};
export const DATA = { none: {}, usual, heavy };

// Where the sweep starts. need: a set without this list has no such screen. photo: with a photo on the camera screen.
export const ROOTS = {
  camera: { hash: '#/' },
  photo: { hash: '#/', photo: true },
  avatar: { hash: '#/?pick=avatar', photo: true },
  batch: { hash: '#/?batch=k-sea&y=y-1', photo: true, need: 'colors' },
  sample: { hash: '#/recipe/7CCEF7' },
  dark: { hash: '#/recipe/1A1A1E' },
  entry: { hash: '#/recipe/4A3B33?j=c-walnut', need: 'journal' },
  base: { hash: `#/recipe/${seaHex.slice(1)}?c=k-sea&y=y-1`, need: 'colors' },
  journal: { hash: '#/journal' },
  mix: { hash: '#/journal?f=f-mix', need: 'folders' },
  bin: { hash: '#/journal?f=f-sun', need: 'folders' },
  emptybin: { hash: '#/journal?f=f-other', need: 'folders' },
  colors: { hash: '#/journal/colors' },
  color: { hash: '#/color/k-sea', need: 'colors' },
  shelf: { hash: '#/shelf' },
  yarns: { hash: '#/shelf/yarn' },
  newyarn: { hash: '#/yarn/new' },
  yarn: { hash: '#/yarn/y-1', need: 'yarn' },
  add: { hash: '#/add' },
  profile: { hash: '#/profile' },
  signed: { hash: '#/profile', account: true, need: 'journal' },
  guide: { hash: '#/guide' },
};
export const rootsOf = (set) =>
  Object.entries(ROOTS)
    .filter(([, r]) => !r.need || DATA[set][r.need])
    .map(([name]) => name);
