// Import of an old export: their later work stays.
import { test, expect } from '@playwright/test';
import { seed, entry, stored } from './fake-server.mjs';
import { buildExport } from '../src/archive.js';
import { DEFAULT_SHELF } from '../src/data/default-shelf.js';

const YARN = { id: 'y-1', brand: 'Malabrigo', name: 'Rios', fibers: [], weight: '', wpi: null, g: 100, len: null, unit: 'yd', skeins: 6, photo: false, notes: '' };
const crop = (key, text) => ({ key, type: 'image/webp', bytes: new TextEncoder().encode(text) });
const zip = (doc, files = []) => ({ name: 'old.zip', mimeType: 'application/zip', buffer: Buffer.from(buildExport({ journal: [], folders: [], shelf: null, yarn: [], colors: [], ...doc }, files)) });
const upload = async (page, file) => {
  await page.goto('/#/profile');
  await page.getByTestId('import-file').setInputFiles(file);
};

test('an old export does not undo later work', async ({ page, context }) => {
  const shelf = DEFAULT_SHELF.map((d, i) => (i ? d : { ...d, role: 'yellow' }));
  await seed(context, {
    'yd.v1.journal': [entry('c-1', '#FF6F61', { note: 'new note' })],
    'yd.v1.folders': [{ id: 'f-1', name: 'Spring', parent: null }],
    'yd.v1.shelf': shelf,
    'yd.v1.yarn': [{ ...YARN, skeins: 2 }],
  });
  await upload(page, zip({
    journal: [entry('c-1', '#FF6F61', { note: 'old note' }), entry('c-2', '#336699')],
    folders: [{ id: 'f-1', name: 'Winter', parent: null }],
    shelf: DEFAULT_SHELF.map((d, i) => (i > 1 ? d : { ...d, role: 'black' })),
    yarn: [YARN],
  }, [crop('thumb:c-2', 'x')]));
  await expect(page.locator('.toast')).toContainText('Imported 1 color, 1 jar and 1 image. 4 items on this phone stayed as they are.');
  expect((await stored(page, 'journal')).map((e) => [e.id, e.note]).sort()).toEqual([['c-1', 'new note'], ['c-2', '']]);
  expect((await stored(page, 'folders'))[0].name).toBe('Spring');
  expect((await stored(page, 'yarn'))[0].skeins).toBe(2);
  // Jar keeps its role. The jar that the user did not touch takes the role of the file.
  expect((await stored(page, 'shelf')).slice(0, 3).map((d) => d.role)).toEqual(['yellow', 'black', 'cyan']);
});

test('a second import of the same file changes nothing', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61', { note: 'mine' })] });
  await upload(page, zip({ journal: [entry('c-1', '#FF6F61', { note: 'mine' })] }));
  await expect(page.locator('.toast')).toContainText('Everything in this file is on this phone already.');
});
