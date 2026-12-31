import { test, expect } from '@playwright/test';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// A bin with a dye style has one pinned mix whose parts link to entries in
// the bin. Runs on both phone profiles (and desktop-1280, see playwright.config.mjs).
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const shots = process.env.SHOTS;

const cw1 = (hex, dos = 2) => ({ style: 'solid', parts: [{ id: 'p1', hex, dos, share: 100 }] });
const ent = (id, name, hex, folderId, savedAt, extra = {}) => ({
  id, name, hex, folderId, savedAt, mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: cw1(hex), hasThumb: false, hasCard: false, ...extra,
});
const SEA = { id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const SEA_HEX = '#9FD4C1';
const RUST = ent('c-rust', 'rust', '#B5532E', 'f-sun', '2026-12-11T10:00:00.000Z');
const SAFF = ent('c-saff', 'saffron', '#E3A72F', 'f-sun', '2026-12-12T10:00:00.000Z');
const WALNUT = ent('c-walnut', 'walnut', '#4A3B33', null, '2026-12-01T10:00:00.000Z');
const SEA_ENTRY = ent('c-sea', 'teal', SEA_HEX, null, '2026-12-02T10:00:00.000Z', { links: { p1: { id: SEA.id, hex: SEA_HEX } } });
const OLD_CW = ent('c-old', 'Raspberry', '#E8457A', null, '2026-12-03T10:00:00.000Z', { colorway: { style: 'variegated', parts: [{ id: 'a', hex: '#E8457A', dos: 1, share: 60 }, { id: 'b', hex: '#7CCEF7', dos: 1.5, share: 40 }] } });
const SUN = { id: 'f-sun', name: 'sunset', parent: null, style: 'gradient' };
const OTHER = { id: 'f-other', name: 'best sellers', parent: null };

async function seed(page, { journal = [RUST, SAFF, WALNUT, SEA_ENTRY, OLD_CW], folders = [SUN, OTHER], colors = [SEA] } = {}) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(s.journal));
    localStorage.setItem('yd.v1.folders', JSON.stringify(s.folders));
    localStorage.setItem('yd.v1.colors', JSON.stringify(s.colors));
  }, { journal, folders, colors });
}
const stored = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem('yd.v1.' + k) || '[]'), k);
const mixOf = async (page, id = 'f-sun') => ((await stored(page, 'folders')).find((f) => f.id === id).mix || { parts: [] }).parts;
const card = (page) => page.getByTestId('mix-card');
const partNames = (page) => page.getByTestId('mix-part').evaluateAll((els) => els.map((e) => (e.querySelector('[data-testid="mix-name"]') || e.querySelector('.k')).textContent.trim()));
const openBin = (page, id = 'f-sun') => page.goto(`/#/journal?f=${id}`);
const addSheet = (page) => page.getByRole('dialog');
async function addFromSheet(page, name) {
  await card(page).getByTestId('mix-add').click();
  await addSheet(page).locator('.move-row', { hasText: name }).click();
}

test.beforeEach(async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && !r.url().includes('/api/errors') && api.push(r.url()));
  page.api = api;
});
test.afterEach(async ({ page }) => {
  expect(page.api).toEqual([]);
});

test('new bin sheet asks for a name only; the style is in bin options; a styled bin opens with the empty mix card', async ({ page }) => {
  await seed(page);
  await page.goto('/#/journal');
  await page.getByRole('button', { name: 'new bin' }).first().click();
  const sheet = addSheet(page);
  await expect(sheet.getByTestId('style-chips')).toHaveCount(0);
  await expect(sheet.getByTestId('bin-hint')).toHaveText('A bin keeps colors together: for a project, a season, or the colors of one skein.');
  await sheet.getByLabel('name').fill('ocean');
  if (shots) await page.waitForTimeout(600), await page.screenshot({ path: `${shots}/${test.info().project.name}-new-bin.png` });
  await sheet.getByRole('button', { name: 'Make bin' }).click();
  await expect(page.locator('.toast')).toContainText('New bin made');
  expect((await stored(page, 'folders')).find((x) => x.name === 'ocean').style || 'solid').toBe('solid');
  await page.getByTestId('bin-card').filter({ hasText: 'ocean' }).click();
  await expect(page).toHaveURL(/#\/journal\?f=/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ocean');
  await page.getByRole('button', { name: 'bin options' }).click();
  await page.getByTestId('bin-style-btn').click();
  const styles = page.locator('dialog[open]').getByTestId('style-chips').getByRole('button');
  await expect(styles).toHaveCount(9);
  await page.locator('dialog[open]').getByTestId('bin-style-speckled').click();
  await expect(card(page)).toHaveAttribute('data-empty', 'true');
  await expect(card(page)).toContainText('start the mix');
  await expect(page.locator('main')).not.toContainText('an empty bin');
  await expect(page.getByTestId('mix-sample')).toBeVisible();
  const f = (await stored(page, 'folders')).find((x) => x.name === 'ocean');
  expect(f.style).toBe('speckled');
  // A solid bin works as before: no mix card.
  await page.goto('/#/journal');
  await page.getByRole('button', { name: 'new bin' }).first().click();
  await addSheet(page).getByLabel('name').fill('plain');
  await addSheet(page).getByRole('button', { name: 'Make bin' }).click();
  await expect(page.locator('.toast')).toContainText('New bin made');
  await page.getByTestId('bin-card').filter({ hasText: 'plain' }).click();
  await expect(page.getByTestId('mix-card')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('an empty bin');
});

test('add color: bin colors first, one list of their other colors; outside colors are copied in; undo; no doubles', async ({ page }) => {
  await seed(page);
  await openBin(page);
  await card(page).getByTestId('mix-add').click();
  const sheet = addSheet(page);
  await expect(sheet.getByRole('heading', { name: 'in this bin' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'your other colors' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: /^(my colors|journal)$/ })).toHaveCount(0);
  await expect(sheet).toContainText('is copied into sunset first');
  // Sea Glass shows once, as their color (its linked journal entry is not listed again). The old colorway is not offered.
  await expect(sheet.locator('.move-row', { hasText: 'Sea Glass' })).toHaveCount(1);
  await expect(sheet.locator('.move-row', { hasText: 'teal' })).toHaveCount(0);
  await expect(sheet.locator('.move-row', { hasText: 'Raspberry' })).toHaveCount(0);
  if (shots) await page.waitForTimeout(600), await page.screenshot({ path: `${shots}/${test.info().project.name}-add-color.png` });
  await sheet.locator('.move-row', { hasText: 'rust' }).click();
  await expect(page.locator('.toast')).toContainText('Added rust to the mix');
  expect((await mixOf(page)).map((p) => [p.entryId, p.share])).toEqual([['c-rust', 100]]);

  // From outside: Sea Glass is copied into the bin (a new linked entry), then linked. The original stays.
  await addFromSheet(page, 'Sea Glass');
  await expect(page.locator('.toast')).toContainText('Copied Sea Glass into sunset');
  let journal = await stored(page, 'journal');
  const copy = journal.find((e) => e.folderId === 'f-sun' && e.links && e.links.p1 && e.links.p1.id === SEA.id);
  expect(copy).toBeTruthy();
  expect(journal.find((e) => e.id === 'c-sea').folderId).toBeNull();
  expect((await mixOf(page)).map((p) => p.entryId)).toEqual(['c-rust', copy.id]);
  await expect(page.getByTestId('journal-card').filter({ hasText: 'Sea Glass' })).toHaveCount(1);
  expect(await partNames(page)).toEqual(['rust', 'Sea Glass']);

  // walnut from the journal, then Undo: the link and the copy go away.
  await addFromSheet(page, 'walnut');
  await expect(page.locator('.toast')).toContainText('Copied walnut into sunset');
  expect((await mixOf(page)).length).toBe(3);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect((await mixOf(page)).length).toBe(2);
  journal = await stored(page, 'journal');
  expect(journal.filter((e) => e.name === 'walnut').map((e) => e.folderId)).toEqual([null]);

  // An entry already in the mix is marked and can not be added twice.
  await card(page).getByTestId('mix-add').click();
  const rustRow = addSheet(page).locator('.move-row', { hasText: 'rust' });
  await expect(rustRow).toContainText('in the mix');
  await expect(rustRow).toBeDisabled();
  await page.keyboard.press('Escape');
  const shares = (await mixOf(page)).map((p) => p.share);
  expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
});

test('parts are links: depth on the part row writes the entry; a tap opens the entry; share and reorder', async ({ page }) => {
  const mix = { parts: [{ id: 'm1', entryId: 'c-rust', share: 60, hex: '#B5532E' }, { id: 'm2', entryId: 'c-saff', share: 40, hex: '#E3A72F' }] };
  await seed(page, { folders: [{ ...SUN, mix }, OTHER] });
  await openBin(page);
  await expect(card(page).getByTestId('mix-style')).toHaveText('gradient');
  await expect(card(page).getByTestId('cw-preview')).toHaveAttribute('data-style', 'gradient');
  await expect(page.getByTestId('mix-grams')).toHaveText(['60% of the yarn: 60 g', '40% of the yarn: 40 g']);

  // Depth: commits on blur, writes the entry settings and its part.
  const dos = page.locator('#mix-dos-m1');
  await dos.fill('');
  await expect(page.locator('#mix-dos-m1')).toHaveValue('');
  await dos.fill('3');
  await dos.blur();
  await expect.poll(async () => (await stored(page, 'journal')).find((e) => e.id === 'c-rust').settings.dosPct).toBe(3);
  const rust = (await stored(page, 'journal')).find((e) => e.id === 'c-rust');
  expect(rust.colorway.parts[0].dos).toBe(3);

  // Share: the other part makes room.
  const share = page.locator('#mix-share-m1');
  await share.fill('70');
  await share.press('Enter');
  await expect.poll(async () => (await mixOf(page)).map((p) => p.share)).toEqual([70, 30]);

  // Reorder by keys: focus stays on the grip, the live region says the new place.
  await page.getByRole('button', { name: 'Move rust. Arrow keys move it up or down.' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await mixOf(page)).map((p) => p.id)).toEqual(['m2', 'm1']);
  await expect(page.locator('#live')).toContainText('rust moved to place 2 of 2');
  await expect(page.getByRole('button', { name: 'Move rust. Arrow keys move it up or down.' })).toBeFocused();
  if (shots) await card(page).screenshot({ path: `${shots}/${test.info().project.name}-mix-card.png` });

  // A tap on a part name opens that entry.
  await card(page).getByTestId('mix-name').filter({ hasText: 'rust' }).click();
  await expect(page).toHaveURL(/j=c-rust/);
});

test('an entry that leaves the bin: no longer in this bin, replace and remove; style to solid hides and keeps the mix', async ({ page }) => {
  const mix = { parts: [{ id: 'm1', entryId: 'c-rust', share: 50, hex: '#B5532E' }, { id: 'm2', entryId: 'c-saff', share: 50, hex: '#E3A72F' }] };
  const moved = { ...SAFF, folderId: 'f-other' };
  const plum = ent('c-plum', 'plum', '#6B3A5E', 'f-sun', '2026-12-13T10:00:00.000Z');
  await seed(page, { journal: [RUST, moved, plum, WALNUT], folders: [{ ...SUN, mix }, OTHER] });
  await openBin(page);
  const missing = page.locator('[data-testid="mix-part"][data-state="missing"]');
  await expect(missing).toContainText('no longer in this bin');
  await expect(page.getByTestId('mix-scaled')).toContainText('the color still in this bin');
  await expect(page.getByTestId('mix-grams')).toHaveText(['100% of the yarn: 100 g']);
  if (shots) await card(page).screenshot({ path: `${shots}/${test.info().project.name}-mix-missing.png` });
  await missing.getByTestId('mix-replace').click();
  await expect(addSheet(page).getByRole('heading', { name: 'replace with' })).toBeVisible();
  await addSheet(page).locator('.move-row', { hasText: 'plum' }).click();
  await expect(page.locator('.toast')).toContainText('Replaced with plum');
  expect((await mixOf(page)).map((p) => [p.id, p.entryId, p.share])).toEqual([['m1', 'c-rust', 50], ['m2', 'c-plum', 50]]);
  await expect(missing).toHaveCount(0);

  // Remove, then Undo.
  await page.getByRole('button', { name: 'Remove plum from the mix' }).click();
  expect((await mixOf(page)).length).toBe(1);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect((await mixOf(page)).length).toBe(2);

  // Style to solid: the card hides, the mix stays; back to gradient shows it again.
  await page.getByRole('button', { name: 'bin options' }).click();
  await page.getByTestId('bin-style-btn').click();
  await addSheet(page).getByTestId('bin-style-solid').click();
  await expect(page.locator('.toast')).toContainText('The mix is hidden, and it is kept');
  await expect(card(page)).toHaveCount(0);
  expect((await mixOf(page)).length).toBe(2);
  await page.getByRole('button', { name: 'bin options' }).click();
  await page.getByTestId('bin-style-btn').click();
  await addSheet(page).getByTestId('bin-style-gradient').click();
  await expect(page.getByTestId('mix-part')).toHaveCount(2);
});

test('empty mixed bin: sample a color goes into the bin and the mix', async ({ page }) => {
  await seed(page, { folders: [{ id: 'f-dot', name: 'dots', parent: null, style: 'speckled' }] });
  await openBin(page, 'f-dot');
  await page.getByTestId('mix-sample').click();
  await expect(page).toHaveURL(/#\/(camera)?$/);
  await page.getByTestId('file').setInputFiles(photo);
  await page.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await page.getByRole('link', { name: 'Get the recipe' }).click();
  await expect(page).toHaveURL(/f=f-dot/);
  await expect(page.locator('.toast')).toContainText('to the mix of dots');
  const mix = await mixOf(page, 'f-dot');
  expect(mix.length).toBe(1);
  const e = (await stored(page, 'journal')).find((x) => x.id === mix[0].entryId);
  expect(e.folderId).toBe('f-dot');
  await expect(page.getByTestId('mix-part')).toHaveCount(1);
  await expect(page.getByTestId('mix-more')).toBeVisible();
});

test('an old colorway is read-only; a solid entry has no colorway editor', async ({ page }) => {
  await seed(page);
  await page.goto(`/#/recipe/${OLD_CW.hex.slice(1)}?j=${OLD_CW.id}`);
  const cw = page.getByTestId('colorway');
  await expect(cw).toBeVisible();
  await expect(cw.getByTestId('cw-style-name')).toHaveText('variegated');
  await expect(cw.getByTestId('cw-part')).toHaveCount(2);
  await expect(cw.getByRole('button', { name: /^Move / })).toHaveCount(0);
  await expect(cw.getByTestId('cw-add')).toHaveCount(0);
  await expect(cw.locator('[data-testid^="cw-style-"][aria-pressed]')).toHaveCount(0);
  await expect(cw.getByRole('textbox')).toHaveCount(0);
  await page.goto(`/#/recipe/${WALNUT.hex.slice(1)}?j=${WALNUT.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('colorway')).toHaveCount(0);
});
