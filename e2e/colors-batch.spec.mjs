import { test, expect } from '@playwright/test';
import { goRoute, tapImage, unfold } from './helpers.mjs';

// Log a batch of a named color, drift words, label line, make the target, Undo.
test.use({ serviceWorkers: 'block' });
const shot = async (page, name) => process.env.SHOTS_DIR && page.screenshot({ path: `${process.env.SHOTS_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;

// One named color "Coral Test" (anchor from a white-card pick) and one yarn on the shelf.
async function setup(page) {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
  await tapImage(page, 470, 240);
  await page.getByRole('button', { name: /Name this color/ }).click();
  await page.fill('#color-name', 'Coral Test');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('dialog.sheet-dlg[open]')).toHaveCount(0);
  await goRoute(page, '/#/yarn/new');
  await page.fill('#ybrand', 'Malabrigo');
  await page.fill('#yname', 'Rios');
  await page.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: 'wool', exact: true }).click();
  await page.getByLabel('wool', { exact: true }).fill('100');
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page).toHaveURL(/#\/shelf\/yarn$/);
  await goRoute(page, '/#/journal/colors');
  await page.getByTestId('color-card').first().click();
  await expect(page.getByTestId('color-name')).toHaveText('Coral Test');
}

async function logBatch(page, x, y = 240) {
  await page.getByRole('button', { name: 'Log a batch' }).click();
  await page.getByTestId('batch-bases').getByRole('button', { name: 'Malabrigo Rios' }).click();
  await expect(page.getByTestId('batch-banner')).toHaveText('Photograph it dry. Tap one even spot.');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
  await tapImage(page, x, y);
  await expect(page.getByTestId('batch-sheet')).toBeVisible();
  const words = await page.getByTestId('batch-sheet-words').textContent();
  await shot(page, 'batch-sheet-' + x);
  await page.getByRole('button', { name: 'Save this batch' }).click();
  await expect(page.getByTestId('color-name')).toHaveText('Coral Test');
  return words;
}

test('log a batch: on target, the label line, the count on my colors', async ({ page }) => {
  await setup(page);
  const words = await logBatch(page, 470);
  expect(words).toBe('on target');
  const row = page.getByTestId('batch-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('batch-words')).toHaveText('on target');
  await expect(row.getByTestId('batch-label')).toHaveText(/^Coral Test · lot \d{4}-[A-Z0-9]{2} · Malabrigo Rios · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  await expect(page.getByTestId('batch-steady')).toHaveText('1 of 1 on target');
  await expect(row.locator('img')).toBeVisible();
  await goRoute(page, '/#/journal/colors');
  await expect(page.getByTestId('color-card').first()).toContainText('1 batch');
});

test('an off batch says how it drifted; make it the target, then Undo', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await setup(page);
  const words = await logBatch(page, 300, 120);
  expect(words).not.toBe('on target');
  expect(words).toMatch(/^(a little off|off)(: .+)?$/);
  const row = page.getByTestId('batch-row');
  await expect(page.getByTestId('batch-steady')).toHaveText('0 of 1 on target');
  const before = await page.locator('.banner .hex').textContent();
  await unfold(row, 'lot options');
  await row.getByRole('button', { name: 'Make this batch the target' }).click();
  await expect(page.locator('.toast')).toContainText(/The target of Coral Test is now lot/);
  await expect(page.locator('.banner .hex')).not.toHaveText(before);
  // The old batch keeps its own target, so its words stay.
  await expect(row.getByTestId('batch-words')).toHaveText(words);
  await shot(page, 'batch-page');
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.banner .hex')).toHaveText(before);
  // Copy the label.
  await unfold(row, 'lot options');
  await row.getByRole('button', { name: 'Copy label' }).click();
  await expect(page.locator('.toast')).toContainText(/Copied the label|Could not copy/);
  // Remove, then Undo.
  await row.getByRole('button', { name: /^Remove lot/ }).click();
  await expect(page.getByTestId('batch-row')).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('batch-row')).toHaveCount(1);
});

test('batches survive a reload and their photo opens', async ({ page }) => {
  await setup(page);
  await logBatch(page, 470);
  await page.reload();
  await expect(page.getByTestId('batch-row')).toHaveCount(1);
  await page.getByTestId('batch-row').getByRole('button', { name: /See the photo of lot/ }).click();
  await expect(page.locator('dialog.viewer[open] img')).toBeVisible();
});

test('no yarn on the shelf: the chooser says to add one', async ({ page }) => {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, 470, 240);
  await page.getByRole('button', { name: /Name this color/ }).click();
  await page.fill('#color-name', 'Lone');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await goRoute(page, '/#/journal/colors');
  await page.getByTestId('color-card').first().click();
  await expect(page.getByTestId('poor-light')).toBeVisible();
  await page.getByRole('button', { name: 'Log a batch' }).click();
  await expect(page.locator('dialog.sheet-dlg[open]')).toContainText('Your yarn shelf is empty.');
});

test('a saved batch: back goes to my colors, and the gesture does not open the batch camera again', async ({ page }) => {
  await setup(page);
  await logBatch(page, 470);
  await expect(page.locator('[data-testid="screen-header"] .hdr-lead a')).toHaveAttribute('aria-label', 'Back to my colors');
  await page.goBack();
  await expect(page).toHaveURL(/#\/journal\/colors$/);
});
