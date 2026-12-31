// The recipe card with the dye jar. Runs on the two phone sizes, on desktop-1280,
// and in WebKit with the iPhone 15 device.
import { test, expect } from '@playwright/test';
import { readJar as jar, unfold, keepMoreOpen, openMore } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const THREE = '#/recipe/5E7F5A'; // cyan, yellow and black
const open = async (page, route = THREE) => {
  await page.goto('/' + route);
  await expect(page.locator('.jar-art')).toBeVisible();
};
// The switch of the dye method on (src/dye-steps.js); it is off in the app.
const withMethod = (page) => page.addInitScript(() => (globalThis.__ydDyeMethod = true));
// Words of the sample values: none of them is on a page, a card or a saved entry while the switch is off.
const SAMPLE = /citric|\bwater\b|\bliters?\b|Soak the yarn|Heat slowly|Let it cool|8[25]\s*°|then dye the yarn/i;
const grams = (page) => page.locator('[data-testid^="stock-"]').allTextContents();
const nums = async (page) => (await grams(page)).map((t) => parseFloat(t));

// Text boxes of the dye lines that cover another text box or leave the screen.
const badText = (page) =>
  page.evaluate(() => {
    const els = [...document.querySelectorAll('.pot-card .dye-line .grams, .pot-card .dye-line .swap-on .dye-name, .pot-card .dye-line .swap-on > span, .pot-card .dye-line .pinch, .pot-card .tick-ring')];
    const boxes = els.map((e) => ({ t: e.textContent.trim().slice(0, 20), r: e.getBoundingClientRect() }));
    const bad = [];
    boxes.forEach((a, i) => {
      if (a.r.left < 0 || a.r.right > innerWidth) bad.push(a.t + ' leaves the screen');
      boxes.slice(i + 1).forEach((b) => {
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 1 && y > 1) bad.push(`${a.t} covers ${b.t}`);
      });
    });
    const jarRight = document.querySelector('.jar-side').getBoundingClientRect().right;
    boxes.forEach((b) => b.r.left < jarRight - 0.5 && bad.push(b.t + ' is on the jar'));
    return bad;
  });

test.describe('dye jar', () => {
  for (const [hex, n] of [['808080', 1], ['FF6F61', 2], ['5E7F5A', 3]]) {
    test(`${n} dyes at 320 px: one layer and one line each, in order, no covered text`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page, `#/recipe/${hex}`);
      await expect(page.getByTestId('pot-line')).toHaveCount(n);
      await expect.poll(async () => (await jar(page)).lines.length).toBe(n);
      const j = await jar(page);
      for (let i = 1; i < n; i++) {
        expect(j.lines[i].from).toBeGreaterThan(j.lines[i - 1].from);
        expect(j.lines[i].to).toBeGreaterThan(j.lines[i - 1].to);
      }
      for (const l of j.layers) expect(l.h).toBeGreaterThanOrEqual(8);
      expect(await badText(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('the layers follow the grams, and each line ends at the middle of its dye line', async ({ page }) => {
    await open(page);
    const g = await nums(page);
    const j = await jar(page);
    const biggest = g.indexOf(Math.max(...g));
    expect(j.layers[biggest].h).toBe(Math.max(...j.layers.map((l) => l.h)));
    const mids = await page.evaluate(() => {
      const top = document.querySelector('.jar-art').getBoundingClientRect().top;
      return [...document.querySelectorAll('.dye-line')].map((li) => li.getBoundingClientRect().top + li.getBoundingClientRect().height / 2 - top);
    });
    j.lines.forEach((l, i) => expect(Math.abs(l.to - mids[i])).toBeLessThan(2));
  });

  test('a very small dye stays visible and says that it is a pinch', async ({ page }) => {
    await open(page, '#/recipe/FA1212');
    await unfold(page, /recipe settings/);
    await page.getByRole('button', { name: 'precise', exact: true }).click();
    // The open card says it in words, and its explainer is in the fold "more".
    await expect(page.locator('.pot-card .pinch').first()).toHaveText('a pinch, optional');
    await openMore(page);
    await expect(page.getByRole('button', { name: /^What is a pinch of/ }).first()).toBeVisible();
    const g = await nums(page);
    expect(Math.min(...g) / g.reduce((a, b) => a + b, 0)).toBeLessThan(0.05);
    const small = (await jar(page)).layers[g.indexOf(Math.min(...g))];
    expect(small.h).toBeGreaterThanOrEqual(8);
  });

  test('a screen reader gets each dye as text, and the drawing is hidden', async ({ page }) => {
    await open(page);
    const list = page.getByRole('list', { name: 'Dyes in the pot' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(list.getByRole('listitem').first()).toContainText(/\d\.\d\sg stock.*(Jacquard|Dharma).*g dye/);
    await expect(page.locator('.jar-side')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('button', { name: /^In the pot: .*g stock of / })).toHaveCount(3);
  });

  test('the check of a dye: a tap on its line sets it, new grams clear it', async ({ page }) => {
    await open(page);
    // The last dye is the largest one, so 10 g more yarn changes its grams also with notebook rounding.
    const tick = page.getByRole('button', { name: /^In the pot:/ }).last();
    await page.getByTestId('pot-line').last().locator('.swap-on .dye-name').click({ force: true });
    await expect(tick).toHaveAttribute('aria-pressed', 'true');
    await tick.click();
    await expect(tick).toHaveAttribute('aria-pressed', 'false');
    await tick.click();
    await page.getByRole('button', { name: '10 g more yarn' }).click();
    await expect(tick).toHaveAttribute('aria-pressed', 'false');
  });

  test('with reduced motion nothing on the card moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const d = await page.evaluate(() => ['.tick-ring', '.tick-ring .ic', '.box-step'].map((q) => getComputedStyle(document.querySelector(q)).transitionDuration));
    for (const x of d) expect(x).toBe('0s');
  });
});

test.describe('card', () => {
  test('the yarn and depth buttons change the grams, the water and the acid', async ({ page }) => {
    await withMethod(page);
    await open(page);
    const before = await nums(page);
    await expect(page.getByTestId('bath')).toContainText(/3\sliters water\s*3\sg citric acid/);
    await page.getByRole('button', { name: 'Deeper shade' }).click();
    await expect(page.locator('#dos')).toHaveValue('1.5');
    await expect.poll(async () => (await nums(page))[2]).toBeGreaterThan(before[2]);
    await page.getByRole('button', { name: 'Lighter shade' }).click();
    await expect(page.locator('#dos')).toHaveValue('1');
    for (let i = 0; i < 10; i++) await page.getByRole('button', { name: '10 g more yarn' }).click();
    await expect(page.locator('#yarn')).toHaveValue('200');
    await expect(page.getByTestId('bath')).toContainText(/6\sliters water\s*6\sg citric acid/);
    await page.getByRole('button', { name: '10 g less yarn' }).click();
    await expect(page.locator('#yarn')).toHaveValue('190');
  });

  test('the tag says the name, the hex and the expected result; the steps are in order', async ({ page }) => {
    await withMethod(page);
    await open(page);
    await expect(page.locator('.hero .hex')).toHaveText('#5E7F5A');
    await expect(page.getByTestId('expect-word')).not.toBeEmpty();
    await expect(page.locator('.dye-steps li p')).toHaveText([/Soak the yarn/, /Add the dye/, /Heat slowly to 85/, /Pour in the citric acid.*beside the yarn/, /Keep it at 85.*30 minutes, up to 60/, /Let it cool/]);
  });

  test('Save to journal is the largest control and stays above the tab bar', async ({ page, isMobile }) => {
    await open(page);
    const save = page.getByRole('button', { name: 'Save to journal' });
    const area = (l) => l.evaluate((e) => e.getBoundingClientRect().width * e.getBoundingClientRect().height);
    for (const name of ['Make a colorway', 'Share card']) expect(await area(save)).toBeGreaterThan(await area(page.getByRole('button', { name })));
    if (isMobile) {
      const gap = await page.evaluate(() => document.querySelector('nav.nav').getBoundingClientRect().top - document.querySelector('.save-bar .btn').getBoundingClientRect().bottom);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(24);
      await expect(save).toBeInViewport();
    }
    await save.click();
    await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
    await expect(page.getByTestId('ref-card')).toBeVisible();
  });

  test('share card gives an image of the recipe', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.canShare = () => true;
      navigator.share = async (d) => (window.__shared = { title: d.title, file: d.files[0].name, size: d.files[0].size });
    });
    await open(page);
    await page.getByRole('button', { name: 'Share card' }).click();
    await expect.poll(() => page.evaluate(() => window.__shared && window.__shared.size > 1000)).toBe(true);
    expect(await page.evaluate(() => window.__shared.file)).toMatch(/-5E7F5A\.png$/);
  });

  test('Make a colorway: a name, then a new bin whose mix has this color, with Undo', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Make a colorway' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('new colorway');
    await sheet.getByRole('textbox', { name: 'name' }).fill('rainy socks');
    await sheet.getByRole('button', { name: 'Make colorway' }).click();
    await expect(page).toHaveURL(/#\/journal\?f=/);
    await expect(page.getByRole('heading', { name: 'rainy socks' })).toBeVisible();
    await expect(page.getByTestId('journal-card')).toHaveCount(1);
    await expect(page.locator('main')).toContainText('#5E7F5A');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page).toHaveURL(/#\/journal$/);
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
  });

  test('by default no water, acid or step is on the card, in print, on the share card or in the journal', async ({ page }) => {
    await page.addInitScript(() => {
      window.__drawn = [];
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t, ...at) {
        window.__drawn.push(String(t));
        return draw.call(this, t, ...at);
      };
      navigator.canShare = () => true;
      navigator.share = async (d) => (window.__shared = d.files[0].size);
    });
    await open(page);
    await expect(page.getByTestId('bath')).toHaveCount(0);
    await expect(page.locator('.dye-steps')).toHaveCount(0);
    expect(await page.locator('body').textContent()).not.toMatch(SAMPLE);
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('body').innerText()).not.toMatch(SAMPLE);
    await page.emulateMedia({ media: null });
    await page.getByRole('button', { name: 'Share card' }).click();
    await expect.poll(() => page.evaluate(() => window.__shared > 1000)).toBe(true);
    const drawn = await page.evaluate(() => window.__drawn.join(' '));
    expect(drawn).toContain('5E7F5A');
    expect(drawn).not.toMatch(SAMPLE);
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
    const stored = await page.evaluate(() => localStorage.getItem('yd.v1.journal'));
    expect(stored).toContain('#5E7F5A');
    expect(stored).not.toMatch(/citric|water|liter|steps|bath/i);
  });

  test('on a wide screen without the dye steps: two columns, and no gap under the pot', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const box = (q) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().toJSON(), q);
    const [look, pot, rest, main] = [await box('.rc-look'), await box('.rc-pot'), await box('.rc-do'), await box('main.recipe')];
    expect(look.right).toBeLessThan(pot.left);
    expect(Math.abs(rest.left - pot.left)).toBeLessThanOrEqual(1);
    expect(rest.top - pot.bottom).toBeGreaterThanOrEqual(0);
    expect(rest.top - pot.bottom).toBeLessThan(32);
    // The two columns use the whole width: no third column is left empty.
    expect(main.right - pot.right).toBeLessThan(48);
    await expect(page.locator('.rc-look .save-bar')).toBeVisible();
  });

  test('with the switch on, a wide screen has three columns that do not cover each other', async ({ page }) => {
    await withMethod(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const x = await page.evaluate(() => ['.rc-look', '.rc-pot', '.rc-do'].map((q) => document.querySelector(q).getBoundingClientRect()).map((r) => [r.left, r.right, r.top]));
    expect(x[0][1]).toBeLessThan(x[1][0]);
    expect(x[1][1]).toBeLessThan(x[2][0]);
    await expect(page.locator('.rc-look .save-bar')).toBeVisible();
  });
});
