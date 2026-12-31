import { test, expect } from '@playwright/test';
import { fakeKeyboard, keepMoreOpen } from './helpers.mjs';
import { SEED } from './frames/scenarios.mjs';
import { settle } from './frames/run.mjs';
import { paths } from './sweep/analyze.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Nothing moves that the user did not move.
// Each test records every painted frame with e2e/sweep/probe.js and reads the places
// on the glass, which is the layout minus the move of the visual viewport. The sweep (e2e/sweep) does the same for
// every other control.
test.use({ serviceWorkers: 'block' });

const probe = new URL('./sweep/probe.js', import.meta.url).pathname;
const KB = 336; // the keyboard of an iPhone 15
const color = (id, name, lab, more = {}) => ({ ...SEED.colors[0], id, name, lab, ...more });
const seed = { ...SEED, colors: [...SEED.colors, color('k-moss', 'Moss', [50, -20, 30]), color('k-rose', 'Rose', [50, 40, 0], { gone: '2026-12-02T00:00:00.000Z' })] };
const RENAMES = {
  'a color': ['#/color/k-sea', ['button[aria-label="Rename Sea Glass"]']],
  'a color on its recipe card': ['#/recipe/4A3B33?j=c-walnut', ['[data-testid="recipe-rename"]']],
  'a bin': ['#/journal?f=f-sun', ['button:has-text("bin options")', 'dialog[open] button:has-text("Rename")']],
  'a new bin': ['#/journal', ['button:has-text("new bin")']],
  'a new colorway': ['#/recipe/4A3B33?j=c-walnut', ['button:has-text("Make a colorway")']],
};
const NAMES = ['', 'M', 'Moss', 'Mosses', 'Rose', 'Willow’s very long rose and moss sock yarn, second dye day'];

async function openSheet(page, [route, taps]) {
  await fakeKeyboard(page);
  await page.addInitScript({ path: probe });
  await page.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem('yd.v1.' + k, JSON.stringify(v))), seed);
  await page.goto('/' + route);
  await settle(page);
  for (const t of taps) {
    await page.locator(t).first().click();
    await settle(page, { sheetOpen: true });
  }
  await page.evaluate((kb) => window.__kb(kb), KB);
  await settle(page);
}
// The path of an element on the glass while `act` runs: [[left, top, width, height, time], ...], one for each frame.
async function pathOf(page, sel, act) {
  await page.evaluate((s) => {
    window.__sw.start();
    window.__sw.mark('it', document.querySelector(s));
  }, sel);
  await act();
  await settle(page);
  const rec = await page.evaluate(() => window.__sw.stop());
  return paths(rec)[rec.marks[0].id].map((b, i) => b && [...b, rec.frames[i].t]).filter(Boolean);
}
const SAVE = 'dialog[open] button[type="submit"]';
const FIELD = 'dialog[open] .name-form input';
const spread = (path, i) => Math.max(...path.map((b) => b[i])) - Math.min(...path.map((b) => b[i]));

for (const [what, place] of Object.entries(RENAMES)) {
  test(`rename ${what}: the Save button stays in its place when Safari moves the visible part`, async ({ page }) => {
    await openSheet(page, place);
    for (const top of [120, 0, 60, 336, 0]) {
      const path = await pathOf(page, SAVE, () => page.evaluate(([kb, t]) => window.__kb(kb, t), [KB, top]));
      expect(spread(path, 1), `visible part moved to ${top}`).toBeLessThanOrEqual(1);
    }
  });

  test(`rename ${what}: the Save button and the field stay in their place for each name`, async ({ page }) => {
    await openSheet(page, place);
    for (const sel of [SAVE, FIELD]) {
      const path = await pathOf(page, sel, async () => {
        for (const n of NAMES) {
          await page.locator(FIELD).fill(n);
          await page.waitForTimeout(60);
        }
      });
      for (const i of [0, 1, 2, 3]) expect(spread(path, i), `${sel} ${['left', 'top', 'width', 'height'][i]}`).toBeLessThanOrEqual(1);
    }
  });

  test(`rename ${what}: a save slides the sheet down from its place on the keyboard`, async ({ page }) => {
    await openSheet(page, place);
    await page.locator(FIELD).fill('Winter socks');
    const path = await pathOf(page, SAVE, () => page.locator(FIELD).press('Enter'));
    const tops = path.map((b) => b[1]);
    const steps = tops.slice(1).map((y, i) => y - tops[i]);
    // A new colorway opens its own card, so the sheet goes with the old screen in the screen change.
    if (what !== 'a new colorway') expect(tops.length).toBeGreaterThan(5);
    // The card goes down by its height and the room for the keyboard (about 590 px), and no frame of 17 ms has 30 percent
    // of it. A slow computer shows a frame late, and then the step is longer.
    const way = Math.max(KB, tops.at(-1) - tops[0]);
    const parts = steps.map((y, i) => 1 - (1 - Math.min(1, Math.max(0, y) / way)) ** (17 / Math.max(17, path[i + 1][4] - path[i][4])));
    expect(Math.max(...parts), `path ${path.map((b) => `${b[1]} at ${Math.round(b[4] - path[0][4])}`).join(', ')}`).toBeLessThan(0.3);
    expect(Math.min(...steps), `path ${tops.join(' ')}`).toBeGreaterThan(-1); // it never goes up again
  });
}

// The scrim of each frame, while `act` runs and the sheet moves: its opacity, on the backdrop or on its own scrim.
async function scrimOf(page, act) {
  await page.evaluate(() => {
    window.__scrim = [];
    window.__look = requestAnimationFrame(function look() {
      const d = document.querySelector('dialog.sheet-dlg[open], dialog.sheet-dlg.slide-away');
      if (d) window.__scrim.push(Number(getComputedStyle(d, d.open ? '::backdrop' : '::before').opacity));
      window.__look = requestAnimationFrame(look);
    });
  });
  await act();
  await settle(page, { sheetOpen: await page.evaluate(() => !!document.querySelector('dialog[open]')) });
  return page.evaluate(() => (cancelAnimationFrame(window.__look), window.__scrim));
}
test('the scrim gets dark one time and light one time, and it ends with the panel', async ({ page }) => {
  await page.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem('yd.v1.' + k, JSON.stringify(v))), seed);
  await page.goto('/#/color/k-sea');
  await settle(page);
  const steps = (list) => list.slice(1).map((v, i) => v - list[i]);
  const between = (list) => list.filter((v) => v > 0.1 && v < 0.9).length;
  for (const close of ['dialog[open] .sheet-x', SAVE]) {
    const dark = await scrimOf(page, () => page.getByRole('button', { name: 'Rename Sea Glass' }).click());
    expect(Math.min(...steps(dark)), `open ${dark.join(' ')}`).toBeGreaterThan(-0.01);
    expect([between(dark) > 2, dark.at(-1)]).toEqual([true, 1]);
    // WebKit can show the start of a transition again at its end. This one is over before that.
    expect(await page.locator('dialog[open]').evaluate((d) => getComputedStyle(d, '::backdrop').transitionDuration)).toBe('0s');
    const light = await scrimOf(page, () => page.locator(close).click());
    expect(Math.max(...steps(light)), `close ${light.join(' ')}`).toBeLessThan(0.01);
    expect(between(light)).toBeGreaterThan(2);
    expect(light.at(-1)).toBeLessThan(0.1);
  }
});

// The keyboard comes some time after the focus, and iPhone Safari sends one resize then (e2e/helpers.mjs has the
// numbers of the measurement). `kept`: the size that this phone kept from the last keyboard.
async function openWithKeyboard(page, [route, taps], { kept = null, comes = KB, ms = 300 } = {}) {
  await fakeKeyboard(page, { comes, ms });
  // At the start of a page, innerWidth is not yet the width of the phone, so the test gives it.
  const { width, height } = page.viewportSize();
  if (kept) await page.addInitScript((v) => localStorage.setItem('yd.v1.kb', v), JSON.stringify({ [`tab ${width}`]: height - kept }));
  await page.addInitScript({ path: probe });
  await page.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem('yd.v1.' + k, JSON.stringify(v))), seed);
  await page.goto('/' + route);
  await settle(page);
  for (const t of taps.slice(0, -1)) {
    await page.locator(t).first().click();
    await settle(page, { sheetOpen: true });
  }
  await page.evaluate(() => {
    window.__sw.start();
    visualViewport.addEventListener('resize', () => window.__sw.mark('keyboard'), { once: true });
  });
  await page.locator(taps.at(-1)).first().click();
  await expect(page.locator(FIELD)).toBeFocused();
  await page.waitForTimeout(ms + 100);
  await settle(page, { sheetOpen: true });
  const rec = await page.evaluate((s) => (window.__sw.mark('it', document.querySelector(s)), window.__sw.stop()), SAVE);
  const all = paths(rec)[rec.marks.at(-1).id].map((b) => b && b[1]);
  const at = rec.marks[0].name === 'keyboard' ? rec.marks[0].at : all.length;
  return { tops: all.filter((y) => y !== null), before: all.slice(0, at).filter((y) => y !== null), after: all.slice(Math.max(0, at - 1)) };
}
const down = (tops) => Math.max(0, ...tops.slice(1).map((y, i) => y - tops[i]));

for (const [what, place] of Object.entries(RENAMES)) {
  test(`rename ${what}: the sheet goes up one time, to its place above the keyboard`, async ({ page }) => {
    const { tops, before, after } = await openWithKeyboard(page, place, { kept: KB, ms: 700 });
    expect(down(tops), `path ${tops.join(' ')}`).toBeLessThanOrEqual(1);
    expect(before.length).toBeGreaterThan(5);
    // When the keyboard comes, Save is in its place, and it stays there.
    expect(after.length).toBeGreaterThan(5);
    expect(Math.max(...after) - Math.min(...after), `path ${after.join(' ')}`).toBeLessThanOrEqual(1);
    const box = await page.evaluate((s) => [document.querySelector(s).getBoundingClientRect().bottom, visualViewport.height, document.querySelector('dialog[open]').getBoundingClientRect().bottom, innerHeight], SAVE);
    expect(box[0]).toBeLessThanOrEqual(box[1]); // Save is over the keyboard
    expect(Math.abs(box[2] - box[3])).toBeLessThanOrEqual(1); // the card goes on under it
  });
}
const COLOR = RENAMES['a color'];
test('no keyboard comes: the sheet stays where it is', async ({ page }) => {
  const { tops } = await openWithKeyboard(page, COLOR, { kept: KB, comes: 0 });
  expect(down(tops)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.querySelector('dialog[open]').getBoundingClientRect().bottom - innerHeight)).toBeCloseTo(0, 0);
});
test('a smaller keyboard moves nothing, and a higher one is one small move up', async ({ page }) => {
  const { after } = await openWithKeyboard(page, COLOR, { kept: KB, comes: KB - 60, ms: 700 });
  expect(Math.max(...after) - Math.min(...after), `path ${after.join(' ')}`).toBeLessThanOrEqual(1);
  // Two frames of the place before the keyboard grows.
  await page.evaluate(() => (window.__sw.start(), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await page.evaluate((kb) => window.__kb(kb), KB + 50);
  await settle(page);
  const rec = await page.evaluate((s) => (window.__sw.mark('it', document.querySelector(s)), window.__sw.stop()), SAVE);
  const tops = paths(rec)[rec.marks[0].id].filter(Boolean).map((b) => b[1]);
  // The sheet is at most as high as the part over the keyboard, so on a short phone it moves by less than 50 px.
  expect(tops[0] - tops.at(-1)).toBeGreaterThan(20);
  expect(tops[0] - tops.at(-1)).toBeLessThan(50.5);
  expect(down(tops)).toBeLessThanOrEqual(1);
  expect(Math.max(...tops.slice(1).map((y, i) => tops[i] - y))).toBeLessThan(0.4 * 50 + 1);
});
test('the first time, the phone keeps the size of its keyboard', async ({ page }) => {
  await openWithKeyboard(page, COLOR);
  const { width, height } = page.viewportSize();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.kb')))).toEqual({ [`tab ${width}`]: height - KB });
});
for (const [how, act] of Object.entries({
  save: (page) => page.locator(FIELD).press('Enter'),
  close: (page) => page.keyboard.press('Escape'),
})) {
  test(`${how} while the keyboard comes: the sheet only goes down`, async ({ page }) => {
    await openWithKeyboard(page, COLOR, { kept: KB - 80, comes: 0 });
    await page.locator(FIELD).fill('Fern');
    await page.evaluate((s) => (window.__sw.start(), window.__sw.mark('it', document.querySelector(s))), SAVE);
    await act(page);
    await page.waitForTimeout(40);
    await page.evaluate((kb) => window.__kb(kb), KB); // higher than the room, in the middle of the close
    await settle(page);
    const rec = await page.evaluate(() => window.__sw.stop());
    const tops = paths(rec)[rec.marks[0].id].filter(Boolean).map((b) => b[1]);
    expect(tops.length).toBeGreaterThan(5);
    expect(Math.min(...tops.slice(1).map((y, i) => y - tops[i])), `path ${tops.join(' ')}`).toBeGreaterThan(-1);
  });
}

test('Done on the keyboard, and the field again: nothing moves', async ({ page }) => {
  await openWithKeyboard(page, COLOR, { kept: KB });
  const path = await pathOf(page, SAVE, async () => {
    await page.locator(FIELD).blur();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => visualViewport.height - innerHeight)).toBe(0);
    await page.locator(FIELD).tap();
    await page.waitForTimeout(500);
  });
  expect(await page.evaluate(() => innerHeight - visualViewport.height)).toBe(KB);
  expect(spread(path, 1)).toBeLessThanOrEqual(1);
});

// The title of a screen, a sheet or a part of the Guide gets the focus for VoiceOver. It is not a control, so no box
// shows around it, also after a key.
const TITLES = {
  'a screen': ['#/', async (page) => page.locator('nav.nav a[href="#/journal"]').press('Enter')],
  'a sheet': ['#/shelf', async (page) => page.getByTestId('jar-row').first().press('Enter')],
  'the form of an own dye': ['#/add', async (page) => page.getByRole('button', { name: 'Add a custom dye' }).press('Enter')],
  'a part of the Guide': ['#/guide', async (page) => page.locator('.g-jump a').first().press('Enter')],
};
for (const [what, [route, open]] of Object.entries(TITLES)) {
  test(`no box around the title of ${what}`, async ({ page, browserName }) => {
    await page.goto('/' + route);
    await settle(page);
    await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'); // on a Mac, Tab goes to text fields only
    const ring = () => page.evaluate(() => [document.activeElement.tagName, document.activeElement.matches(':focus-visible'), getComputedStyle(document.activeElement).outlineStyle]);
    expect((await ring()).slice(1), 'a control shows its ring').toEqual([true, 'solid']);
    await open(page);
    await expect.poll(async () => (await ring())[0]).toMatch(/^H[123]$/);
    await settle(page);
    const [tag, , style] = await ring();
    expect([tag[0], style]).toEqual(['H', 'none']);
  });
}
