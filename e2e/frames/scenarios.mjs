// One scenario per transition in docs/transitions.json.
// Steps are plain data, so Playwright (e2e/frames.spec.mjs) and a player in the page
// can run the same scenario. A step is one of:
//   { tap: 'css' }              tap the first visible match
//   { tap: 'css', text: 'Rename' }   tap the first visible match whose text contains the words
//   { fill: 'css', value: 'x' }  type into a field
//   { key: 'Escape' }            press a key
//   { tap: 'css', focus: true }  focus first: the button shows only on focus (a keyboard path to a gesture)
//   { tapAt: [x, y] }            tap a point of the screen (a tap outside a sheet)
//   { back: true }               the browser back
//   { settle: true }             wait until no animation runs
//   { wait: 300 }                wait (only for timers of the app, such as the toast)
//   { js: 'code' }               run code in the page (a fault, or a file for a file field)
// `kind` picks the checks in e2e/frames/analyze.mjs. `ids` lists the inventory ids that the scenario covers.

const ent = (id, name, hex, folderId, savedAt) => ({
  id, name, hex, folderId, savedAt, mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' },
  colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, hasThumb: false, hasCard: false,
});
export const SEED = {
  journal: [ent('c-rust', 'rust', '#B5532E', 'f-sun', '2026-12-11T10:00:00.000Z'), ent('c-saff', 'saffron', '#E3A72F', 'f-sun', '2026-12-12T10:00:00.000Z'), ent('c-walnut', 'walnut', '#4A3B33', null, '2026-12-01T10:00:00.000Z')],
  folders: [{ id: 'f-sun', name: 'sunset', parent: null, style: 'gradient' }, { id: 'f-other', name: 'best sellers', parent: null }],
  colors: [{ id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }],
  batches: [{ id: 'b-1', colorId: 'k-sea', baseKey: 'y-1', base: 'Merino Sock', at: '2026-12-18T10:00:00.000Z', lot: '1218-AB', lab: [74, -16, 8], target: [80.5, -17.2, 0.4], photoId: null, hasThumb: false, light: { method: 'none', level: 'low' }, used: { yarnG: 100, dos: 2, stockPct: 1, rounding: 'notebook', k: {} } }],
};

const X = { tap: 'dialog[open] .sheet-x' };
// The fold "more" of the recipe card holds most controls.
const MORE = { tap: '[aria-controls="recipe-more"]' };
const hex = [{ tap: '[aria-controls="type-color"]' }, { fill: '#hexin', value: '#7CCEF7' }, { tap: 'button', text: 'Go' }];

// A photo in the camera field. fault: what goes wrong before it.
const photoIn = (fault = '') => `(async () => {
  ${fault}
  const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
  const g = c.getContext('2d');
  g.fillStyle = '#B5532E';
  g.fillRect(0, 0, 640, 480);
  const files = new DataTransfer();
  files.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'yarn.png', { type: 'image/png' }));
  const field = document.querySelector('[data-testid="file"]');
  field.files = files.files;
  field.dispatchEvent(new Event('change', { bubbles: true }));
})()`;
// A photo store with no more room.
const PHOTO_NO_ROOM = photoIn("IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };");

const ENTRY = '#/recipe/4A3B33?j=c-walnut';
const sheet = (id, ids, route, open, extra = {}) => ({ id, ids, kind: 'sheet', route, open, close: [X], ...extra });
const fold = (id, body, route) => ({ id, ids: ['fold:' + body], kind: 'fold', route, open: [{ tap: `[aria-controls="${body}"]` }], close: [{ tap: `[aria-controls="${body}"]` }] });
const nav = (name) => ({ tap: `nav.nav a[href="${name}"]` });

export const SCENARIOS = [
  // Sheets. Each one opens from its real trigger and closes by its button; three also close by Escape or by a tap outside.
  // The HEX cell of color data on a saved color.
  sheet('explain-hex', ['sheet:explain-h'], ENTRY, [{ tap: '.meta-cell', text: 'HEX' }], { setup: [MORE, { settle: true }, { tap: '[aria-controls="meta-grid"]' }] }),
  // The close paths of a plain text sheet.
  sheet('explain-hex-escape', ['sheet:explain-h'], ENTRY, [{ tap: '.meta-cell', text: 'HEX' }], { setup: [MORE, { settle: true }, { tap: '[aria-controls="meta-grid"]' }], close: [{ key: 'Escape' }] }),
  sheet('explain-hex-outside', ['sheet:explain-h'], ENTRY, [{ tap: '.meta-cell', text: 'HEX' }], { setup: [MORE, { settle: true }, { tap: '[aria-controls="meta-grid"]' }], close: [{ tapAt: [195, 40] }] }),
  sheet('explain-yarn', ['sheet:explain-h'], ENTRY, [{ tap: 'button[aria-label="What is yarn weight?"]' }], { setup: [MORE] }),
  sheet('name-color', ['sheet:ColorNameSheet@naming-sheet'], ENTRY, [{ tap: '[data-testid="recipe-rename"]' }], { setup: [MORE] }),
  sheet('new-colorway', ['sheet:NameSheet@recipe'], ENTRY, [{ tap: 'button', text: 'Make a colorway' }], { setup: [MORE] }),
  sheet('move-entry', ['sheet:MoveSheet@ref-photo'], ENTRY, [{ tap: 'button', text: 'move to bin' }], { setup: [MORE] }),
  sheet('see-knitted', ['sheet:preview-h'], ENTRY, [{ tap: '[data-testid="see-knitted"]' }], { setup: [MORE] }),
  sheet('new-bin', ['sheet:NameSheet:new+rename@journal'], '#/journal', [{ tap: 'button', text: 'new bin' }]),
  sheet('entry-menu', ['sheet:MoveSheet:entry@journal'], '#/journal', [{ tap: 'button.card-move[aria-label="Move walnut to a bin"]' }]),
  sheet('bin-options', ['sheet:bin-h'], '#/journal?f=f-sun', [{ tap: 'button', text: 'bin options' }]),
  // One sheet replaces another: bin options, then Rename, Move or Style.
  sheet('bin-rename', ['sheet:bin-h', 'sheet:NameSheet:new+rename@journal'], '#/journal?f=f-sun', [{ tap: 'dialog[open] button', text: 'Rename' }], { setup: [{ tap: 'button', text: 'bin options' }] }),
  sheet('bin-move', ['sheet:bin-h', 'sheet:MoveSheet:move@journal'], '#/journal?f=f-sun', [{ tap: 'dialog[open] button', text: 'Move to another bin' }], { setup: [{ tap: 'button', text: 'bin options' }] }),
  sheet('bin-style', ['sheet:bin-h', 'sheet:bin-style-h'], '#/journal?f=f-sun', [{ tap: '[data-testid="bin-style-btn"]' }], { setup: [{ tap: 'button', text: 'bin options' }] }),
  sheet('mix-add', ['sheet:AddPartSheet@journal'], '#/journal?f=f-sun', [{ tap: '[data-testid="mix-add"]' }]),
  sheet('jar', ['sheet:JarSheet@shelf'], '#/shelf', [{ tap: '[data-testid="jar-row"]' }]),
  sheet('color-rename', ['sheet:ColorNameSheet@colors'], '#/color/k-sea', [{ tap: 'button[aria-label="Rename Sea Glass"]' }]),
  sheet('color-bin', ['sheet:MoveSheet@colors'], '#/color/k-sea', [{ tap: 'button', text: 'Add to bin' }]),
  sheet('color-batch', ['sheet:BaseChooser@colors'], '#/color/k-sea', [{ tap: 'button', text: 'Log a batch' }]),
  // A photo that the phone does not store: the sheet, then the message that waited behind it.
  sheet('photo-lost', ['sheet:photo-h'], '#/', [{ tap: 'a', text: 'Get the recipe' }], { setup: [{ js: PHOTO_NO_ROOM }, { wait: 800 }, { tap: '.finder .tap-layer' }] }),
  // A sheet that closes by its own action, then a toast: make a bin.
  { id: 'make-bin', ids: ['sheet:NameSheet:new+rename@journal'], kind: 'sheet', route: '#/journal', open: [{ tap: 'button', text: 'new bin' }], close: [{ fill: 'dialog[open] input', value: 'ocean' }, { tap: 'dialog[open] button[type="submit"]' }] },
  // The toast of a new bin comes up while the sheet goes down, and goes by its timer.
  { id: 'toast', ids: ['toast'], kind: 'toast', route: '#/journal', setup: [{ tap: 'button', text: 'new bin' }, { settle: true }, { fill: 'dialog[open] input', value: 'ocean' }], open: [{ tap: 'dialog[open] button[type="submit"]' }], close: [] },
  { id: 'toast-undo', ids: ['toast'], kind: 'toast', route: ENTRY, setup: [MORE], open: [{ tap: 'button', text: 'Remove from journal' }], close: [{ tap: '.toast button' }] },
  // The message of a card that saves itself, in its own place on the card.
  { id: 'toast-card', ids: ['toast'], kind: 'toast', route: '#/', setup: [{ js: photoIn() }, { wait: 800 }, { tap: '.finder .tap-layer' }, { wait: 400 }], open: [{ tap: 'a', text: 'Get the recipe' }], close: [{ tap: '.toast button' }] },
  // The full photo viewer needs a saved photo; it is listed here and checked in the simulator run with a photo.
  { id: 'viewer', ids: ['dialog:viewer'], kind: 'dialog', route: '#/', skip: 'needs a saved photo in IndexedDB', open: [], close: [] },
  // Folds.
  { ...fold('fold-meta', 'meta-grid', ENTRY), setup: [MORE] },
  { ...fold('fold-settings', 'recipe-settings', ENTRY), setup: [MORE] },
  { ...fold('fold-mixes', 'other-mixes', ENTRY), setup: [MORE] },
  // Another mix in the dye jar, and back to the best match.
  { id: 'mix-pick', ids: [], kind: 'dye', route: ENTRY, setup: [MORE, { settle: true }, { tap: '[aria-controls="other-mixes"]' }], open: [{ tap: '.mix-row:nth-child(4)' }], close: [{ tap: '.mix-pick .swap-on .link' }] },
  { ...fold('fold-preview', 'pv-more', ENTRY), setup: [MORE, { settle: true }, { tap: '[data-testid="see-knitted"]' }, { settle: true }] },
  fold('fold-yarn', 'yarn-more', '#/yarn/new'),
  fold('fold-color', 'color-more', '#/color/k-sea'),
  { ...fold('fold-lot', 'lot-b-1', '#/color/k-sea'), ids: ['fold:lot'] },
  fold('fold-type-color', 'type-color', '#/'),
  { ...fold('fold-recipe-more', 'recipe-more', ENTRY) },
  fold('fold-shelf-reach', 'shelf-reach', '#/shelf'),
  { id: 'fold-picker', ids: ['fold:yp-fold'], kind: 'fold', route: '#/profile', open: [{ tap: '[data-testid="avatar-toggle"]' }], close: [{ tap: '[data-testid="avatar-toggle"]' }] },
  // Tab swaps (instant) and pushed screens (cross-fade).
  { id: 'tab-journal', ids: ['route:journal', 'route:camera'], kind: 'tab', route: '#/', open: [nav('#/journal')], close: [nav('#/')] },
  { id: 'tab-shelf', ids: ['route:shelf'], kind: 'tab', route: '#/journal', open: [nav('#/shelf')], close: [nav('#/journal')] },
  { id: 'push-recipe', ids: ['route:recipe'], kind: 'push', route: '#/journal', open: [{ tap: '[data-testid="journal-card"]' }], close: [{ back: true }] },
  { id: 'push-color', ids: ['route:color'], kind: 'push', route: '#/journal/colors', open: [{ tap: '[data-testid="color-card"]' }], close: [{ tap: 'a[aria-label="Back to my colors"]' }] },
  { id: 'push-profile', ids: ['route:profile'], kind: 'push', route: '#/journal', open: [{ tap: '[data-testid="me-btn"]' }], close: [{ back: true }] },
  { id: 'push-guide', ids: ['route:guide'], kind: 'push', route: '#/profile', open: [{ tap: 'a.guide-link' }], close: [{ back: true }] },
  { id: 'push-yarn', ids: ['route:yarn'], kind: 'push', route: '#/shelf/yarn', open: [{ tap: 'a', text: 'add yarn' }], close: [{ back: true }] },
  { id: 'push-add', ids: ['route:add'], kind: 'push', route: '#/shelf', open: [{ tap: 'a', text: 'add dye' }], close: [{ back: true }] },
];
