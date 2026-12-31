import { test, expect } from '@playwright/test';
import { savePhoto } from './helpers.mjs';

// "in N bins" on My colors, the bins card, Add to bin with the photo, Undo.
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const shots = process.env.SHOTS;

test.beforeEach(async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && !r.url().includes('/api/errors') && api.push(r.url()));
  page.api = api;
});
test.afterEach(async ({ page }) => {
  expect(page.api).toEqual([]);
});

const card = (page) => page.getByTestId('color-card').filter({ hasText: 'Coral Dream' });
async function colorPage(page) {
  await page.goto('/#/journal/colors');
  await card(page).click();
  await expect(page.getByTestId('color-name')).toHaveText('Coral Dream');
}

test('add a named color to bins: count, list, same bin twice, new bin, undo; the original stays', async ({ page }) => {
  // A named color from a photo, saved to the journal (top level, no bin).
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await page.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Coral Dream');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText('Named Coral Dream');
  await savePhoto(page, { back: false });
  await expect(page.locator('.toast')).toContainText('Saved') /* point 3: the card saves itself and says "Saved" */;

  await page.goto('/#/journal/colors');
  await expect(card(page)).toContainText('not in a bin yet');
  await expect(page.locator('main')).not.toContainText(/\bpicks?\b/);

  // New bin from the sheet: a new entry with the photo goes in; the first entry stays at the top.
  await colorPage(page);
  await expect(page.getByTestId('color-bins')).toContainText('Not in a bin yet.');
  await page.getByRole('button', { name: 'Add to bin' }).click();
  await expect(page.getByRole('heading', { name: 'add Coral Dream to a bin' })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('top level')).toHaveCount(0);
  await page.getByTestId('new-bin-input').fill('Spring');
  await page.getByRole('button', { name: 'make and add' }).click();
  await expect(page.locator('.toast')).toContainText('Added Coral Dream to Spring');
  await expect(page.getByTestId('bin-row')).toHaveText(['Spring']);
  await expect(page.getByRole('button', { name: /more about this color/ })).toContainText('2 journal entries');
  await expect(page.locator('.pick-cell img')).toHaveCount(2);
  if (shots) await page.getByTestId('color-bins').screenshot({ path: `${shots}/${test.info().project.name}-color-bins.png` });

  // Same bin again: the row says so, and a tap still adds a second entry.
  await page.getByRole('button', { name: 'Add to bin' }).click();
  const spring = page.getByRole('dialog').locator('.move-row', { hasText: 'Spring' });
  await expect(spring).toContainText('already in this bin');
  if (shots) await page.waitForTimeout(700), await page.screenshot({ path: `${shots}/${test.info().project.name}-add-sheet.png` });
  await spring.click();
  await expect(page.locator('.toast')).toContainText('Added Coral Dream to Spring');
  await expect(page.getByRole('button', { name: /more about this color/ })).toContainText('3 journal entries');

  // A second bin, then Undo removes only that new entry.
  await page.getByRole('button', { name: 'Add to bin' }).click();
  await page.getByTestId('new-bin-input').fill('Fair');
  await page.getByRole('button', { name: 'make and add' }).click();
  await expect(page.getByTestId('bin-row')).toHaveCount(2);
  await page.goto('/#/journal/colors');
  await expect(card(page)).toContainText('in 2 bins');
  await colorPage(page);
  await page.getByRole('button', { name: 'Add to bin' }).click();
  await page.getByRole('dialog').locator('.move-row', { hasText: 'Fair' }).click();
  await expect(page.getByRole('button', { name: /more about this color/ })).toContainText('5 journal entries');
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /more about this color/ })).toContainText('4 journal entries');
  await expect(page.getByTestId('bin-row')).toHaveCount(2);

  // A tap on a bin opens it; the original entry is still at the top level.
  await page.getByTestId('bin-row').filter({ hasText: 'Spring' }).click();
  await expect(page).toHaveURL(/#\/journal\?f=/);
  await expect(page.getByTestId('journal-card')).toHaveCount(2);
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
});

test('undo after a new bin removes the entry and the bin', async ({ page }) => {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await page.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Coral Dream');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await savePhoto(page, { back: false });
  await colorPage(page);
  await page.getByRole('button', { name: 'Add to bin' }).click();
  await page.getByTestId('new-bin-input').fill('Gifts');
  await page.getByRole('button', { name: 'make and add' }).click();
  await expect(page.getByTestId('bin-row')).toHaveText(['Gifts']);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('bin-row')).toHaveCount(0);
  await page.goto('/#/journal');
  await expect(page.getByText('Gifts')).toHaveCount(0);
});
