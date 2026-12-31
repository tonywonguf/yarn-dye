import { test, expect } from '@playwright/test';
import { goRoute, tapImage, fakeKeyboard, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;

// A sheet with a text field and the phone keyboard open.
// Chromium has no on-screen keyboard, so a fake window.visualViewport stands in for the iPhone one:
// window.__kb(px, top): a keyboard of `px` takes the bottom of the screen, and Safari moved the visible part down by `top`.

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await fakeKeyboard(page);
  // WebKit on a Mac has navigator.standalone, as an iPhone has. Then the sheet makes room before the keyboard comes, and
  // e2e/no-jitter.spec.mjs has the tests for that.
  await page.addInitScript(() => delete Navigator.prototype.standalone);
});

const DLG = 'dialog.sheet-dlg[open]';
const CONTACT = /name|e-?mail|phone|tel|address|street|city|zip|postal|country|company|org/i;

// One saved color, so the journal shows "new bin" (as in e2e/journal.spec.mjs).
async function saveOne(page) {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
  await tapImage(page, 470, 240);
  await page.getByRole('link', { name: /Get the recipe/ }).click();
  // The card saves itself
  await expect(page.getByTestId('ref-card')).toBeVisible();
}

async function openBinSheet(page) {
  await saveOne(page);
  await goRoute(page, '/#/journal');
  await page.getByRole('button', { name: 'new bin', exact: true }).click();
  await expect(page.locator(DLG)).toBeVisible();
  await expect(page.locator('#bin-name')).toBeFocused();
  // Settled: the open motion of the panel is over (as in e2e/feel-sheet.spec.mjs).
  await page.waitForFunction(() => document.querySelector('dialog[open] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
}

// The sheet moves over the keyboard on the soft spring (src/fold.js flip): wait until the move has ended.
const moved = (page) => page.waitForFunction(() => !document.querySelector('dialog.sheet-dlg[open]')?.style.willChange);

test('the sheet docks on the keyboard, the scrim covers all, the page is locked, Enter saves', async ({ page }) => {
  await openBinSheet(page);
  const f = page.locator('#bin-name');
  await expect(f).toHaveAttribute('autocomplete', 'off');
  await expect(f).toHaveAttribute('enterkeyhint', 'done');
  await expect(f).toHaveAttribute('autocapitalize', 'words');
  expect(await f.getAttribute('name')).not.toMatch(CONTACT);
  await expect(page.locator('html')).toHaveClass(/sheet-lock/);
  // Only html locks: a body with overflow hidden cuts off the page below the first screen.
  expect(await page.evaluate(() => [document.documentElement, document.body].map((e) => getComputedStyle(e).overflow))).toEqual(['hidden', 'visible']);

  const geo = () => page.evaluate(() => {
    const d = document.querySelector('dialog.sheet-dlg[open]');
    const p = d.querySelector('.sheet-panel');
    const b = getComputedStyle(d, '::backdrop');
    return { ih: innerHeight, dlg: d.getBoundingClientRect().bottom, panel: p.getBoundingClientRect().bottom, top: p.getBoundingClientRect().top, bTop: parseFloat(b.top), bBottom: parseFloat(b.bottom), kb: d.style.getPropertyValue('--kb') };
  });
  const before = await geo();
  expect(Math.abs(before.dlg - before.ih)).toBeLessThanOrEqual(1);
  expect(before.kb).toBe('');

  await page.evaluate(() => window.__kb(320));
  await expect.poll(async () => (await geo()).kb).toBe('320px');
  await moved(page);
  const g = await geo();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${test.info().project.name}-keyboard-sheet.png` });
  // The content ends at the top of the keyboard, and the card goes on under it to the bottom of the screen.
  expect(Math.abs(g.panel - (g.ih - 320))).toBeLessThanOrEqual(1);
  expect(Math.abs(g.dlg - g.ih)).toBeLessThanOrEqual(1);
  expect(g.top).toBeGreaterThanOrEqual(0);
  // The scrim reaches past the layout viewport at the top and the bottom.
  expect(g.bTop).toBeLessThan(0);
  expect(g.bBottom).toBeLessThan(0);
  // A tap in the band above the keyboard but under the old sheet place hits the scrim, not the page.
  const hit = await page.evaluate(() => document.elementFromPoint(4, 4)?.tagName);
  expect(hit).toBe('DIALOG');

  // Safari moved the visible part down: the sheet follows it.
  await page.evaluate(() => window.__kb(320, 60));
  await expect.poll(async () => (await geo()).kb).toBe('260px');

  await f.fill('Winter socks');
  await f.press('Enter');
  await expect(page.locator(DLG)).toHaveCount(0);
  await expect(page.getByTestId('bin-card')).toHaveCount(1);
  await expect(page.locator('html')).not.toHaveClass(/sheet-lock/);
  await page.evaluate(() => window.__kb(0));
});

test('the keyboard closing puts a sheet with a list back at the bottom', async ({ page }) => {
  await saveOne(page);
  await page.getByRole('button', { name: /move to bin/ }).click();
  await expect(page.locator(DLG)).toBeVisible();
  await page.getByTestId('new-bin-input').click();
  await expect(page.getByTestId('new-bin-input')).toBeFocused();
  await page.evaluate(() => window.__kb(300));
  await expect.poll(() => page.evaluate(() => document.querySelector('dialog.sheet-dlg[open]').style.getPropertyValue('--kb'))).toBe('300px');
  await moved(page);
  // The close of the keyboard: the sheet starts at its old place and moves down on the spring, in many small steps.
  const path = await page.evaluate(async () => {
    const d = document.querySelector('dialog.sheet-dlg[open]');
    const out = [d.getBoundingClientRect().top]; // the top: on a short phone the sheet also gets higher when the keyboard goes
    window.__kb(0);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      out.push(d.getBoundingClientRect().top);
    }
    return out;
  });
  const steps = path.slice(1).map((y, i) => y - path[i]);
  expect(path[1]).toBeCloseTo(path[0], 0); // the first frame holds the old place
  expect(Math.max(...steps)).toBeLessThan(0.4 * 300); // no frame moves more than 40% of the way
  expect(steps.filter((d) => d > 0.5).length).toBeGreaterThan(5);
  expect(Math.min(...steps)).toBeGreaterThan(-0.5); // it never moves back up
  await expect.poll(() => page.evaluate(() => document.querySelector('dialog.sheet-dlg[open]').style.getPropertyValue('--kb'))).toBe('');
  await moved(page);
  const b = await page.evaluate(() => ({ ih: innerHeight, d: document.querySelector('dialog.sheet-dlg[open]').getBoundingClientRect().bottom }));
  expect(Math.abs(b.d - b.ih)).toBeLessThanOrEqual(1);
});

test('opening the sheet does not scroll the page behind', async ({ page }) => {
  await saveOne(page);
  await goRoute(page, '/#/journal');
  const btn = page.getByRole('button', { name: 'new bin', exact: true });
  await btn.scrollIntoViewIfNeeded();
  const y0 = await page.evaluate(() => scrollY);
  // A plain DOM click: Playwright's own click can move the page to reach the button.
  await btn.evaluate((b) => b.click());
  await expect(page.locator('#bin-name')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(y0);
});

test('no text field looks like a contact field', async ({ page }) => {
  const seen = [];
  for (const r of ['/#/', '/#/journal', '/#/journal/colors', '/#/shelf', '/#/shelf/yarn', '/#/yarn/new', '/#/me']) {
    await goRoute(page, r);
    await page.waitForTimeout(150);
    const fields = await page.evaluate(() =>
      [...document.querySelectorAll('input, textarea')]
        .filter((e) => !['file', 'color', 'checkbox', 'radio', 'range', 'hidden'].includes(e.type))
        .map((e) => ({ id: e.id, name: e.name, ac: e.getAttribute('autocomplete'), key: e.getAttribute('enterkeyhint') })),
    );
    for (const x of fields) seen.push({ r, ...x });
  }
  expect(seen.length).toBeGreaterThan(3);
  for (const x of seen) {
    if (x.ac === 'given-name') continue; // their own name on the profile: autofill is wanted there
    expect(x.ac, JSON.stringify(x)).toBe('off');
    expect(x.name, JSON.stringify(x)).toMatch(/^yd-/);
    expect(x.name.slice(4), JSON.stringify(x)).not.toMatch(CONTACT);
    expect(x.key, JSON.stringify(x)).toBeTruthy();
  }
});
