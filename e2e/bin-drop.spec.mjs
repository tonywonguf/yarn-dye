// A slow phone draws no frame between the last move of their finger and its lift. The card goes where the finger is at
// the lift, not where it was in the last frame. The page gets the pointer events (Playwright has no touch that moves in WebKit).
import { test, expect } from '@playwright/test';
import { SEED } from './frames/scenarios.mjs';

test.use({ serviceWorkers: 'block' });
const ID = SEED.journal.find((e) => !e.folderId).id;
const folderOf = (page) => page.evaluate((id) => JSON.parse(localStorage.getItem('yd.v1.journal')).find((e) => e.id === id).folderId, ID);

// The user holds the card until it is up. Then all moves come in one task, so no frame is between them.
async function holdCard(page) {
  await page.addInitScript((s) => {
    if (location.protocol === 'about:' || sessionStorage.seeded) return;
    sessionStorage.seeded = 1;
    for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v));
  }, SEED);
  await page.goto('/#/journal');
  // The card shows a moment before the journal listens. It listens when it keeps the menu of the browser away.
  await page.waitForFunction((id) => {
    const card = document.querySelector(`[data-entry-id="${id}"]`);
    return card && !card.dispatchEvent(new Event('contextmenu', { bubbles: true, cancelable: true }));
  }, ID);
  await page.evaluate((id) => {
    const middle = (e) => {
      const b = e.getBoundingClientRect();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const el = document.querySelector(`[data-entry-id="${id}"]`);
    const bin = document.querySelector('[data-bin-id]');
    scrollBy(0, bin.getBoundingClientRect().top - 120);
    const at = middle(el);
    window.__finger = (type, [x, y]) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    window.__places = { at, bin: middle(bin) };
    window.__finger('pointerdown', at);
  }, ID);
  await expect(page.locator('.drag-ghost')).toHaveCount(1);
}

test('the finger lifts on a bin before the next frame: the card goes in the bin', async ({ page }) => {
  await holdCard(page);
  const bin = await page.evaluate(() => {
    const { bin } = window.__places;
    window.__finger('pointermove', bin);
    window.__finger('pointerup', bin);
    return document.querySelector('[data-bin-id]').dataset.binId;
  });
  await expect(page.locator('.toast')).toContainText('Moved to');
  expect(await folderOf(page)).toBe(bin);
});

test('the finger leaves a bin and lifts before the next frame: the card stays in the journal', async ({ page }) => {
  await holdCard(page);
  await page.evaluate(() => window.__finger('pointermove', window.__places.bin));
  await expect(page.locator('.drop-target')).toHaveCount(1);
  await page.evaluate(() => {
    const { at } = window.__places;
    window.__finger('pointermove', [at[0], at[1] + 30]);
    window.__finger('pointerup', [at[0], at[1] + 30]);
  });
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(await folderOf(page)).toBeFalsy();
});
