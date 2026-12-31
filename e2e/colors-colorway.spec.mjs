import { test, expect } from '@playwright/test';
import { typeHex as typeOnce, unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Named colors inside colorways.
// A new mix lives in a bin with a style, and an old colorway on an entry is read-only.
const SEA = '#9FD4C1';
const THREE = { style: 'variegated', parts: [{ id: 'a', hex: '#E8457A', dos: 1, share: 40 }, { id: 'b', hex: '#7CCEF7', dos: 1.5, share: 35 }, { id: 'c', hex: '#F4C542', dos: 1, share: 25 }] };
const solid = (id, name, hex) => ({ id, hex, name, savedAt: '2026-12-18T10:00:00.000Z', settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, folderId: 'f-sun', note: '', mix: 'C 1.0 g', colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] } });
const RUST = solid('e-rust', 'rust', '#B5532E');
const SAFF = solid('e-saff', 'saffron', '#E3A72F');
const SUN = { id: 'f-sun', name: 'sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'm1', entryId: 'e-rust', share: 50, hex: '#B5532E' }, { id: 'm2', entryId: 'e-saff', share: 50, hex: '#E3A72F' }] } };
const MULTI = { id: 'c-multi', hex: '#E8457A', name: 'Raspberry Fizz', own: true, savedAt: '2026-12-19T22:14:05.120Z', settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' }, folderId: 'f-sock', note: '', colorway: THREE };
const YARN = [{ id: 'y-merino', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 400, skeins: 4 }];

test.beforeEach(async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && !r.url().includes('/api/errors') && api.push(r.url()));
  page.api = api;
  await page.addInitScript(([m, y, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(m));
    localStorage.setItem('yd.v1.folders', JSON.stringify([{ id: 'f-sock', name: 'sock club', parent: null }, s]));
    localStorage.setItem('yd.v1.yarn', JSON.stringify(y));
  }, [[MULTI, RUST, SAFF], YARN, SUN]);
});
test.afterEach(async ({ page }) => {
  expect(page.api).toEqual([]);
});

async function nameSea(page) {
  await page.goto('about:blank');
  await typeOnce(page, SEA);
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Sea Glass');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText('Named Sea Glass');
}
const openMulti = (page) => page.goto(`/#/recipe/E8457A?j=c-multi`);
const openSun = (page) => page.goto('/#/journal?f=f-sun');
const names = (page) => page.getByTestId('mix-name').allTextContents();
// The entry page fills the yarn picker from the entry after it loads, so pick again until it holds.
async function pickMerino(page) {
  await expect(async () => {
    await page.selectOption('#ypick', 'y-merino');
    await expect(page.locator('#ypick')).toHaveValue('y-merino', { timeout: 500 });
  }).toPass();
}
async function addSea(page) {
  await openSun(page);
  await page.getByTestId('mix-card').getByTestId('mix-add').click();
  await page.getByRole('dialog').locator('.move-row', { hasText: 'Sea Glass' }).click();
  await expect(page.locator('.toast')).toContainText('Copied Sea Glass into sunset');
}

test('a saved color in a bin mix: their name on the part, the color page lists the bin, rename follows, reorder says the name', async ({ page }) => {
  await nameSea(page);
  await addSea(page);
  await expect.poll(() => names(page)).toEqual(['rust', 'saffron', 'Sea Glass']);
  await expect(page.getByTestId('mix-part').nth(2).locator('.cw-dot')).toHaveAttribute('style', /rgb\(159, 212, 193\)/);
  // The color page lists sunset under its bins.
  await page.goto('/#/journal/colors');
  await page.getByTestId('color-card').click();
  await expect(page.getByTestId('color-bins').getByTestId('bin-row')).toContainText('sunset');
  await page.getByRole('button', { name: 'Rename Sea Glass' }).click();
  await page.fill('#rename-color', 'Lagoon');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await openSun(page);
  await expect.poll(() => names(page)).toEqual(['rust', 'saffron', 'Lagoon']);
  // Keyboard reorder: the live region says their name.
  await page.getByRole('button', { name: /^Move Lagoon\. Arrow keys/ }).focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#live')).toHaveText('Lagoon moved to place 1 of 3');
  await expect.poll(() => names(page)).toEqual(['Lagoon', 'rust', 'saffron']);
});

test('a recipe change for a linked color shows in the dye lines of its part in the mix', async ({ page }) => {
  // The part uses the recipe for the yarn of its entry. So the user picks the yarn, then saves the entry.
  await nameSea(page);
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  await pickMerino(page);
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await addSea(page);
  const part = page.getByTestId('mix-part').nth(2);
  const before = await part.getByTestId('mix-dyes').textContent();
  // Keep a recipe for Sea Glass on Merino Sock: more cyan.
  await page.goto('/#/journal');
  await page.getByTestId('journal-card').filter({ hasText: 'Sea Glass' }).first().click();
  await expect(page.locator('#ypick')).toHaveValue('y-merino');
  for (let i = 0; i < 10; i++) await page.getByRole('button', { name: 'More cyan' }).click();
  await page.getByRole('button', { name: /^Keep as the Sea Glass recipe/ }).click();
  await openSun(page);
  await expect.poll(() => part.getByTestId('mix-dyes').textContent()).not.toBe(before);
  // The change stays: it is not a moment of the old card (the grams of the yarn on that card).
  await page.waitForTimeout(300);
  const after = await part.getByTestId('mix-dyes').textContent();
  expect(after).not.toBe(before);
  expect(after.split(' g')[0]).toBe(before.split(' g')[0]);
});

test('an old colorway part linked to a saved color keeps their name, has no hex field, and shows under used in', async ({ page }) => {
  await nameSea(page);
  await page.evaluate((sea) => {
    const c = JSON.parse(localStorage.getItem('yd.v1.colors'))[0];
    const j = JSON.parse(localStorage.getItem('yd.v1.journal'));
    const m = j.find((e) => e.id === 'c-multi');
    m.colorway.parts[1].hex = sea;
    m.links = { b: { id: c.id, hex: sea } };
    localStorage.setItem('yd.v1.journal', JSON.stringify(j));
  }, SEA);
  await openMulti(page);
  await page.reload();
  await expect.poll(() => page.getByTestId('cw-label').allTextContents()).toEqual(['color 1', 'Sea Glass', 'color 3']);
  await expect(page.getByTestId('colorway').getByRole('textbox')).toHaveCount(0);
  await expect(page.getByTestId('cw-name-part')).toHaveCount(0);
  await page.goto('/#/journal/colors');
  await page.getByTestId('color-card').click();
  await unfold(page, /more about this color/);
  await expect(page.getByTestId('used-row')).toContainText('Raspberry Fizz');
  await expect(page.getByTestId('used-row')).toContainText('in sock club');
});
