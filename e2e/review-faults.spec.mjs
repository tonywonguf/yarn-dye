// Faults of the error-only review.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { seed, entry, stored } from './fake-server.mjs';
import { tapImage, typeHex, unfold, keepMoreOpen, saveTyped } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const SEA = { id: 'k-sea', name: 'Sea', lab: [50, -20, -20], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T10:00:00.000Z' };

test('the grams of a sample stay when the user says that it is their color', async ({ page, context }) => {
  const { hexOfLab } = await import('../src/owncolor.js').then((m) => ({ hexOfLab: m.hexOf }));
  const near = hexOfLab({ ...SEA, lab: [51.5, -20, -20] });
  await seed(context, { 'yd.v1.colors': [{ ...SEA, tol: 1 }] });
  await typeHex(page, near);
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  await page.fill('#yarn', '200');
  await page.goBack();
  await page.getByRole('link', { name: /Get the recipe/ }).click(); // The sheet has no grams
  await expect(page.locator('#yarn')).toHaveValue('200');
  await page.goBack();
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', 'Lagoon');
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await saveTyped(page);
  await expect.poll(async () => (await stored(page, 'journal'))?.[0]?.settings.yarnG).toBe(200);
  // A new sample starts from their defaults.
  await typeHex(page, '#6E5A4B');
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  await expect(page.locator('#yarn')).toHaveValue('100');
});

test('a save that did not happen does not say saved', async ({ page }) => {
  // Each photo file takes 1500 ms, so the second save comes while the first one is still at work. The user goes back to
  // the camera between them, so the files take longer than in the test of a second tap.
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, ...a) {
      real.call(this, (b) => setTimeout(() => done(b), 1500), ...a);
    };
  });
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(PHOTO);
  await tapImage(page, 470, 240);
  // The card saves itself. The second card opens while the first save is still at
  // work. It must not say saved before its own entry is there, and then it must be saved too.
  const get = page.getByRole('link', { name: 'Get the recipe' });
  await get.click();
  await expect(page.getByTestId('recipe-name')).toBeVisible(); // the first card is there and saves
  await page.goBack();
  await tapImage(page, 200, 240);
  const second = await page.getByTestId('hex').textContent();
  await page.evaluate((hex) => {
    window.__looks = { before: 0, wrong: [] };
    const look = () => {
      if (!location.hash.startsWith('#/recipe') || !document.querySelector('[data-testid="recipe-name"]')) return;
      if (JSON.parse(localStorage.getItem('yd.v1.journal') || '[]').some((e) => e.hex === hex)) return;
      window.__looks.before++;
      const said = [...document.querySelectorAll('main button, .toast')].map((e) => e.getAttribute('aria-label') || e.textContent).filter((t) => /\bsaved\b|Remove from journal/i.test(t));
      window.__looks.wrong.push(...said);
    };
    const each = () => (look(), requestAnimationFrame(each));
    each();
  }, second);
  await get.click();
  await expect.poll(async () => (await stored(page, 'journal'))?.length, { timeout: 15_000 }).toBe(2);
  expect((await stored(page, 'journal'))[0].hex).toBe(second);
  await expect(page.locator('.toast')).toContainText('Saved');
  await expect(page.getByRole('button', { name: 'Remove from journal' })).toBeVisible();
  const looks = await page.evaluate(() => window.__looks);
  expect(looks.before).toBeGreaterThan(10); // the card was open for a time without its entry
  expect(looks.wrong).toEqual([]);
});

test('a shelf of 17 jars with a gap still gets a helpful jar', async ({ page, context }) => {
  const { roleOf } = await import('../src/mix.js');
  const { dyes } = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8'));
  const jars = dyes.map((d) => ({ ...d, id: `${d.brand} ${d.number}`, role: roleOf(d.hex) }));
  const few = (role, n) => jars.filter((d) => d.role === role).slice(0, n);
  await seed(context, { 'yd.v1.shelf': [...few('yellow', 6), ...few('magenta', 6), ...few('cyan', 4), ...few('black', 1)] });
  await page.goto('/#/shelf');
  await expect(page.getByText('17 jars')).toBeVisible();
  await expect(page.locator('.reach')).toContainText(/Adding .* Turquoise would reach about 55%\./, { timeout: 25_000 });
});

test('a new photo stops the white-card mode', async ({ page }) => {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(PHOTO);
  await page.getByRole('button', { name: 'white card' }).click();
  const picture = page.locator('.finder .tap-layer');
  await expect(picture).toHaveAttribute('aria-label', /^Tap the white card/);
  await page.getByTestId('file').setInputFiles(PHOTO);
  await expect(picture).toHaveAttribute('aria-label', /^Tap the yarn/); // the first photo is still there until the new one is read
  await tapImage(page, 470, 240);
  await expect(page.getByTestId('hex')).toBeVisible();
});

test('the yarn form refuses a number that the shelf cannot store', async ({ page }) => {
  await page.goto('/#/yarn/new');
  await page.fill('#yname', 'Rios');
  await page.fill('#yskeins', '1000');
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page.getByTestId('yarn-errors')).toContainText('Skeins on hand must be from 0 to 999.');
  await page.fill('#yskeins', '999');
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page.getByTestId('yarn-stock')).toContainText('999 skeins');
});

test('a photo that the user removed again leaves no unsaved form', async ({ page }) => {
  await page.goto('/#/yarn/new');
  await page.setInputFiles('[data-testid=yarn-file]', PHOTO);
  await unfold(page, 'more about this yarn');
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await page.locator('nav.nav a[href="#/shelf"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'my dye shelf' })).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.goto('/#/yarn/new');
  await expect(page.getByText('This yarn is not saved yet.')).toHaveCount(0);
});

test('done on an empty bin name makes no bin', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61', { folderId: 'f-shop' })], 'yd.v1.folders': [{ id: 'f-shop', name: 'Shop', parent: null }] });
  await page.goto('/#/recipe/FF6F61?j=c-1');
  await page.getByRole('button', { name: /move to bin/ }).click();
  await page.getByRole('textbox', { name: 'New bin name' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  expect((await stored(page, 'folders')).map((f) => f.name)).toEqual(['Shop']);
});

test('each id is on one element', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')], 'yd.v1.colors': [SEA] });
  for (const r of ['/#/color/k-sea', '/#/journal', '/#/recipe/FF6F61?j=c-1', '/#/shelf', '/#/yarn/new', '/#/profile', '/#/']) {
    await page.goto(r);
    await page.waitForTimeout(500);
    const twice = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
      return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
    });
    expect(twice, r).toEqual([]);
  }
});

test('the small text buttons are as tall as a finger', async ({ page }) => {
  await page.goto('/#/recipe/FF6F61');
  const link = page.getByRole('button', { name: 'How sure is this?' });
  await expect(link).toBeVisible();
  const ok = await link.evaluate((e) => {
    e.scrollIntoView({ block: 'center' });
    const b = e.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    return [-21, 21].every((d) => document.elementFromPoint(x, y + d)?.closest('button') === e);
  });
  expect(ok).toBe(true);
});

test('the links to privacy and terms open their pages on the dev server', async ({ page }) => {
  for (const name of ['Privacy', 'Terms']) {
    await page.goto('/#/profile');
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.locator('h1')).toContainText(name);
  }
});
