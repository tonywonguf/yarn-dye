// True dye help and the grams for one skein. Runs on the two phone sizes, on desktop-1280,
// and in WebKit with the iPhone 15 device where that browser is installed.
import { test, expect } from '@playwright/test';
import { dyeNames, unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const YARN = [{ id: 'y-1', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
const seedYarn = (page) => page.addInitScript((y) => localStorage.setItem('yd.v1.yarn', JSON.stringify(y)), YARN);
const open = async (page, hex) => {
  await page.goto('/#/recipe/' + hex);
  await expect(page.locator('.jar-art')).toBeVisible();
};
const setYarn = async (page, g) => {
  await page.locator('#yarn').fill(String(g));
  await page.locator('#yarn').blur();
};
const pot = (page) => page.locator('.pot-card');
const share = (page) => page.getByTestId('skein-share');
const each = (page) => page.getByTestId('each-skein');
const count = (page) => page.getByRole('group', { name: 'Skeins in the pot' });
const hint = (page) => page.getByTestId('deep-hint');
const stock = async (page) => (await page.locator('[data-testid^="stock-"]').allTextContents()).map((t) => parseFloat(t));
// The grams in the line for one skein.
const eachG = async (page) => (await each(page).locator('b').allTextContents()).map((t) => parseFloat(t));

test.describe('help texts', () => {
  test('the depth help says what 1% gives with the method', async ({ page }) => {
    await open(page, 'FF6F61');
    await page.getByRole('button', { name: 'What is depth of shade?' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Only black gets the full 1 g of dye for 100 g of yarn at 1%.');
    await expect(sheet).toContainText('coral gets 0.30 g');
    await expect(sheet).not.toContainText('1% means 1 g');
  });

  test('the rounding help says how far the two can differ', async ({ page }) => {
    await open(page, 'FF6F61');
    await unfold(page, /recipe settings/);
    await page.getByRole('button', { name: /What is .*(notebook|round|precise)/i }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('up to about 2 g of 1% stock');
    await expect(sheet).not.toContainText('a few tenths');
  });
});

test('the powder line stands where the user sets the stock, and is not a popup', async ({ page }) => {
  const line = page.getByText('When you mix the powder: wear a dust mask, and use the pot and spoons only for dyeing.');
  await open(page, 'FF6F61');
  await expect(line).toBeHidden();
  await unfold(page, /recipe settings/);
  await expect(line).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [field, note] = [await page.locator('#stock').boundingBox(), await line.boundingBox()];
  expect(note.y).toBeGreaterThan(field.y + field.height);
  expect(note.y - field.y - field.height).toBeLessThan(40);
});

test.describe('the grams for one skein', () => {
  test('one skein: nothing new on the card', async ({ page }) => {
    await seedYarn(page);
    await open(page, 'FF6F61');
    await expect(share(page)).toHaveCount(0);
    await page.locator('#ypick').selectOption('y-1');
    await expect(page.getByRole('button', { name: 'Mark 1 skein as dyed' })).toBeVisible();
    await expect(share(page)).toHaveCount(0);
  });

  test('yarn from their shelf: the number of skeins comes from there', async ({ page }) => {
    await seedYarn(page);
    await open(page, '5E7F5A');
    await page.locator('#ypick').selectOption('y-1');
    const more = page.getByRole('group', { name: 'Skeins to dye' }).getByRole('button', { name: 'One skein more' });
    await more.click();
    await more.click();
    await expect(each(page)).toContainText('Stock for each of 3 skeins:');
    await expect(count(page)).toHaveCount(0);
    const [all, one] = [await stock(page), await eachG(page)];
    expect(one).toHaveLength(3);
    one.forEach((g, i) => expect(Math.abs(g * 3 - all[i])).toBeLessThan(0.16));
    // Every dye has its name in the line.
    for (const n of await dyeNames(page)) await expect(each(page)).toContainText(n.replace(/^\d+ /, ''));
  });

  test('other yarn: a first count from the weight, and less and more', async ({ page }) => {
    await open(page, 'FF6F61');
    await setYarn(page, 140);
    await expect(share(page)).toHaveCount(0);
    await setYarn(page, 400);
    await expect(count(page)).toContainText('4 skeins');
    const all = await stock(page);
    (await eachG(page)).forEach((g, i) => expect(Math.abs(g * 4 - all[i])).toBeLessThan(0.21));
    await count(page).getByRole('button', { name: 'One skein more' }).click();
    await expect(each(page)).toContainText('each of 5 skeins');
    expect(await stock(page)).toEqual(all);
    const less = count(page).getByRole('button', { name: 'One skein less' });
    for (let i = 0; i < 4; i++) await less.click();
    // One skein: the count stays, so that the user can go back, and the line goes away.
    await expect(count(page)).toContainText('1 skein');
    await expect(less).toBeDisabled();
    await expect(each(page)).toHaveCount(0);
  });

  test('the count is saved with the color and comes back', async ({ page }) => {
    await open(page, 'FF6F61');
    await setYarn(page, 400);
    await count(page).getByRole('button', { name: 'One skein more' }).click();
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]')[0]?.settings.skeins)).toBe(5);
    await page.goto('/#/journal');
    await page.locator('.skein-card').first().click();
    await expect(each(page)).toContainText('each of 5 skeins');
  });

  test('another mix changes the names in the line', async ({ page }) => {
    await open(page, 'FF6F61');
    await setYarn(page, 200);
    await expect(each(page)).toContainText('Hot Fuchsia');
    await unfold(page, /other ways to mix this color/);
    await page.getByTestId('mix-row').nth(2).click();
    await expect(each(page)).not.toContainText('Hot Fuchsia');
    await expect(each(page)).toContainText('Magenta');
  });
});

test.describe('black and dark navy', () => {
  test('black at 1%: one line and one button that sets 4%, also with the keyboard', async ({ page }) => {
    await open(page, '000000');
    await expect(hint(page)).toContainText('For black, dye makers use about 4 g of dye for 100 g of yarn, and this recipe uses 1.0 g.');
    const button = hint(page).getByRole('button', { name: 'Set the depth to 4%' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#dos')).toHaveValue('4');
    await expect(hint(page)).toHaveCount(0);
    expect(await stock(page)).toEqual([400]);
    // The focus stays in the fold, and a screen reader hears the new depth (the fold "more").
    await expect(page.locator('[aria-controls="recipe-more"]')).toBeFocused();
    await expect(page.locator('[aria-live]', { hasText: 'Depth of shade 4%.' }).first()).toBeAttached();
  });

  test('navy gets the depth that gives 4 g of dye, and a lower depth brings the line back', async ({ page }) => {
    await open(page, '1B2A49');
    await hint(page).getByRole('button', { name: 'Set the depth to 7.5%' }).click();
    await expect(page.locator('#dos')).toHaveValue('7.5');
    await expect(hint(page)).toHaveCount(0);
    expect((await stock(page)).reduce((a, b) => a + b, 0)).toBeGreaterThan(390);
    await page.getByRole('button', { name: 'Lighter shade' }).click();
    await page.getByRole('button', { name: 'Lighter shade' }).click();
    await expect(hint(page)).toBeVisible();
  });

  test('other dark colors get no hint', async ({ page }) => {
    for (const hex of ['333333', '4A3B33', '5C1A1B', '0B3D2E', '2E1A47', 'FF6F61']) {
      await open(page, hex);
      await expect(page.locator('.hero .hex')).toHaveText('#' + hex);
      await expect(hint(page), hex).toHaveCount(0);
    }
  });
});

for (const width of [320, 1280])
  test(`at ${width} px the notes stay in the card and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await seedYarn(page);
    await open(page, '1B2A49');
    await setYarn(page, 400);
    await unfold(page, /recipe settings/);
    await expect(hint(page)).toBeVisible();
    await expect(each(page)).toBeVisible();
    // A closed fold has notes without a box.
    const out = await page.evaluate(() => {
      const card = document.querySelector('.pot-card').getBoundingClientRect();
      const boxes = [...document.querySelectorAll('.pot-card .note, .skein-share *')].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0);
      return boxes.filter((x) => x.r.right > card.right || x.r.left < card.left).map((x) => x.t);
    });
    expect(out).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const b of await count(page).getByRole('button').all()) expect(Math.round((await b.boundingBox()).height)).toBeGreaterThanOrEqual(44);
  });
