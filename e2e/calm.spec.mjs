import { test, expect } from '@playwright/test';
import { entry, seed } from './fake-server.mjs';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// One main action for each screen, the rest one tap away, and nothing lost.
const SEA = { id: 'k-sea', name: 'Sea Glass', lab: [77.5, -18.2, 4.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const LOT = { id: 'b-1', colorId: 'k-sea', baseKey: 'y-1', base: 'Merino Sock', at: '2026-12-18T10:00:00.000Z', lot: '1218-AB', lab: [74, -16, 8], target: [77.5, -18.2, 4.4], photoId: null };
const yarn = (n) => Array.from({ length: n }, (_, i) => ({ id: 'y-' + i, brand: 'Brand', name: i ? 'Base ' + i : 'Beach', fibers: [{ id: i ? 'merino' : 'cotton', pct: 100 }], weight: i ? 'dk' : 'sport', wpi: null, g: 100, len: 200, unit: 'yd', skeins: 2, photo: false, notes: '' }));
const stored = (page, k) => page.evaluate((x) => JSON.parse(localStorage.getItem('yd.v1.' + x)), k);
// The visible controls of the first view, without the tab bar, the back link and the yarn-ball button.
const controls = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main a, main button, main input, main select, main textarea')]
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 1 && b.height > 1 && b.top < innerHeight && b.bottom > 0 && !e.closest('.hdr-avatar, dialog, .sr-only, [hidden]') && !(e.getAttribute('aria-label') || '').startsWith('Back');
      })
      .map((e) => (e.dataset.testid || e.getAttribute('aria-label') || e.textContent || e.id).trim()),
  );
const inFirstView = (page, loc) => loc.evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector('nav.nav').getBoundingClientRect().top + 1);

test.describe('dye shelf', () => {
  test('a jar is one button, and the shelf shows no other control', async ({ page }) => {
    await page.goto('/#/shelf');
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
    const list = await controls(page);
    expect([...new Set(list)].sort()).toEqual(['add dye', 'jar-row', 'tab-dyes', 'tab-yarn']);
  });

  test('the jar sheet changes the role, and removes with Undo', async ({ page }) => {
    await page.goto('/#/shelf');
    await page.getByRole('button', { name: /643 Magenta/ }).click();
    const sheet = page.getByRole('dialog', { name: /643 Magenta/ });
    await expect(sheet.getByRole('button', { name: 'magenta', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: 'yellow', exact: true }).click();
    await expect(sheet.getByRole('button', { name: 'yellow', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect((await stored(page, 'shelf')).find((d) => d.number === '643').role).toBe('yellow');
    await expect(page.locator('section[aria-label="Yellow"]').getByTestId('jar-row')).toHaveCount(4);
    await sheet.getByRole('button', { name: 'Remove from shelf' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('jar-row')).toHaveCount(8);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
    expect((await stored(page, 'shelf')).find((d) => d.number === '643').role).toBe('yellow');
  });
});

test.describe('yarn shelf', () => {
  test('3 yarns: only the yarns; 9 yarns: one search that finds a fiber', async ({ page, context }) => {
    await seed(context, { 'yd.v1.yarn': yarn(3) });
    await page.goto('/#/shelf/yarn');
    await expect(page.getByTestId('yarn-row')).toHaveCount(3);
    expect([...new Set(await controls(page))].filter((x) => !/skein/.test(x)).sort()).toEqual(['add yarn', 'tab-dyes', 'tab-yarn']);
    await page.evaluate((l) => localStorage.setItem('yd.v1.yarn', JSON.stringify(l)), yarn(9));
    await page.reload();
    await page.getByRole('searchbox').fill('cotton');
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    await expect(page.getByTestId('yarn-count')).toHaveText('1 match of 9');
  });

  test('add a yarn with the short form', async ({ page }) => {
    await page.goto('/#/yarn/new');
    await expect(page.locator('#yarn-more')).toBeHidden();
    await expect(page.getByRole('button', { name: 'cotton' })).toHaveCount(0);
    await page.getByLabel('Yarn name').fill('Rios');
    await page.getByRole('button', { name: 'superwash merino' }).click();
    const save = page.getByRole('button', { name: 'Add to yarn shelf' });
    await save.click();
    await expect(page.getByTestId('yarn-row')).toContainText('100% superwash merino');
    await expect(page.getByTestId('yarn-stock')).toHaveText('1 skein · 100 g');
  });

  test('more fibers, and a fiber of the blend stays', async ({ page }) => {
    await page.goto('/#/yarn/new');
    await page.getByRole('button', { name: 'more fibers' }).click();
    await expect(page.getByRole('button', { name: 'superwash wool' })).toBeFocused(); // the first chip that was not there
    await page.getByRole('button', { name: 'cotton' }).click();
    await page.getByLabel('Yarn name').fill('Beach');
    await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
    await page.getByRole('link', { name: /Beach/ }).click();
    await expect(page.getByRole('button', { name: 'cotton' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'linen' })).toHaveCount(0);
  });

  test('the fold says what is filled in, and an error in it opens it', async ({ page, context }) => {
    await seed(context, { 'yd.v1.yarn': yarn(2) });
    await page.goto('/#/yarn/y-1');
    const fold = page.getByRole('button', { name: /more about this yarn/ });
    await expect(fold).toContainText('DK · 200 yd');
    await fold.click();
    await page.getByLabel('Length per skein').fill('abc');
    await fold.click();
    await expect(page.locator('#yarn-more')).toBeHidden();
    await page.getByRole('button', { name: 'Save yarn' }).click();
    await expect(page.getByTestId('yarn-errors')).toContainText('Length must be a number above 0.');
    await expect(page.getByLabel('Length per skein')).toBeVisible();
    await page.getByLabel('Length per skein').fill('20001');
    await fold.click();
    await expect(page.locator('#yarn-more')).toBeHidden();
    await page.getByRole('button', { name: 'Save yarn' }).click();
    await expect(page.getByTestId('yarn-errors')).toContainText('Length must be from 1 to 20000.');
    await expect(page.getByLabel('Length per skein')).toBeVisible();
  });
});

test.describe('recipe card', () => {
  test('a saved color shows its dye pot in the first view', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#B5532E', { note: 'two dips' })], 'yd.v1.yarn': yarn(2) });
    await page.goto('/#/recipe/B5532E?j=c-1');
    const line = page.getByTestId('pot-line').first();
    await expect(line).toBeVisible();
    expect(await inFirstView(page, line)).toBe(true);
    const order = await page.evaluate(() => ['.hero', '#yarn', '[data-testid="pot-line"]', '[data-testid="expect"]', '#ypick', '#recipe-settings', '[data-testid="ref-card"]', '#meta-grid'].map((q) => document.querySelector(q).compareDocumentPosition(document.querySelector('.btn.danger')) & 4 && [...document.querySelectorAll('*')].indexOf(document.querySelector(q))));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test('stock and rounding change the pot from recipe settings', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#B5532E')] });
    await page.goto('/#/recipe/B5532E?j=c-1');
    const fold = page.getByRole('button', { name: /recipe settings/ });
    await expect(fold).toContainText('1% stock · notebook');
    const pot = page.locator('[data-testid^="stock-"]').first();
    const before = parseFloat(await pot.textContent());
    await fold.click();
    await page.getByRole('textbox', { name: 'Stock' }).fill('2');
    await expect.poll(async () => parseFloat(await pot.textContent())).toBeLessThan(before);
    await page.getByRole('button', { name: 'precise', exact: true }).click();
    await expect(fold).toContainText('2% stock · precise');
  });

  test('color data still remembers its state, and the other ways to mix open', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#B5532E')] });
    await page.goto('/#/recipe/B5532E?j=c-1');
    await expect(page.getByTestId('mix-row').first()).toBeHidden();
    await page.getByRole('button', { name: /other ways to mix/ }).click();
    await expect(page.getByTestId('mix-row').first()).toBeVisible();
    await page.getByRole('button', { name: /color data/ }).click();
    await expect(page.getByTestId('meta-hex')).toHaveText('#B5532E');
    await page.reload();
    await expect(page.getByTestId('meta-hex')).toBeVisible();
    await expect(page.getByTestId('mix-row').first()).toBeHidden();
  });
});

test.describe('color page', () => {
  test('Log a batch is in the first view, and the rest is in the fold', async ({ page, context }) => {
    await seed(context, { 'yd.v1.colors': [SEA] });
    await page.goto('/#/color/k-sea');
    const log = page.getByRole('button', { name: 'Log a batch' });
    await expect(log).toBeVisible();
    expect(await inFirstView(page, log)).toBe(true);
    const rm = page.getByRole('button', { name: 'Remove this color' });
    await expect(rm).toBeHidden();
    await page.getByRole('button', { name: /more about this color/ }).click();
    await page.getByRole('button', { name: 'loose' }).click();
    expect((await stored(page, 'colors'))[0].tol).toBeGreaterThan(3);
    await rm.click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  });

  test('lot options hold copy, remove and target', async ({ page, context }) => {
    await seed(context, { 'yd.v1.colors': [SEA], 'yd.v1.batches': [LOT] });
    await page.goto('/#/color/k-sea');
    const row = page.getByTestId('batch-row');
    await expect(row.getByTestId('batch-label')).toContainText('1218-AB');
    await expect(row.getByRole('button', { name: 'Copy label' })).toBeHidden();
    await row.getByRole('button', { name: /lot options/ }).click();
    await expect(row.getByRole('button', { name: 'Make this batch the target' })).toBeVisible();
    await row.getByRole('button', { name: 'Remove lot 1218-AB' }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(row).toHaveCount(1);
  });
});
