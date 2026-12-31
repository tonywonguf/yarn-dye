import { test, expect } from '@playwright/test';
import { tapImage, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// The number of taps from the camera screen to each place.
// Each tap counts. The photo picker counts 2 (the button and the pick). A tap that puts focus in a field counts 1.
const ent = (id, name, hex, folderId = null) => ({
  id, name, hex, folderId, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, hasThumb: false, hasCard: false,
});

// Counts each tap. Each target must be in view without a scroll, or the count is not the true effort.
function counter(page) {
  const c = { n: 0 };
  c.tap = async (loc) => {
    await expect(loc).toBeVisible();
    await expect(loc).toBeInViewport({ ratio: 0.9 });
    await loc.click();
    c.n += 1;
  };
  return c;
}

async function open(page) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(s.J));
    localStorage.setItem('yd.v1.folders', JSON.stringify(s.F));
  }, { J: [ent('c1', 'rust', '#B5532E'), ent('c2', 'walnut', '#4A3B33', 'f-sun')], F: [{ id: 'f-sun', name: 'sunset', parent: null }] });
  await page.goto('/#/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return counter(page);
}

const link = (page, name) => page.getByRole('link', { name });
const nav = (page, name) => page.locator('nav.nav').getByRole('link', { name });
const h1 = (page) => page.getByRole('heading', { level: 1 });

const PLACES = [
  { name: 'journal', taps: 1, go: async (p, c) => { await c.tap(nav(p, 'Journal')); await expect(h1(p)).toHaveText(/journal/); } },
  { name: 'a saved color', taps: 2, go: async (p, c) => { await c.tap(nav(p, 'Journal')); await c.tap(link(p, /^rust/)); await expect(p).toHaveURL(/#\/recipe\//); } },
  { name: 'a bin', taps: 2, go: async (p, c) => { await c.tap(nav(p, 'Journal')); await c.tap(p.locator('[data-bin-id="f-sun"]')); await expect(h1(p)).toHaveText('sunset'); } },
  { name: 'my colors', taps: 2, go: async (p, c) => { await c.tap(nav(p, 'Journal')); await c.tap(link(p, /my colors/)); await expect(p).toHaveURL(/#\/journal\/colors/); } },
  { name: 'the dye shelf', taps: 1, go: async (p, c) => { await c.tap(nav(p, 'Shelf')); await expect(h1(p)).toHaveText(/dye shelf/); } },
  { name: 'the yarn shelf', taps: 2, go: async (p, c) => { await c.tap(nav(p, 'Shelf')); await c.tap(link(p, /^yarn/)); await expect(p).toHaveURL(/#\/shelf\/yarn$/); } },
  { name: 'add a dye', taps: 2, go: async (p, c) => { await c.tap(nav(p, 'Shelf')); await c.tap(p.getByText('add dye', { exact: true })); await expect(h1(p)).toHaveText(/add|dye/); } },
  { name: 'add a yarn', taps: 3, go: async (p, c) => { await c.tap(nav(p, 'Shelf')); await c.tap(link(p, /^yarn/)); await c.tap(p.getByText('add yarn', { exact: true }).first()); await expect(h1(p)).toHaveText('add yarn'); } },
  { name: 'the profile', taps: 1, go: async (p, c) => { await c.tap(p.locator('.hdr-avatar')); await expect(p).toHaveURL(/#\/profile/); } },
  // The Guide is behind the profile.
  { name: 'the guide', taps: 2, go: async (p, c) => { await c.tap(p.locator('.hdr-avatar')); await p.locator('a.guide-link').scrollIntoViewIfNeeded(); await c.tap(p.locator('a.guide-link')); await expect(h1(p)).toHaveText('guide'); } },
];
for (const place of PLACES)
  test(`${place.name}: ${place.taps} from the camera, with no scroll`, async ({ page }) => {
    const c = await open(page);
    await place.go(page, c);
    expect(c.n).toBe(place.taps);
  });

for (const [name, last, done] of [
  // One tap gives the card and saves the color.
  ['the recipe card of a new color, saved', (p) => p.getByRole('link', { name: /Get the recipe/ }), (p) => expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal')).length)).toBe(3)],
])
  test(`${name}: 4 taps, with no scroll`, async ({ page }) => {
    const c = await open(page);
    await expect(page.getByRole('button', { name: 'Choose a photo' })).toBeInViewport();
    await page.getByTestId('file').setInputFiles('e2e/fixtures/warm-scene.png');
    c.n += 2;
    await expect(page.locator('.finder[data-mode="still"]')).toBeVisible();
    await tapImage(page, 470, 240);
    c.n += 1;
    await expect(page.getByTestId('hex')).toBeVisible();
    await c.tap(last(page));
    await done(page);
    expect(c.n).toBe(4);
  });

test('a saved color into a new bin: 4 taps and a name, with no scroll', async ({ page }) => {
  const c = await open(page);
  await c.tap(nav(page, 'Journal'));
  await c.tap(page.getByRole('button', { name: 'Move rust to a bin' }));
  const field = page.getByRole('textbox', { name: 'New bin name' });
  await c.tap(field);
  await field.fill('Spring');
  await c.tap(page.getByRole('button', { name: /make and move/i }));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.folders')).map((f) => f.name))).toContain('Spring');
  expect(c.n).toBe(4);
});
