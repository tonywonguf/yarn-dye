import { test, expect } from '@playwright/test';
import { tapImage, openHexField, openMore } from './helpers.mjs';

// From a photo to a saved recipe in three taps, with the limits for words and controls.
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const journal = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]'));

// Visible words and controls of the page, with the header and the tab bar. Words for screen readers do not count.
const count = (page) =>
  page.evaluate(() => {
    const shown = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.sr-only, dialog:not([open]), [aria-hidden="true"], [inert]');
    let words = 0;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (shown(n.parentElement)) words += n.data.split(/\s+/).filter(Boolean).length;
    const controls = [...document.querySelectorAll('button, a[href], input:not([type=file]), select, textarea, summary')].filter(shown);
    return { words, controls: controls.length, names: controls.map((e) => e.getAttribute('aria-label') || e.textContent.trim() || e.id) };
  });

async function pick(page, { card = true } = {}) {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  if (card) {
    await page.getByRole('button', { name: 'white card' }).click();
    await tapImage(page, 150, 240);
  }
  await tapImage(page, 470, 240);
}
const getRecipe = (page) => page.getByRole('link', { name: 'Get the recipe' }).click();
const saved = (page) => page.locator('.toast').filter({ hasText: 'Saved' });

test('the start screen: title, two buttons, and the hex field in a closed fold', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('button', { name: 'Open camera' })).toBeVisible();
  await expect(page.locator('#hexin')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Guide' })).toHaveCount(0);
  const n = await count(page);
  expect(n.words, JSON.stringify(n)).toBeLessThanOrEqual(25);
  expect(n.controls, JSON.stringify(n)).toBeLessThanOrEqual(7);
});

test('three taps after the photo: one journal entry, Undo, and no second entry', async ({ page }) => {
  await pick(page);
  const sheet = page.locator('.sheet');
  await expect(sheet.getByRole('button', { name: 'Save to journal' })).toHaveCount(0);
  await expect(sheet.locator('.btn.primary')).toHaveText('Get the recipe');
  expect(await journal(page)).toEqual([]);
  await getRecipe(page);
  await expect(saved(page)).toContainText('Undo');
  expect(await journal(page)).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Save to journal' })).toHaveCount(0);
  await expect(page.getByTestId('expect')).toContainText('wanted');
  await expect(page.getByTestId('expect')).toContainText('expected');
  const n = await count(page);
  expect(n.words, JSON.stringify(n)).toBeLessThanOrEqual(70);
  expect(n.controls, JSON.stringify(n)).toBeLessThanOrEqual(10);
  // Back and in again, the same pick: no second entry.
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Get the recipe' })).toBeVisible();
  await getRecipe(page);
  await expect(page.getByTestId('expect')).toBeVisible();
  expect(await journal(page)).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId('expect')).toBeVisible();
  expect(await journal(page)).toHaveLength(1);
});

test('Undo takes the entry out, it does not come back, and the user can still save', async ({ page }) => {
  await pick(page);
  await getRecipe(page);
  await saved(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await journal(page)).length).toBe(0);
  await expect(page.getByRole('button', { name: 'Save to journal' })).toBeVisible();
  await page.goBack();
  await getRecipe(page);
  await expect(page.getByRole('button', { name: 'Save to journal' })).toBeVisible();
  expect(await journal(page)).toHaveLength(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Save to journal' })).toBeVisible();
  expect(await journal(page)).toHaveLength(0);
});

test('the yarn weight that the user sets on the card is in the saved entry', async ({ page }) => {
  await pick(page);
  await getRecipe(page);
  await expect(saved(page)).toBeVisible();
  await page.fill('#yarn', '250');
  await expect.poll(async () => (await journal(page))[0].settings.yarnG).toBe(250);
  await openMore(page);
  const before = (await journal(page))[0].settings.dosPct;
  await page.getByRole('button', { name: 'Deeper shade' }).click();
  await expect.poll(async () => (await journal(page))[0].settings.dosPct).toBeGreaterThan(before);
  expect(await journal(page)).toHaveLength(1);
});

test('a bad light warning stays open on the pick and on the recipe', async ({ page }) => {
  await pick(page, { card: false });
  await expect(page.getByTestId('conf')).toBeVisible();
  await expect(page.getByTestId('conf')).toContainText('no white card');
  await getRecipe(page);
  await expect(page.getByText('approximate · no white card').first()).toBeVisible();
  await expect(page.getByText('Tap a white card or paper in the photo for a true color.')).toBeVisible();
  // The message with its Undo is there for some seconds. It adds one control to the limit of the card.
  await expect(saved(page)).toContainText('Undo');
  const during = await count(page);
  expect(during.words, JSON.stringify(during)).toBeLessThanOrEqual(70);
  expect(during.controls, JSON.stringify(during)).toBeLessThanOrEqual(11);
  await page.mouse.move(2, 2);
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 12_000 });
  const n = await count(page);
  expect(n.words, JSON.stringify(n)).toBeLessThanOrEqual(70);
  expect(n.controls, JSON.stringify(n)).toBeLessThanOrEqual(10);
});

test('a typed color does not save itself', async ({ page }) => {
  await page.goto('/#/');
  await openHexField(page);
  await page.fill('#hexin', '#FF6F61');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await getRecipe(page);
  const save = page.getByRole('button', { name: 'Save to journal' });
  await expect(save).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(await journal(page)).toHaveLength(0);
  await save.click();
  await expect.poll(async () => (await journal(page)).length).toBe(1);
});

test('the shelf keeps the percent of mixable colors in a closed fold', async ({ page }) => {
  await page.goto('/#/shelf');
  await expect(page.getByTestId('reach-num')).toBeHidden();
  await page.getByRole('button', { name: /mixable colors/ }).click();
  await expect(page.getByTestId('reach-num')).toContainText('%');
});

// What is under a box of the page: each text, button, field and picture that it covers. The card frames do not count.
const covered = (page, sel) =>
  page.evaluate((sel) => {
    const top = document.querySelector(sel);
    const t = top.getBoundingClientRect();
    const hit = (b) => b.width > 0 && b.height > 0 && b.left < t.right - 1 && b.right > t.left + 1 && b.top < t.bottom - 1 && b.bottom > t.top + 1;
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!n.data.trim() || top.contains(e) || e.closest('.sr-only, [aria-hidden="true"]') || !e.checkVisibility({ visibilityProperty: true })) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      if ([...r.getClientRects()].some(hit)) out.push(n.data.trim().slice(0, 40));
    }
    for (const e of document.querySelectorAll('button, a[href], input, .swatch, .jar-tube, .nav, .hank')) if (!top.contains(e) && e.checkVisibility() && hit(e.getBoundingClientRect())) out.push(e.getAttribute('aria-label') || e.id || e.className.baseVal || e.className);
    return out;
  }, sel);
const atRest = (loc) => loc.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
const places = (page) => page.evaluate(() => [...document.querySelectorAll('main > *, .rc-col > *')].map((e) => Math.round(e.getBoundingClientRect().top)));

for (const [width, height] of [[390, 844], [390, 659], [320, 568], [1280, 800]]) {
  test.describe(`the message "Saved" on a screen of ${width} x ${height}`, () => {
    test.use({ viewport: { width, height } });
    test('covers nothing and moves nothing, and "more" opens while it shows', async ({ page }) => {
      await pick(page);
      await getRecipe(page);
      const message = saved(page);
      await expect(message).toBeVisible();
      await atRest(message);
      await expect(message.getByRole('button', { name: 'Undo' })).toBeInViewport({ ratio: 1 });
      expect(await covered(page, '.toast')).toEqual([]);
      const before = await places(page);
      await page.locator('[aria-controls="recipe-more"]').click({ timeout: 4000 });
      await expect(page.locator('#recipe-more')).toBeVisible();
      await expect(message).toBeVisible();
      await page.evaluate(() => scrollTo(0, 0));
      await expect(message).toHaveCount(0, { timeout: 9000 });
      expect((await places(page)).slice(0, before.length)).toEqual(before);
    });
    test('without the photo: the longer message covers nothing', async ({ page }) => {
      await pick(page);
      await getRecipe(page);
      await expect(saved(page)).toBeVisible();
      await page.evaluate(() => (document.querySelector('.toast span').textContent = 'Saved, without its photo'));
      await atRest(saved(page));
      expect(await covered(page, '.toast')).toEqual([]);
    });
    test('the string of the tag stays off the back button', async ({ page }) => {
      await pick(page);
      await getRecipe(page);
      const string = await page.locator('.tag-string path').boundingBox();
      const back = await page.getByRole('link', { name: 'Back' }).or(page.getByRole('button', { name: 'Back' })).first().boundingBox();
      expect(string.y).toBeGreaterThanOrEqual(back.y + back.height);
    });
  });
}

test('one message at a time: the message of the card takes the place of the one before it, and the next one takes its place', async ({ page }) => {
  await pick(page);
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Coral Dream');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText('Named Coral Dream');
  await page.evaluate(() => {
    window.__most = 0;
    new MutationObserver(() => (window.__most = Math.max(window.__most, document.querySelectorAll('.toast').length))).observe(document.body, { childList: true, subtree: true });
  });
  await getRecipe(page);
  await expect(saved(page)).toBeVisible();
  await expect(page.locator('.toast-place .toast')).toHaveCount(1);
  await openMore(page);
  await page.getByRole('button', { name: 'Remove from journal' }).click();
  await expect(page.locator('.toast')).toContainText('Removed from journal');
  expect(await page.evaluate(() => window.__most)).toBe(1);
});

test('the Home Screen tip comes after the Undo and does not cover "more"', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { get: () => 'iPhone' }));
  await pick(page);
  await getRecipe(page);
  const tip = page.locator('.toast').filter({ hasText: 'Add to Home Screen' });
  await expect(tip).toBeVisible({ timeout: 12000 });
  await atRest(tip);
  const t = await tip.boundingBox();
  const more = await page.locator('[aria-controls="recipe-more"]').boundingBox();
  expect(t.y + t.height).toBeLessThanOrEqual(more.y);
});

test('the user goes back while the message shows: its Undo is still there', async ({ page }) => {
  await pick(page);
  await getRecipe(page);
  await expect(saved(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Get the recipe' })).toBeVisible();
  await saved(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await journal(page)).length).toBe(0);
});
