import { test, expect } from '@playwright/test';
import { typeHex as typeOnce, keepMoreOpen, saveTyped } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Recipe for a named color per yarn base.
const YARN = [
  { id: 'y-merino', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 },
  { id: 'y-sw', brand: 'Plain', name: 'Superwash DK', fibers: [{ id: 'sw-merino', pct: 100 }], weight: 'dk', g: 115, skeins: 2 },
];

test.beforeEach(async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && !r.url().includes('/api/errors') && api.push(r.url()));
  page.api = api;
  await page.addInitScript((y) => {
    if (!localStorage.getItem('yd.v1.yarn')) localStorage.setItem('yd.v1.yarn', JSON.stringify(y));
  }, YARN);
});
test.afterEach(async ({ page }) => {
  expect(page.api).toEqual([]);
});

async function namedEntry(page) {
  await page.goto('about:blank');
  await typeOnce(page, '#B03A2E');
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Brick');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await saveTyped(page);
  await expect(page.locator('.toast')).toContainText('Saved Brick');
  await page.goto('/#/journal');
  await page.getByTestId('journal-card').first().click();
  await expect(page.getByTestId('recipe-name')).toContainText('Brick');
}
const grams = (page, role) => page.getByTestId('stock-' + role).textContent();

test('keep a recipe per yarn base: factors change the dye lines, the color page lists it, the card opens with it', async ({ page }) => {
  await namedEntry(page);
  await expect(page.getByTestId('base-recipe-hint')).toContainText('Pick a yarn from your shelf to keep a Brick recipe');
  await page.selectOption('#ypick', 'y-merino');
  const card = page.getByTestId('base-recipe');
  await expect(card).toContainText('your recipe for Plain Merino Sock');
  await expect(card.getByRole('button', { name: 'Keep as the Brick recipe for Plain Merino Sock' })).toBeEnabled();
  const before = parseFloat(await grams(page, 'magenta'));
  await card.getByRole('button', { name: 'More magenta' }).click();
  await card.getByRole('button', { name: 'More magenta' }).click();
  await expect(page.getByTestId('k-magenta')).toHaveText('+10%');
  await expect.poll(async () => parseFloat(await grams(page, 'magenta'))).toBeGreaterThan(before);
  await page.fill('#dos', '1.5');
  await page.locator('#dos').blur();
  await card.getByRole('button', { name: 'Keep as the Brick recipe for Plain Merino Sock' }).click();
  await expect(page.locator('.toast')).toContainText('Kept the Brick recipe for Plain Merino Sock');
  await expect(card.getByRole('button', { name: 'This is your Brick recipe for Plain Merino Sock' })).toBeDisabled();
  const kept = await grams(page, 'magenta');
  // The color page lists the base; its row opens the card with the depth and the factor.
  await page.getByRole('link', { name: 'open its page' }).click();
  const row = page.getByTestId('base-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Plain Merino Sock');
  await expect(row).toContainText('depth 1.5%');
  await expect(row).toContainText('magenta +10%');
  await row.click();
  await expect(page.getByTestId('k-magenta')).toHaveText('+10%');
  await expect(page.locator('#dos')).toHaveValue('1.5');
  await expect(page.locator('#ypick')).toHaveValue('y-merino');
  expect(await grams(page, 'magenta')).toBe(kept);
  // Stored on the phone with rev 1.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.recipes')));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ baseKey: 'y-merino', base: 'Plain Merino Sock', dos: 1.5, k: { magenta: 1.1 }, rev: 1 });
});

test('a new base: copy from another base, the uptake line, and Undo of a keep', async ({ page }) => {
  await namedEntry(page);
  await page.selectOption('#ypick', 'y-merino');
  const card = page.getByTestId('base-recipe');
  await card.getByRole('button', { name: 'Less yellow' }).click();
  await card.getByRole('button', { name: /^Keep as/ }).click();
  await page.selectOption('#ypick', 'y-sw');
  await expect(card).toContainText('your recipe for Plain Superwash DK');
  await expect(page.getByTestId('k-yellow')).toHaveText('as the method');
  await page.selectOption('#copy-from', { label: 'Plain Merino Sock · depth 1%' });
  await expect(page.getByTestId('k-yellow')).toHaveText('−5%');
  await expect(card).toContainText('Copied from Plain Merino Sock. Keep it to use it on this yarn.');
  await expect(page.getByTestId('uptake-line')).toHaveText('Plain Superwash DK takes dye faster. Dye one skein first and tune this recipe.');
  await card.getByRole('button', { name: 'Keep as the Brick recipe for Plain Superwash DK' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.recipes')).length)).toBe(2);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.recipes')).length)).toBe(1);
  // Add a yarn base from the color page opens the card with no yarn picked.
  await page.getByRole('link', { name: 'open its page' }).click();
  await page.getByRole('link', { name: 'Add a yarn base' }).click();
  await expect(page.getByTestId('base-recipe-hint')).toBeVisible();
});

test('steppers stop at half and at double, keyboard only', async ({ page }) => {
  await namedEntry(page);
  await page.selectOption('#ypick', 'y-merino');
  const more = page.getByRole('button', { name: 'More magenta' });
  await more.focus();
  for (let i = 0; i < 21; i++) await page.keyboard.press('Enter');
  await expect(page.getByTestId('k-magenta')).toHaveText('+100%');
  await expect(more).toBeDisabled();
  const less = page.getByRole('button', { name: 'Less magenta' });
  await less.focus();
  for (let i = 0; i < 31; i++) await page.keyboard.press('Enter');
  await expect(page.getByTestId('k-magenta')).toHaveText('−50%');
  await expect(less).toBeDisabled();
});
