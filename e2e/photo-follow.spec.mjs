import { test, expect } from '@playwright/test';
import { tapImage, openMore, unfold } from './helpers.mjs';
import { seed } from './fake-server.mjs';

// The card of a photo saves itself. Its entry follows what the user changes, and nothing else
// writes over it: another screen, a reload, a slow photo store, a second look at the same spot.
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const journal = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]'));
const first = async (page) => {
  const { yarnG, dosPct, jars } = (await journal(page))[0].settings;
  return { yarnG, dosPct, jars };
};
const load = async (page) => {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
};
const whiteCard = async (page) => {
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
};
const yarn = (page, x = 470, y = 240) => tapImage(page, x, y);
const getRecipe = (page) => page.getByRole('link', { name: 'Get the recipe' }).click();
const saved = (page) => page.locator('.toast:not(.leaving)').filter({ hasText: 'Saved' });
const back = async (page) => {
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Get the recipe' })).toBeVisible();
};
const tab = (page, hash) => page.locator(`nav.nav a[href="${hash}"]`).click();
// Each picture takes longer to encode, as with a photo store that is slow.
const slow = (page, ms) =>
  page.evaluate((ms) => {
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...a) {
      real.call(this, (b) => setTimeout(() => cb(b), ms), ...a);
    };
  }, ms);
async function card(page, { white = true } = {}) {
  await load(page);
  if (white) await whiteCard(page);
  await yarn(page);
  await getRecipe(page);
  await expect(saved(page)).toBeVisible();
}

test('a look at another tab changes nothing: weight, depth and mix stay on the card and in the journal', async ({ page }) => {
  await card(page);
  await page.fill('#yarn', '250');
  await openMore(page);
  await page.getByRole('button', { name: 'Deeper shade' }).click();
  await unfold(page, /other ways to mix this color/);
  await page.getByTestId('mix-row').nth(1).click();
  await expect.poll(async () => !!(await first(page)).jars).toBe(true);
  const was = await first(page);
  expect(was.yarnG).toBe(250);
  for (const hash of ['#/shelf', '#/journal']) {
    await tab(page, hash);
    await expect(page.locator('#yarn')).toHaveCount(0);
    await page.goBack();
    await expect(page.locator('#yarn')).toHaveValue('250');
    await expect(page.locator('#dos')).toHaveValue(String(was.dosPct));
    await page.waitForTimeout(300); // a late write would come now
    expect(await first(page)).toEqual(was);
  }
  await page.fill('#yarn', '300');
  await expect.poll(async () => first(page)).toEqual({ ...was, yarnG: 300 });
});

test('after a reload the card has what the user saved, and their next change goes into the entry', async ({ page }) => {
  await card(page);
  await page.fill('#yarn', '250');
  await expect.poll(async () => (await first(page)).yarnG).toBe(250);
  await page.reload();
  await expect(page.locator('#yarn')).toHaveValue('250');
  await expect(page.locator('.save-bar')).toHaveCount(0);
  await page.fill('#yarn', '300');
  await expect.poll(async () => (await first(page)).yarnG).toBe(300);
  expect(await journal(page)).toHaveLength(1);
});

test('after Undo and a save by hand, the entry follows the card', async ({ page }) => {
  await card(page);
  await saved(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await journal(page)).length).toBe(0);
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect.poll(async () => (await journal(page)).length).toBe(1);
  await page.fill('#yarn', '300');
  await expect.poll(async () => (await first(page)).yarnG).toBe(300);
});

test('a weight that the user types while the photo is stored goes into the entry', async ({ page }) => {
  await load(page);
  await whiteCard(page);
  await yarn(page);
  await slow(page, 1200);
  await getRecipe(page);
  await page.fill('#yarn', '250');
  expect(await journal(page)).toHaveLength(0);
  await expect(saved(page)).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await first(page)).yarnG).toBe(250);
  await expect(page.locator('#yarn')).toHaveValue('250');
});

test('their name for the color after the card was open goes into the entry', async ({ page }) => {
  await card(page);
  await back(page);
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Sea Glass');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText('Named Sea Glass');
  await getRecipe(page);
  await expect(page.getByTestId('recipe-name')).toHaveText('Sea Glass');
  expect(await journal(page)).toHaveLength(1);
  await tab(page, '#/journal');
  await expect(page.getByTestId('journal-card')).toContainText('Sea Glass');
});

test('"Yes, it is my X" after the card was open goes into the entry, and a second tap takes it out', async ({ page, context }) => {
  await seed(context, { 'yd.v1.colors': [{ id: 'k-sea', name: 'My Coral', lab: [64.2, 50.4, 27.5], tol: 5, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }] });
  await card(page, { white: false });
  await back(page);
  const links = async () => Object.values((await journal(page))[0].links || {}).map((l) => l.id);
  expect(await links()).toEqual([]);
  await page.getByTestId('own-chip').click();
  await expect.poll(links).toEqual(['k-sea']);
  await getRecipe(page);
  await expect(page.getByTestId('recipe-name')).toHaveText('My Coral');
  // "Not this color" has its full place for a finger.
  await openMore(page);
  const hit = await page.getByRole('button', { name: 'Not this color' }).evaluate((e) => {
    const b = e.getBoundingClientRect();
    const mine = (y) => e.contains(document.elementFromPoint(b.left + b.width / 2, y));
    e.scrollIntoView({ block: 'center' });
    const c = e.getBoundingClientRect();
    let n = 0;
    for (let y = c.top - 40; y < c.bottom + 40; y++) if (mine(y)) n++;
    return n;
  });
  expect(hit).toBeGreaterThanOrEqual(43);
  await back(page);
  await page.getByTestId('own-chip').click();
  await expect.poll(links).toEqual([]);
});

test('the white card after the save corrects the entry; the same spot again makes no second one', async ({ page }) => {
  await card(page, { white: false });
  const warn = page.locator('.rc-look .warn-text');
  await expect(warn).toContainText('Tap a white card');
  await back(page);
  await getRecipe(page);
  await expect(warn).toContainText('Tap a white card'); // the light is still not good
  const [dull] = await journal(page);
  await back(page);
  await whiteCard(page);
  await getRecipe(page);
  await expect(warn).toHaveCount(0);
  await expect.poll(async () => (await journal(page)).map((e) => e.hex === dull.hex)).toEqual([false]);
  await back(page);
  await yarn(page);
  await getRecipe(page);
  await expect(page.locator('#yarn')).toBeVisible();
  await page.waitForTimeout(600); // a second save would come now
  expect(await journal(page)).toHaveLength(1);
});

test('"Make a colorway" leaves one entry, and its Undo gives the first one back', async ({ page }) => {
  await card(page);
  const [was] = await journal(page);
  await openMore(page);
  await page.getByRole('button', { name: 'Make a colorway' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Dusk');
  await page.getByRole('button', { name: 'Make colorway' }).click();
  await expect(page.locator('.toast')).toContainText('Made the colorway Dusk');
  expect((await journal(page)).map((e) => !!e.folderId)).toEqual([true]);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await journal(page)).map((e) => e.id)).toEqual([was.id]);
});

test('a second pick while the first one is stored: both are saved, and each message is on its own card', async ({ page }) => {
  await load(page);
  await whiteCard(page);
  await yarn(page);
  await slow(page, 1000);
  await getRecipe(page);
  await expect(page.locator('#yarn')).toBeVisible();
  await back(page);
  await yarn(page, 430, 300);
  const second = await page.getByTestId('hex').textContent();
  // The message of the first pick is never in the place of the second card before the second one is saved.
  await page.evaluate((hex) => {
    window.__early = 0;
    new MutationObserver(() => {
      const list = JSON.parse(localStorage.getItem('yd.v1.journal') || '[]');
      if (document.querySelector('.toast-place .toast') && !list.some((e) => e.hex === hex)) window.__early++;
    }).observe(document.body, { childList: true, subtree: true });
  }, second);
  await getRecipe(page);
  await expect.poll(async () => (await journal(page)).length, { timeout: 15000 }).toBe(2);
  await expect(page.locator('.toast-place .toast')).toContainText('Saved');
  expect((await journal(page))[0].hex).toBe(second);
  expect(await page.evaluate(() => window.__early)).toBe(0);
});

test('the fold "more" and the place on the card come back from the yarn shelf', async ({ page }) => {
  await card(page);
  await openMore(page);
  const link = page.locator('#recipe-more a[href="#/shelf/yarn"]').first();
  await link.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await link.click();
  await expect(page.locator('#yarn')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('[aria-controls="recipe-more"]')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 20);
});
