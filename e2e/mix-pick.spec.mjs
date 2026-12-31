// Pick another mix on the recipe card. Runs on the two phone sizes, on desktop-1280,
// and in WebKit with the iPhone 15 device where that browser is installed.
import { test, expect } from '@playwright/test';
import { dyeNames as names, readJar, removeJar, typeHex, unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const CORAL = '#/recipe/FF6F61'; // four mixes: the last two have another magenta, and another predicted color
const PICKED = { magenta: 'Jacquard 643', yellow: 'Jacquard 601' };
const YARN = [{ id: 'y-1', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
const ent = (id, name, hex, folderId, x = {}) => ({
  id, name, hex, folderId, savedAt: '2026-12-11T10:00:00.000Z', mix: 'M 0.2 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook', ...x }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 1, share: 100 }] }, hasThumb: false, hasCard: false,
});

const seed = (page, lists) =>
  page.addInitScript((s) => {
    if (localStorage.getItem('yd.v1.seeded')) return;
    localStorage.setItem('yd.v1.seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v));
  }, lists);
const open = async (page, route = CORAL) => {
  await page.goto('/' + route);
  await expect(page.locator('.jar-art')).toBeVisible();
};
// No fold moves and no color fades.
const still = (page) => page.waitForFunction(() => !document.querySelector('[style*="will-change"]') && document.getAnimations().every((a) => a.playState !== 'running'));
const FOLD = /other ways to mix this color/;
const rows = (page) => page.getByTestId('mix-row');
const grams = (page) => page.locator('[data-testid^="stock-"]').allTextContents();
const layers = async (page) => (await readJar(page)).layers.map((l) => l.fill);
const pick = async (page, i) => {
  await unfold(page, FOLD);
  await still(page);
  await rows(page).nth(i).click();
  await expect(rows(page).nth(i).getByRole('radio')).toBeChecked();
};
// The verdict under the two circles is the one place with these words.
const expected = (page) => page.getByTestId('expect-word').allInnerTexts();
const back = (page) => page.getByRole('button', { name: 'Back to the best match' });
const journal = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]'));
const BEST = ['620 Hot Fuchsia', '445 Fluorescent Lemon'];
const THIRD = ['643 Magenta', '601 Sun Yellow'];

test('a pick changes the jar, the dyes, the predicted color and the words, and one tap goes back', async ({ page }) => {
  await open(page);
  const g = await grams(page);
  const jar = await layers(page);
  const words = await expected(page);
  expect(await names(page)).toEqual(BEST);
  await expect(page.locator('.mix-pick .swap-on')).toHaveText('3 more from your shelf');
  await expect(rows(page).first()).toBeHidden();
  await expect(back(page)).toHaveCount(0);
  await unfold(page, FOLD);
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).first()).toContainText('best match · ');
  await expect(rows(page).first().getByRole('radio')).toBeChecked();
  await expect(rows(page).nth(1)).toContainText('same result as the best match');
  await expect(page.locator('.compare .swatch').last()).toBeVisible();

  await pick(page, 2);
  expect(await names(page)).toEqual(THIRD);
  expect(await grams(page)).toEqual(g); // the method gives the grams, not the jar
  expect((await layers(page)).join()).not.toBe(jar.join());
  // The verdict says it one time.
  await expect(page.getByTestId('expect-word')).toContainText('clearly different');
  await expect(page.locator('.mix-pick .swap-on')).toHaveText('Back to the best match');

  await back(page).click();
  await expect(rows(page).first().getByRole('radio')).toBeChecked();
  expect(await names(page)).toEqual(BEST);
  expect(await expected(page)).toEqual(words);
  expect(await layers(page)).toEqual(jar);
  await expect(back(page)).toHaveCount(0);
});

test('the pick stays after a reload, in the journal, and with other grams, depth and rounding', async ({ page }) => {
  await open(page);
  await pick(page, 2);
  await page.reload();
  await expect.poll(() => names(page)).toEqual(THIRD);
  // The fold is closed, and the way back is there.
  await expect(rows(page).first()).toBeHidden();
  await expect(back(page)).toBeVisible();
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
  expect((await journal(page))[0].settings.jars).toEqual(PICKED);
  await page.goto('/#/journal');
  await page.getByTestId('journal-card').first().click();
  await expect.poll(() => names(page)).toEqual(THIRD);

  await page.fill('#yarn', '400');
  await page.locator('#yarn').blur();
  await page.getByRole('button', { name: 'Deeper shade' }).click();
  await unfold(page, /recipe settings/);
  await page.getByRole('button', { name: 'precise', exact: true }).click();
  expect(await names(page)).toEqual(THIRD);

  // A new pick on the saved card is in the journal at once, and no pick removes the field.
  await pick(page, 1);
  await expect.poll(async () => (await journal(page))[0].settings.jars).toEqual({ magenta: 'Jacquard 620', yellow: 'Jacquard 601' });
  await back(page).click();
  await expect.poll(async () => 'jars' in (await journal(page))[0].settings).toBe(false);
  await page.reload();
  await expect.poll(() => names(page)).toEqual(BEST);
});

test('the pick belongs to its color: another color starts with its best match', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^In the pot: .*620 Hot Fuchsia/ }).click();
  await pick(page, 2);
  await page.evaluate(() => (location.hash = '#/recipe/B5532E'));
  await expect.poll(() => names(page)).toEqual([...BEST, '476 Toner Black']);
  await expect(back(page)).toHaveCount(0);
  await pick(page, 2);
  await expect(page.getByTestId('in-pot')).toHaveCount(0); // the Hot Fuchsia is in the pot of the other color
  await back(page).click();
  await page.goBack();
  await expect.poll(() => names(page)).toEqual(THIRD);
});

test('a look at the camera and back keeps the mix of a sample', async ({ page }) => {
  await typeHex(page, '#FF6F61');
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  await pick(page, 2);
  await page.locator('nav.nav a[href="#/"]').click();
  // The card shows the same mix (the result sheet has no dye pots).
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  await expect.poll(() => names(page)).toEqual(THIRD);
});

test('the share card shows the dyes that the user picked', async ({ page }) => {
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
  await pick(page, 2);
  await page.getByRole('button', { name: 'Share card' }).click();
  await expect.poll(() => page.evaluate(() => window.__shared > 1000)).toBe(true);
  const drawn = await page.evaluate(() => window.__drawn.join(' '));
  expect(drawn).toContain('643 Magenta');
  expect(drawn).toContain('601 Sun Yellow');
  expect(drawn).not.toContain('Hot Fuchsia');
});

test('mark as dyed keeps the mix of that day, also when a closer jar comes later', async ({ page }) => {
  await seed(page, { yarn: YARN, journal: [ent('c-1', 'Coral', '#FF6F61', null)] });
  // On that day the user has no Hot Fuchsia.
  await page.goto('/#/shelf');
  await removeJar(page, 'True Turquoise'); // a change writes the shelf to the storage
  const later = await page.evaluate(() => localStorage.getItem('yd.v1.shelf'));
  await removeJar(page, 'Hot Fuchsia');
  await open(page, CORAL + '?j=c-1');
  await page.selectOption('#ypick', 'y-1');
  await pick(page, 1);
  await page.getByRole('button', { name: 'Mark 1 skein as dyed' }).click();
  await expect(page.getByTestId('dyed-note')).toContainText('Marked 1 skein as dyed. 3 left.');
  expect((await journal(page))[0].settings.jars).toEqual({ magenta: 'Jacquard 643', yellow: 'Dharma 445' });
  // The best match is a mix of that day too: it is written down when the user dyes with it.
  await back(page).click();
  await expect.poll(async () => 'jars' in (await journal(page))[0].settings).toBe(false);
  await page.reload();
  await page.selectOption('#ypick', 'y-1');
  await page.getByRole('button', { name: 'Mark 1 skein as dyed' }).click();
  const best = (await names(page)).join();
  await expect.poll(async () => (await journal(page))[0].settings.jars && (await journal(page))[0].settings.jars.magenta).toBe('Jacquard 643');
  const words = await page.getByTestId('expect-word').textContent();
  await page.evaluate((v) => localStorage.setItem('yd.v1.shelf', v), later);
  await page.reload();
  await expect(back(page)).toBeVisible(); // Hot Fuchsia is closer, one tap away
  expect((await names(page)).join()).toBe(best);
  await expect(page.getByTestId('expect-word')).toHaveText(words);
  await back(page).click();
  expect(await names(page)).toEqual(BEST);
});

test('a picked jar leaves the shelf: the best match with a message, and Undo brings the pick back', async ({ page }) => {
  await seed(page, { journal: [ent('c-1', 'Coral', '#FF6F61', null, { jars: PICKED })] });
  await open(page, CORAL + '?j=c-1');
  await expect.poll(() => names(page)).toEqual(THIRD);
  await page.goto('/#/shelf');
  await removeJar(page, 'Magenta');
  await page.evaluate(() => (location.hash = '#/recipe/FF6F61?j=c-1'));
  await expect(page.getByTestId('mix-gone')).toContainText('The magenta jar that you picked is not on your shelf now. This is the best match.');
  expect(await names(page)).toEqual(BEST);
  expect((await journal(page))[0].settings.jars).toEqual(PICKED); // nothing is lost without their
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => names(page)).toEqual(THIRD);
  await expect(page.getByTestId('mix-gone')).toHaveCount(0);
  // Without the jar again, the user keeps the best match, and the message goes away.
  await page.evaluate(() => (location.hash = '#/shelf'));
  await removeJar(page, 'Magenta');
  await page.evaluate(() => (location.hash = '#/recipe/FF6F61?j=c-1'));
  await page.getByRole('button', { name: 'Keep the best match' }).click();
  await expect(page.getByTestId('mix-gone')).toHaveCount(0);
  expect('jars' in (await journal(page))[0].settings).toBe(false);
});

test('a dye that is in the pot already is not forgotten after another pick', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^In the pot: .*620 Hot Fuchsia/ }).click();
  await pick(page, 2);
  await expect(page.getByTestId('in-pot')).toHaveText('Also in the pot: 620 Hot Fuchsia.');
  await expect(page.getByRole('button', { name: /^In the pot: / }).first()).toHaveAttribute('aria-pressed', 'false');
  await back(page).click();
  await expect(page.getByTestId('in-pot')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^In the pot: .*620 Hot Fuchsia/ })).toHaveAttribute('aria-pressed', 'true');
});

test('the mix of a color shows in the mix of its bin', async ({ page }) => {
  const style = { style: 'gradient', mix: { parts: [{ id: 'm1', entryId: 'c-1', share: 50, hex: '#FF6F61' }, { id: 'm2', entryId: 'c-2', share: 50, hex: '#B5532E' }] } };
  await seed(page, { journal: [ent('c-1', 'Coral', '#FF6F61', 'f-1', { jars: PICKED }), ent('c-2', 'Rust', '#B5532E', 'f-1')], folders: [{ id: 'f-1', name: 'sunset', parent: null, ...style }] });
  await page.goto('/#/journal?f=f-1');
  const dyes = page.getByTestId('mix-dyes');
  await expect(dyes).toHaveCount(2);
  await expect(dyes.first()).toContainText('643 Magenta');
  await expect(dyes.first()).toContainText('601 Sun Yellow');
  await expect(dyes.nth(1)).toContainText('620 Hot Fuchsia');
});

test('a new colorway from the card has the mix that the user picked', async ({ page }) => {
  await open(page);
  await pick(page, 2);
  await page.getByRole('button', { name: 'Make a colorway' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Reef');
  await page.keyboard.press('Enter');
  const dyes = page.getByTestId('mix-dyes');
  await expect(dyes).toHaveCount(1);
  await expect(dyes).toContainText('643 Magenta');
  await expect(dyes).not.toContainText('Hot Fuchsia');
});

test('their recipe for a yarn base keeps the mix', async ({ page }) => {
  const coral = { id: 'k-coral', name: 'Coral', lab: [67.3, 52.8, 33.6], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
  await seed(page, { yarn: YARN, colors: [coral] });
  await page.goto('/#/color/k-coral');
  await page.locator('a[href*="?c=k-coral"]').first().click();
  await expect(page.locator('.jar-art')).toBeVisible();
  await page.selectOption('#ypick', 'y-1');
  await pick(page, 2);
  await page.getByTestId('base-recipe').getByRole('button', { name: /^Keep as the Coral recipe/ }).click();
  await expect(page.locator('.toast')).toContainText('Kept the Coral recipe');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.recipes'))[0].jars);
  expect(kept).toEqual(PICKED);
  // Another day: the color page opens the card for this base with the same mix.
  await page.goto('/#/color/k-coral');
  await page.getByTestId('base-row').click();
  await expect.poll(() => names(page)).toEqual(THIRD);
  // The best match over a kept mix is a pick too: a reload keeps it, and the recipe stays as it was kept.
  await back(page).click();
  await expect.poll(() => names(page)).toEqual(BEST);
  await page.reload();
  await page.selectOption('#ypick', 'y-1');
  await expect.poll(() => names(page)).toEqual(BEST);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.recipes'))[0].jars)).toEqual(PICKED);
  await expect(page.getByTestId('base-recipe').getByRole('button', { name: /^Keep as the Coral recipe/ })).toBeEnabled();
});

test('another yarn base takes the mix of its recipe, and a copy of a recipe copies the mix', async ({ page }) => {
  const coral = { id: 'k-coral', name: 'Coral', lab: [67.3, 52.8, 33.6], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
  const recipe = { id: 'k-coral~y-1', colorId: 'k-coral', baseKey: 'y-1', base: 'Plain Merino Sock', dos: 2, k: {}, rev: 1, jars: PICKED };
  await seed(page, { yarn: [...YARN, { ...YARN[0], id: 'y-2', name: 'Bulky' }], colors: [coral], recipes: [recipe] });
  await page.goto('/#/color/k-coral');
  await page.locator('a[href$="?c=k-coral"]').first().click();
  await expect(page.locator('.jar-art')).toBeVisible();
  await pick(page, 1);
  await page.selectOption('#ypick', 'y-1');
  await expect.poll(() => names(page)).toEqual(THIRD);
  await expect(page.locator('#dos')).toHaveValue('2');
  // A base with no recipe: the mix stays until the user copies one.
  await back(page).click();
  await page.selectOption('#ypick', 'y-2');
  await expect.poll(() => names(page)).toEqual(BEST);
  await page.selectOption('#copy-from', { index: 1 });
  await expect.poll(() => names(page)).toEqual(THIRD);
});

test('with the keyboard: open, move with the arrow keys, and the focus stays in the card', async ({ page }) => {
  await open(page);
  const fold = page.getByRole('button', { name: FOLD });
  await fold.focus();
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toBeVisible();
  await rows(page).first().getByRole('radio').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(2).getByRole('radio')).toBeChecked();
  await expect(rows(page).nth(2).getByRole('radio')).toBeFocused();
  expect(await names(page)).toEqual(THIRD);
  await back(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => names(page)).toEqual(BEST);
  await expect(fold).toBeFocused();
});

test('a screen reader gets the choice as radio buttons, and hears the new mix one time', async ({ page }) => {
  await open(page);
  await unfold(page, FOLD);
  const group = page.getByRole('radiogroup', { name: 'Ways to mix this color' });
  await expect(group.getByRole('radio')).toHaveCount(4);
  await expect(group.getByRole('radio', { name: '620 Hot Fuchsia, 601 Sun Yellow: same result as the best match' })).toHaveCount(1);
  await pick(page, 2);
  await expect(page.locator('#live')).toHaveText('In the pot now: 643 Magenta, 601 Sun Yellow. Clearly different from your target. Dye a small test skein first.');
});

test('the row stays under their finger, and nothing is wider than the screen at 320 px and 1280 px', async ({ page }) => {
  const own = page.viewportSize();
  for (const size of [own, { width: 320, height: 640 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await page.goto('about:blank');
    await open(page, '#/recipe/B5532E');
    await unfold(page, FOLD);
    await expect(rows(page).nth(3)).toBeVisible();
    await still(page);
    for (const i of [3, 1, 2, 0]) {
      const row = rows(page).nth(i);
      await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      const was = (await row.boundingBox()).y;
      await row.click();
      await expect(row.getByRole('radio')).toBeChecked();
      await still(page);
      // WebKit scrolls by full pixels, also for the tap itself: up to 1.5 px. The change of the pot is 35 px.
      expect(Math.abs((await row.boundingBox()).y - was), `row ${i} at ${size.width} px`).toBeLessThan(2);
      expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${size.width} px`).toBeLessThanOrEqual(0);
    const cut = await page.locator('.mix-dye, .mix-row .note').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent));
    expect(cut).toEqual([]);
  }
});

// What the first layer and its dot look like in each frame: the color of the shape below, the color on top and its opacity.
const watch = (page) =>
  page.evaluate(() => {
    window.__seen = [];
    const see = (g) => {
      const f = [...g.querySelectorAll('[fill]')];
      return [f[0].getAttribute('fill'), f[1].getAttribute('fill'), Number(getComputedStyle(f[1]).opacity), f.length].join(' ');
    };
    const tick = () => {
      window.__seen.push([see(document.querySelector('.jar-layer')), see(document.querySelector('.jar-line:not(.out) g')), document.querySelector('.dye-line .swap-on .dye-name').textContent]);
      requestAnimationFrame(tick);
    };
    tick();
  });
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// The color of the first layer on the screen in each frame.
const colors = (seen) =>
  seen.map(([layer]) => {
    const [below, above, o] = layer.split(' ');
    return rgb(below).map((v, i) => v + (rgb(above)[i] - v) * Number(o));
  });
const step = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const PINK = '#ED008C';
const DARK = '#A41E53';

test('the new color fades in over the old one in the layer and in its dot, and the names change with it', async ({ page }) => {
  await open(page);
  await unfold(page, FOLD);
  await still(page);
  const [was] = await layers(page);
  await watch(page);
  await rows(page).nth(2).click();
  await expect(rows(page).nth(2).getByRole('radio')).toBeChecked();
  await still(page);
  const seen = await page.evaluate(() => window.__seen);
  const [is] = await layers(page);
  expect([was, is]).toEqual([PINK, DARK]);
  // The layer and its dot are the same in each frame.
  for (const [layer, dot] of seen) expect(dot).toBe(layer);
  // The first frame with the new name still has the old color, and the last one has the new color.
  const c = colors(seen);
  const first = seen.findIndex(([, , name]) => name === THIRD[0]);
  expect(step(c[first], rgb(was))).toBeLessThan(37);
  expect(c.at(-1)).toEqual(rgb(is));
  // Each channel goes one way: no flash and no way back.
  for (const i of [0, 1, 2]) {
    const v = c.map((x) => x[i]);
    const way = Math.sign(rgb(is)[i] - rgb(was)[i]);
    for (let n = 1; n < v.length; n++) expect((v[n] - v[n - 1]) * way).toBeGreaterThanOrEqual(-1);
  }
  expect(c.filter((x) => step(x, rgb(was)) > 1 && step(x, rgb(is)) > 1).length).toBeGreaterThan(5);
});

test('fast taps go on from the color of that moment, with two shapes at most, and end at the last pick', async ({ page }) => {
  await open(page);
  await unfold(page, FOLD);
  await still(page);
  await watch(page);
  await page.evaluate(async () => {
    const r = [...document.querySelectorAll('.mix-row input')];
    for (const i of [2, 0, 3, 1, 2, 0]) {
      r[i].click();
      await new Promise((done) => setTimeout(done, 80));
    }
  });
  await still(page);
  const seen = await page.evaluate(() => window.__seen);
  for (const [layer] of seen) expect(layer).toMatch(/ 2$/);
  // A full change is 73 steps in its largest channel. A cut in the middle of a fade would be a large part of it in one
  // frame. A slow machine leaves out frames, so the limit is for half of the change.
  const c = colors(seen);
  const largest = Math.max(...c.slice(1).map((x, n) => step(x, c[n])));
  test.info().annotations.push({ type: 'fade', description: `largest step ${largest.toFixed(0)} of 73 in ${c.length} frames` });
  expect(largest).toBeLessThan(37);
  expect(await names(page)).toEqual(BEST);
  const j = await readJar(page);
  expect(j.layers.map((l) => l.fill)).toEqual(j.lines.map((l) => l.fill));
  expect(j.layers[0].fill).toBe(PINK);
});

test('with reduced motion the new dye is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await unfold(page, FOLD);
  await watch(page);
  await rows(page).nth(2).click();
  expect(await names(page)).toEqual(THIRD);
  await page.waitForTimeout(200);
  const c = colors(await page.evaluate(() => window.__seen));
  for (const x of c) expect([rgb(PINK), rgb(DARK)]).toContainEqual(x);
  expect(c.at(-1)).toEqual(rgb(DARK));
});
