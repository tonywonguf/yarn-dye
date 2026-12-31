import { test, expect } from '@playwright/test';
import { typeHex as typeOnce, deltaEHex, unfold, keepMoreOpen, saveTyped, savePhoto } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// A fresh camera screen for each pick (the result sheet covers the hex field).
async function typeHex(page, hex) {
  await page.goto('about:blank');
  await typeOnce(page, hex);
  await expect(page.getByTestId('hex')).toHaveText(hex);
}

// Named colors. Signed out: no /api call.
const SEA = '#9FD4C1';
const CLOSE = '#9BD0BD'; // d 0.99 from SEA
const NEAR = '#8CC1AE'; // d 4.88 from SEA (tolerance 3)

async function nameIt(page, name) {
  await page.getByTestId('name-btn').click();
  await expect(page.locator('#color-name')).toBeFocused();
  await page.fill('#color-name', name);
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText(`Named ${name}`);
}

test.beforeEach(async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && !r.url().includes('/api/errors') && api.push(r.url()));
  page.api = api;
});
test.afterEach(async ({ page }) => {
  expect(page.api).toEqual([]);
});

test('name a pick, save it, see the name on every screen, pick again, near pick, rename everywhere', async ({ page }) => {
  expect(deltaEHex(SEA, CLOSE)).toBeLessThan(3);
  expect(deltaEHex(SEA, NEAR)).toBeGreaterThan(3);
  expect(deltaEHex(SEA, NEAR)).toBeLessThan(6);
  await typeHex(page, SEA);
  await nameIt(page, 'Sea Glass');
  await expect(page.getByTestId('name-btn')).toContainText('Sea Glass');
  await expect(page.locator('.sheet .own-mark')).toBeVisible();
  await saveTyped(page);
  await expect(page.locator('.toast')).toContainText('Saved Sea Glass to your journal');
  // Journal card, move button, move sheet title
  await page.goto('/#/journal');
  const card = page.getByTestId('journal-card');
  await expect(card).toContainText('Sea Glass');
  await expect(card.locator('.own-mark')).toBeVisible();
  // No bins yet: no bin button on the card. The move sheet title is checked in gestures.spec.
  await expect(page.getByRole('button', { name: 'Move Sea Glass to a bin' })).toHaveCount(0);
  // Recipe card
  await card.click();
  await expect(page.getByTestId('recipe-name')).toContainText('Sea Glass');
  await expect(page.getByTestId('own-note')).toContainText('your color');
  // Pick again: their name. A near pick: the generic name and "near your".
  await typeHex(page, CLOSE);
  await expect(page.getByTestId('name-btn')).toContainText('Sea Glass');
  await typeHex(page, NEAR);
  await expect(page.getByTestId('name-btn')).not.toContainText('Sea Glass');
  await expect(page.getByTestId('near-line')).toContainText('near your Sea Glass');
  // Rename on the color page: every screen follows.
  await page.goto('/#/journal');
  await page.getByTestId('tab-colors').click();
  await expect(page.getByRole('heading', { level: 1, name: 'my colors' })).toBeVisible();
  await page.getByTestId('color-card').click();
  await expect(page.getByTestId('color-name')).toHaveText('Sea Glass');
  await expect(page.getByRole('button', { name: /more about this color/ })).toContainText('1 journal entry');
  const opener = page.getByRole('button', { name: 'Rename Sea Glass' });
  await opener.click();
  await page.fill('#rename-color', 'Harbor');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByTestId('color-name')).toHaveText('Harbor');
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toContainText('Harbor');
  await typeHex(page, SEA);
  await expect(page.getByTestId('name-btn')).toContainText('Harbor');
});

test('near-duplicate names: same name blocks, a close name warns, a removed color can come back', async ({ page }) => {
  await typeHex(page, SEA);
  await nameIt(page, 'Sea Glass');
  await typeHex(page, '#B03A2E');
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'sea  glass');
  await expect(page.locator('#color-name-warn .swap-on')).toContainText('You already have Sea Glass');
  await expect(page.getByRole('button', { name: 'Save the name' })).toBeDisabled();
  await page.fill('#color-name', 'Seaglass');
  await expect(page.locator('#color-name-warn .swap-on')).toContainText('Close to your Sea Glass');
  await expect(page.getByRole('button', { name: 'Save as a new color' })).toBeEnabled();
  await page.fill('#color-name', 'Brick');
  await expect(page.locator('#color-name-warn .swap-on')).toHaveCount(0); // no warning; its line keeps its place
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast')).toContainText('Named Brick');
  // A close color warns: a pick inside the tolerance of Sea Glass, named something else
  await typeHex(page, CLOSE);
  await page.getByTestId('name-btn').click(); // tier own: rename sheet for Sea Glass
  await expect(page.getByRole('heading', { name: 'rename Sea Glass' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('name-btn')).toBeFocused();
  // Remove with Undo, then remove again and bring it back from the name sheet
  await page.goto('/#/journal/colors');
  await page.getByTestId('color-card').filter({ hasText: 'Brick' }).click();
  await unfold(page, /more about this color/);
  await page.getByRole('button', { name: 'Remove this color' }).click();
  await expect(page.locator('.toast')).toContainText('Removed Brick');
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await unfold(page, /more about this color/);
  await expect(page.getByRole('button', { name: 'Remove this color' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove this color' }).click();
  await page.goto('/#/journal/colors');
  await expect(page.getByTestId('color-card')).toHaveCount(1);
  await typeHex(page, '#B03A2E');
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'brick');
  await page.getByRole('button', { name: 'Bring back Brick' }).click();
  await page.goto('/#/journal/colors');
  await expect(page.getByTestId('color-card')).toHaveCount(2);
});

test('low light: "maybe your" and the link chip; the tolerance chips change what counts', async ({ page }) => {
  const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
  const pick = async () => {
    await page.goto('about:blank');
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(photo);
    await page.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
    await expect(page.getByTestId('name-btn')).toBeVisible();
  };
  await pick();
  const conf = await page.getByTestId('conf').textContent();
  expect(conf).toMatch(/approximate|low|medium/);
  await nameIt(page, 'Coral Dream');
  await pick();
  await expect(page.getByTestId('own-line')).toContainText(/(maybe|looks like) your Coral Dream/);
  await page.getByTestId('own-chip').click();
  await expect(page.getByTestId('own-chip')).toHaveAttribute('aria-pressed', 'true');
  await savePhoto(page, { back: false });
  await expect(page.locator('.toast')).toContainText('Saved'); // point 3
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toContainText('Coral Dream');
  // The color page shows the photo it was picked from, and the poor-light note.
  await page.goto('/#/journal/colors');
  await page.getByTestId('color-card').click();
  await expect(page.getByText('Named in poor light')).toBeVisible();
  await expect(page.locator('.pick-cell img')).toHaveCount(1);
  await unfold(page, /more about this color/);
  await page.getByRole('button', { name: 'exact' }).click();
  await expect(page.getByRole('button', { name: 'exact' })).toHaveAttribute('aria-pressed', 'true');
});

test('long names wrap and are never cut; no sideways scroll at 320 px and 200 percent text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const long = 'Wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww'; // 60 characters, no space
  await typeHex(page, SEA);
  await nameIt(page, long);
  await saveTyped(page);
  // The save button is on the card now, so the card is the first screen here (point 2).
  for (const h of ['the recipe card', '/#/', '/#/journal', '/#/journal/colors']) {
    if (h === '/#/') {
      await page.goBack();
      await expect(page.getByRole('link', { name: 'Get the recipe' })).toBeVisible();
    } else if (h.startsWith('/')) await page.goto(h);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    if (h === 'the recipe card') {
      const undo = await page.locator('.toast button').boundingBox();
      expect(undo.x + undo.width, 'the button of the message').toBeLessThanOrEqual(320);
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, h).toBeLessThanOrEqual(0);
  }
  await page.getByTestId('color-card').click();
  await expect(page.getByTestId('color-name')).toHaveText(long);
  const box = await page.getByTestId('color-name').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, tov: getComputedStyle(el).textOverflow }));
  expect(box.sw).toBeLessThanOrEqual(box.cw + 1);
  expect(box.tov).not.toBe('ellipsis');
});

test('keyboard only, reduced motion: name a color and save it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await typeHex(page, SEA);
  await page.getByTestId('name-btn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#color-name')).toBeFocused();
  await page.keyboard.type('Sea Glass');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast')).toContainText('Named Sea Glass');
  await expect(page.getByTestId('name-btn')).toBeFocused();
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
});
