import { test, expect } from '@playwright/test';
import { unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const shots = process.env.SHOTS_DIR;
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, fullPage: true });
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.yarn') || '[]'));

async function addYarn(page, { brand, name, fibers, weight, g, len, skeins, unit }) {
  await page.goto('/#/shelf/yarn');
  await page.getByRole('link', { name: 'add yarn', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'add yarn' })).toBeVisible();
  await page.fill('#ybrand', brand);
  await page.fill('#yname', name);
  for (const [label, pct] of fibers) {
    const chip = page.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: label, exact: true });
    if (!(await chip.count())) await page.getByRole('button', { name: 'more fibers' }).click();
    await page.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: label, exact: true }).click();
    await page.getByLabel(label, { exact: true }).fill(String(pct));
  }
  if (weight || len != null) await unfold(page, /more about this yarn/);
  if (weight) await page.getByRole('group', { name: 'Yarn weight' }).getByRole('button', { name: weight, exact: true }).click();
  if (g != null) await page.fill('#yg', String(g));
  if (len != null) await page.fill('#ylen', String(len));
  if (unit === 'm') await page.getByRole('button', { name: 'meters' }).click();
  if (skeins != null) await page.fill('#yskeins', String(skeins));
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page).toHaveURL(/#\/shelf\/yarn$/);
}

test.describe('yarn shelf', () => {
  test('tabs, add with fiber blend and weight, persists after reload', async ({ page }) => {
    await page.goto('/#/shelf');
    await expect(page.getByTestId('tab-dyes')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('jar-row').first()).toBeVisible();
    await page.getByTestId('tab-yarn').click();
    await expect(page).toHaveURL(/#\/shelf\/yarn$/);
    await expect(page.getByTestId('tab-yarn')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('undyed yarn lives here')).toBeVisible();
    await shot(page, 'yarn-empty');
    // The nav keeps Shelf active on the yarn tab.
    await expect(page.locator('nav.nav a[href="#/shelf"]')).toHaveAttribute('aria-current', 'page');

    await page.goto('/#/yarn/new');
    // Blend must add up to 100 before it saves.
    await page.fill('#yname', 'Bare Stroll');
    await page.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: 'superwash merino', exact: true }).click();
    await page.getByLabel('superwash merino', { exact: true }).fill('75');
    await page.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: 'nylon', exact: true }).click();
    await expect(page.getByLabel('nylon', { exact: true })).toHaveValue('25');
    await page.getByLabel('nylon', { exact: true }).fill('15');
    await expect(page.getByTestId('blend-sum')).toHaveText('Blend is at 90%');
    await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
    // Error list gets focus; the one page live region reads it (no role=alert per form).
    await expect(page.getByTestId('yarn-errors')).toContainText('The blend is at 90%');
    await expect(page.getByTestId('yarn-errors')).toBeFocused();
    await expect(page.locator('#live')).toContainText('The blend is at 90%');
    expect(await stored(page)).toEqual([]);
    await page.getByLabel('nylon', { exact: true }).fill('25');
    await expect(page.getByTestId('blend-sum')).toHaveText('Blend: 75% superwash merino, 25% nylon');
    // Wraps per inch suggests a weight class.
    await unfold(page, /more about this yarn/);
    await page.fill('#ywpi', '14');
    await page.getByRole('button', { name: '14 wraps is about fingering. Use it' }).click();
    await expect(page.getByRole('group', { name: 'Yarn weight' }).getByRole('button', { name: 'fingering' })).toHaveAttribute('aria-pressed', 'true');
    await page.fill('#ybrand', 'Knit Picks');
    await page.fill('#yg', '100');
    await page.fill('#ylen', '462');
    await expect(page.getByText('= 422 m')).toBeVisible();
    await page.getByRole('button', { name: 'One skein more' }).click();
    await page.getByRole('button', { name: 'One skein more' }).click();
    await expect(page.locator('#yskeins')).toHaveValue('3');
    await page.locator('#ynotes').fill('sock base');
    await page.setInputFiles('[data-testid=yarn-file]', photo);
    await expect(page.locator('.yf-img')).toBeVisible();
    await shot(page, 'yarn-form');
    await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
    await expect(page).toHaveURL(/#\/shelf\/yarn$/);
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    await expect(page.getByTestId('yarn-row')).toContainText('Knit Picks Bare Stroll');
    await expect(page.getByTestId('yarn-row')).toContainText('fingering · 75% superwash merino, 25% nylon');
    await expect(page.getByTestId('yarn-stock')).toHaveText('3 skeins · 100 g · 462 yd');
    await expect(page.getByTestId('yarn-totals')).toHaveText('1 yarn · 3 skeins · 300 g');
    await expect(page.locator('.yarn-row img.yarn-thumb')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('yarn-stock')).toHaveText('3 skeins · 100 g · 462 yd');
    await expect(page.locator('.yarn-row img.yarn-thumb')).toBeVisible();
    const [y] = await stored(page);
    expect(y).toMatchObject({ brand: 'Knit Picks', name: 'Bare Stroll', weight: 'fingering', wpi: 14, g: 100, len: 462, unit: 'yd', skeins: 3, photo: true, notes: 'sock base' });
    expect(y.fibers).toEqual([{ id: 'sw-merino', pct: 75 }, { id: 'nylon', pct: 25 }]);
  });

  test('edit, search, delete with undo, autocomplete', async ({ page }) => {
    await addYarn(page, { brand: 'Malabrigo', name: 'Rios', fibers: [['superwash merino', 100]], weight: 'worsted', g: 100, len: 210, skeins: 3 });
    await addYarn(page, { brand: 'Lion', name: 'Kitchen Cotton', fibers: [['cotton', 100]], weight: 'worsted', g: 50, len: 80, unit: 'm', skeins: 2 });
    await addYarn(page, { brand: 'Malabrigo', name: 'Sock', fibers: [['superwash merino', 100]], weight: 'fingering', g: 100, len: 440, skeins: 1 });
    await expect(page.getByTestId('yarn-row')).toHaveCount(3);
    await expect(page.getByTestId('yarn-totals')).toHaveText('3 yarns · 6 skeins · 500 g');
    await shot(page, 'yarn-shelf');
    // A short shelf shows no search. From 9 yarns, one search finds a name, a fiber or a weight.
    await expect(page.locator('#yq')).toHaveCount(0);
    await page.evaluate(() => {
      const l = JSON.parse(localStorage.getItem('yd.v1.yarn'));
      const more = Array.from({ length: 6 }, (_, i) => ({ ...l.find((y) => y.name === 'Rios'), id: 'y-x' + i, brand: 'Filler', name: 'Base ' + i }));
      localStorage.setItem('yd.v1.yarn', JSON.stringify([...l, ...more]));
    });
    await page.reload();
    await expect(page.getByTestId('yarn-row')).toHaveCount(9);
    await page.fill('#yq', 'malabrigo');
    await expect(page.getByTestId('yarn-row')).toHaveCount(2);
    await page.fill('#yq', 'cotton');
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    await expect(page.getByTestId('yarn-row')).toContainText('Kitchen Cotton');
    await page.fill('#yq', 'fingering');
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    await expect(page.getByTestId('yarn-count')).toHaveText('1 match of 9');
    await page.evaluate(() => localStorage.setItem('yd.v1.yarn', JSON.stringify(JSON.parse(localStorage.getItem('yd.v1.yarn')).filter((y) => y.brand !== 'Filler'))));
    await page.reload();
    await expect(page.getByTestId('yarn-row')).toHaveCount(3);
    // Edit: brand suggestions come from their own entries.
    await page.getByRole('link', { name: /Malabrigo Rios/ }).click();
    await expect(page.getByRole('heading', { name: 'edit yarn' })).toBeVisible();
    expect(await page.locator('#ybrands option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['Malabrigo', 'Lion']);
    await page.getByRole('button', { name: 'One skein less' }).click();
    await page.getByRole('button', { name: 'Save yarn' }).click();
    await expect(page.getByTestId('yarn-row').filter({ hasText: 'Rios' }).getByTestId('yarn-stock')).toHaveText('2 skeins · 100 g · 210 yd');
    // Delete with undo.
    await page.getByRole('link', { name: /Lion Kitchen Cotton/ }).click();
    await page.getByRole('button', { name: 'Remove from shelf' }).click();
    await expect(page.getByTestId('yarn-row')).toHaveCount(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('yarn-row')).toHaveCount(3);
    await page.reload();
    await expect(page.getByTestId('yarn-row')).toHaveCount(3);
    // Delete from the edit page.
    await page.getByRole('link', { name: /Malabrigo Sock/ }).click();
    await page.getByRole('button', { name: 'Remove from shelf' }).click();
    await expect(page).toHaveURL(/#\/shelf\/yarn$/);
    await expect(page.getByTestId('yarn-row')).toHaveCount(2);
  });

  test('recipe card picks a yarn, fills grams, warns about fibers, marks skeins as dyed with undo', async ({ page }) => {
    await addYarn(page, { brand: 'Malabrigo', name: 'Rios', fibers: [['superwash merino', 100]], weight: 'worsted', g: 100, len: 210, skeins: 3 });
    await addYarn(page, { brand: 'Studio', name: 'Half Cotton', fibers: [['merino', 50], ['cotton', 50]], weight: 'DK', g: 50, len: 120, skeins: 4 });
    await page.goto('/#/recipe/FF6F61');
    await expect(page.locator('#yarn')).toHaveValue('100');
    await page.selectOption('#ypick', { label: 'Malabrigo Rios · 3 left' });
    await expect(page.getByTestId('yarn-grams')).toHaveText('1 × 100 g = 100 g');
    const one = parseFloat(await page.getByTestId('stock-magenta').textContent());
    await page.getByRole('button', { name: 'One skein more' }).click();
    await expect(page.getByTestId('yarn-grams')).toHaveText('2 × 100 g = 200 g');
    await expect(page.locator('#yarn')).toHaveValue('200');
    // The recipe follows the grams: twice the yarn, about twice the stock.
    await expect.poll(async () => Math.abs(parseFloat(await page.getByTestId('stock-magenta').textContent()) - 2 * one)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('fiber-fast')).toContainText('Superwash merino takes acid dye fast');
    await page.getByRole('button', { name: 'Which yarn takes acid dye?' }).click();
    await expect(page.getByRole('dialog')).toContainText('Cotton, linen, hemp');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    if (shots) await page.getByTestId('yarn-pick').screenshot({ path: `${shots}/${test.info().project.name}-recipe-yarn.png` });
    await page.getByRole('button', { name: 'Mark 2 skeins as dyed' }).click();
    await expect(page.getByTestId('dyed-note')).toHaveText('Marked 2 skeins as dyed. 1 left.');
    expect((await stored(page)).find((y) => y.name === 'Rios').skeins).toBe(1);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await stored(page)).find((y) => y.name === 'Rios').skeins).toBe(3);
    await expect(page.getByRole('button', { name: 'Mark 2 skeins as dyed' })).toBeVisible();
    // A cotton blend warns that part of the yarn will not take the dye.
    await page.selectOption('#ypick', { label: 'Studio Half Cotton · 4 left' });
    await expect(page.getByTestId('yarn-grams')).toHaveText('2 × 50 g = 100 g');
    await expect(page.getByTestId('fiber-part')).toHaveText('About 50% of this yarn is cotton, which acid dye does not color. Expect a lighter, heathered result.');
    // Using it all: never below zero.
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'One skein more' }).click();
    await page.getByRole('button', { name: 'One skein more' }).click();
    await expect(page.getByText('You have 4 on the shelf.')).toBeVisible();
    await page.getByRole('button', { name: 'Mark 6 skeins as dyed' }).click();
    await expect(page.getByTestId('dyed-note')).toHaveText('Marked 6 skeins as dyed. 0 left.');
    await page.goto('/#/shelf/yarn');
    await expect(page.getByTestId('yarn-row').filter({ hasText: 'Half Cotton' }).getByTestId('yarn-stock')).toHaveText('used up · 50 g · 120 yd');
  });

  test('empty yarn shelf: recipe card points to it; all cotton says acid dye will not color it', async ({ page }) => {
    await page.goto('/#/recipe/FF6F61');
    await expect(page.getByText('Keep undyed yarn on your')).toBeVisible();
    await page.getByRole('link', { name: 'yarn shelf' }).click();
    await expect(page).toHaveURL(/#\/shelf\/yarn$/);
    await addYarn(page, { brand: 'Lion', name: 'Kitchen Cotton', fibers: [['cotton', 100]], weight: 'worsted', g: 50, len: 80, unit: 'm', skeins: 2 });
    await expect(page.getByTestId('yarn-stock')).toHaveText('2 skeins · 50 g · 80 m');
    await page.goto('/#/recipe/FF6F61');
    await page.selectOption('#ypick', { label: 'Lion Kitchen Cotton · 2 left' });
    await expect(page.getByTestId('fiber-none')).toHaveText('Acid dye will not color this yarn. Cotton needs a fiber-reactive dye instead.');
  });
});
