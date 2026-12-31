// The switch of "See it knitted": everybody has the button, and /?knitted=0 takes it from one phone (src/knitted-switch.js).
import { test, expect } from '@playwright/test';
import { seed } from './fake-server.mjs';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const RECIPE = '#/recipe/B5532E';
const COLOR = '#/color/k-sea';
const button = (page) => page.getByTestId('see-knitted');
test.beforeEach(({ context }) => seed(context, { 'yd.v1.colors': [{ id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }] }));

test('a usual start: the button is on the recipe card and on the color page, and no file of the preview loads before a touch', async ({ page }) => {
  const files = [];
  page.on('request', (r) => /preview-|knit/.test(new URL(r.url()).pathname) && files.push(r.url()));
  await page.goto('/' + RECIPE);
  await expect(button(page)).toBeVisible();
  await page.goto('/' + COLOR);
  await expect(button(page)).toBeVisible();
  await page.waitForTimeout(2500); // the other parts come when the browser is idle
  expect(files).toEqual([]);
  await button(page).click();
  await expect(page.getByTestId('pv-item')).toBeVisible();
  expect(files.length).toBeGreaterThan(0);
});

test('/?knitted=0 takes it from this phone, also at the next start, and /?knitted=1 brings it back', async ({ page }) => {
  await page.goto('/?knitted=0' + RECIPE);
  await expect(page.getByRole('button', { name: 'Make a colorway' })).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await page.goto('about:blank');
  await page.goto('/' + COLOR);
  await expect(page.getByTestId('color-name')).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await page.goto('/?knitted=1' + COLOR);
  await expect(button(page)).toBeVisible();
  await page.goto('about:blank');
  await page.goto('/' + RECIPE);
  await expect(button(page)).toBeVisible();
});
