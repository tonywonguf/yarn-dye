import { test, expect } from '@playwright/test';
import { settle } from './frames/run.mjs';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// The page behind a sheet stays drawn at each scroll place.
// The scroll lock put overflow: hidden on a body that is one screen high, so the page below the first screen went empty.
const E = {
  id: 'c1', name: 'rust', hex: '#B5532E', folderId: null, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex: '#B5532E', dos: 1, share: 100 }] }, hasThumb: false, hasCard: false,
};

// The share of pixels of the band above `top` (CSS px) that differ between two pictures, and the share that is not
// the color of the first pixel (an empty page gives 0).
const compare = (page, a, b, top) =>
  page.evaluate(
    async ([x, y, h]) => {
      const read = async (b64) => {
        const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
        const c = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
        const g = c.getContext('2d');
        g.drawImage(bmp, 0, 0);
        return g.getImageData(0, 0, bmp.width, Math.floor(h * devicePixelRatio)).data;
      };
      const [p, q] = [await read(x), await read(y)];
      let diff = 0;
      let drawn = 0;
      for (let i = 0; i < p.length; i += 4) {
        if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 24) diff++;
        if (Math.abs(q[i] - q[0]) + Math.abs(q[i + 1] - q[1]) + Math.abs(q[i + 2] - q[2]) > 60) drawn++;
      }
      return { diff: diff / (p.length / 4), drawn: drawn / (p.length / 4) };
    },
    [a.toString('base64'), b.toString('base64'), top],
  );

test('a sheet that opens lower on a page leaves the page behind it drawn', async ({ page }) => {
  await page.addInitScript((e) => localStorage.setItem('yd.v1.journal', JSON.stringify([e])), E);
  await page.goto('/#/recipe/B5532E?j=c1');
  await page.locator('[aria-controls="meta-grid"]').click();
  await settle(page);
  const cell = page.locator('.meta-cell').filter({ hasText: 'HEX' });
  await cell.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await settle(page);
  const y = await page.evaluate(() => scrollY);
  const before = await page.screenshot();
  await cell.click();
  await settle(page, { sheetOpen: true });
  // Without the scrim, the page above the sheet must be the same picture as before.
  await page.addStyleTag({ content: 'dialog::backdrop { opacity: 0 !important; transition: none !important; }' });
  const top = await page.evaluate(() => document.querySelector('dialog[open] .sheet-panel').getBoundingClientRect().top);
  // The band that the test compares must hold a part of the page below the first screen.
  expect(y + top).toBeGreaterThan((await page.evaluate(() => innerHeight)) + 150);
  const r = await compare(page, before, await page.screenshot(), top - 4);
  expect(r.drawn).toBeGreaterThan(0.02);
  expect(r.diff).toBeLessThan(0.02);
  // The page is still locked, and it stays at its place when the sheet closes.
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});
