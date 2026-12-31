import { test, expect } from '@playwright/test';
import { typeHex, keepMoreOpen } from './helpers.mjs';
import { settle } from './frames/run.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// The result sheet buttons stay above the tab bar without a scroll,
// and the sheet uses plain words (jar name first, no DOS, no CMYK line).
const LONG = 'Evening Kitchen Window Sunset';
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;

async function buttonsAboveTabBar(page) {
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const navTop = (await page.locator('.nav').boundingBox()).y;
  // One button.
  for (const b of [page.getByRole('link', { name: 'Get the recipe' })]) {
    const box = await b.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(navTop);
  }
}

for (const size of [{ width: 390, height: 659 }, null]) {
  test.describe(size ? '390x659' : 'project size', () => {
    if (size) test.use({ viewport: size });

    // The sheet has the color, its name and one button, with no grams.
    test('a long name: the button is above the tab bar, and the sheet has no grams', async ({ page }) => {
      await typeHex(page, '#6E5A4B');
      await page.getByTestId('name-btn').click();
      await page.fill('#color-name', LONG);
      await page.getByRole('button', { name: 'Save the name' }).click();
      await expect(page.getByTestId('name-btn')).toContainText(LONG);
      await page.evaluate(() => window.scrollTo(0, 0));
      await buttonsAboveTabBar(page);
      const sheet = page.locator('.sheet');
      await expect(sheet).not.toContainText('DOS');
      await expect(sheet).not.toContainText(/\d g\b/);
      await expect(sheet.locator('.pot')).toHaveCount(0);
      await expect(sheet.locator('.grab')).toHaveCount(0); // the sheet is a part of the screen: it does not drag
    });

    test('photo pick with the "it is my" chip: both buttons above the tab bar', async ({ page }) => {
      await page.goto('/#/');
      const pick = async () => {
        await page.getByTestId('file').setInputFiles(photo);
        await page.locator('.finder .tap-layer').click({ position: { x: 200, y: 100 } });
        await expect(page.getByTestId('name-btn')).toBeVisible();
      };
      await pick();
      await page.getByTestId('name-btn').click();
      await page.fill('#color-name', LONG);
      await page.getByRole('button', { name: 'Save the name' }).click();
      await page.goto('about:blank');
      await page.goto('/#/');
      await pick();
      await expect(page.getByTestId('own-chip')).toBeVisible();
      await settle(page); // the sheet rises 8 px
      await page.evaluate(() => window.scrollTo(0, 0));
      await buttonsAboveTabBar(page);
      // The sheet is part of the camera screen: the tab bar still works.
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await page.getByRole('link', { name: 'Journal' }).click();
      await expect(page).toHaveURL(/#\/journal/);
    });
  });
}

// The main button of the sheet is "Get the recipe".
test('screen rule: Get the recipe is the largest control of the sheet, at most 3 other actions', async ({ page }) => {
  await typeHex(page, '#6E5A4B');
  const r = await page.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const els = [...document.querySelectorAll('.sheet a, .sheet button, .sheet input')].filter(vis);
    const area = (e) => { const b = e.getBoundingClientRect(); return b.width * b.height; };
    const main = els.find((e) => /Get the recipe/.test(e.textContent));
    return { n: els.length, mainIsLargest: els.every((e) => e === main || area(e) < area(main)), names: els.map((e) => (e.getAttribute('aria-label') || e.textContent).trim()) };
  });
  expect(r.mainIsLargest, r.names.join(' | ')).toBe(true);
  expect(r.n - 1, r.names.join(' | ')).toBeLessThanOrEqual(3);
});

test.describe('small phone', () => {
  test.use({ viewport: { width: 390, height: 659 } });
  // The "Saved" message comes on the card. Its Undo is in view and above the tab bar.
  test('the Saved message on the card is in view, above the tab bar', async ({ page }) => {
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(photo);
    await page.locator('.finder .tap-layer').click({ position: { x: 200, y: 100 } });
    await page.getByRole('link', { name: 'Get the recipe' }).click();
    const toast = page.locator('.toast');
    await expect(toast).toContainText('Saved');
    await expect(toast.getByRole('button', { name: 'Undo' })).toBeInViewport();
    await toast.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    const t = await toast.boundingBox();
    expect(t.y + t.height).toBeLessThanOrEqual((await page.locator('.nav').boundingBox()).y);
  });
});
