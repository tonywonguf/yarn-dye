import { test, expect } from '@playwright/test';
import { unfold, openHexField, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const recipe = (page, hex) => page.goto(`/#/recipe/${hex}`);
// The color data starts folded; open it before a tap on a value.
const openData = (page) => page.getByRole('button', { name: /color data/i }).click();
async function safeArea(page, insets) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
}

test.describe('color data and explainers', () => {
  test('color data starts folded on the first visit, then remembers their choice', async ({ page }) => {
    await recipe(page, 'FF6F61');
    const toggle = page.getByRole('button', { name: /color data/i });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('meta-hsl')).toBeHidden();
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('meta-hsl')).toBeHidden();
    await toggle.click();
    await expect(page.getByTestId('meta-hsl')).toBeVisible();
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await page.reload();
    await expect(page.getByTestId('meta-hsl')).toBeHidden();
  });

  test('tap a value: explainer opens, focus inside, Esc closes and focus returns', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await openData(page);
    await page.getByTestId('meta-hsl').click();
    const d = page.getByRole('dialog');
    await expect(d).toBeVisible();
    await expect(d.getByRole('heading', { name: 'HSL' })).toBeVisible();
    await expect(d).toContainText('lightness');
    // First focus is the title (FEEL.md F5); Tab goes on to the close button, inside the sheet.
    expect(await page.evaluate(() => document.activeElement.matches('dialog[open] h2'))).toBe(true);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('dialog[open]'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(d).toBeHidden();
    await expect(page.getByRole('button', { name: /^HSL/ })).toBeFocused();
  });

  test('explainer closes on a tap outside and on its close button', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await openData(page);
    await page.getByTestId('meta-cmyk').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.click(195, 40);
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: /what is depth of shade/i }).click();
    await expect(page.getByRole('dialog')).toContainText('1 g of dye for 100 g of yarn');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('explainer closes on a fast swipe down, not on a small drag', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await openData(page);
    await page.getByTestId('meta-lab').click();
    const panel = page.locator('dialog[open] .sheet-panel');
    await expect(panel).toBeVisible();
    await page.waitForTimeout(400);
    const box = await panel.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + box.width / 2;
    const swipe = async (dy, steps, pause) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: box.y + 20 }] });
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: box.y + 20 + (dy * i) / steps }] });
        if (pause) await page.waitForTimeout(pause);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(20, 4, 60);
    await page.waitForTimeout(500);
    await expect(page.getByRole('dialog')).toBeVisible();
    await swipe(160, 4, 0);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('reduced motion: the sheet does not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recipe(page, 'FF6F61');
    await openData(page);
    await page.getByTestId('meta-hex').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const n = await page.evaluate(() => document.querySelector('dialog[open] .sheet-panel').getAnimations().length);
    expect(n).toBe(0);
  });

  test('a help sheet closes on a tap outside', async ({ page }) => {
    await page.goto('/#/recipe/FF6F61');
    await openData(page);
    await page.locator('.meta-cell', { hasText: 'HEX' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.click(195, 20);
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('formats and wording', () => {
  test('one number format per kind, difference in words', async ({ page }) => {
    await recipe(page, 'FA1212');
    await unfold(page, /recipe settings/);
    await page.getByRole('button', { name: 'precise', exact: true }).click();
    await expect(page.getByTestId('meta-hsl')).toHaveText('0° · 96% · 53%');
    await expect(page.getByTestId('meta-hsv')).toHaveText('0° · 93% · 98%');
    await expect(page.getByTestId('meta-cmyk')).toHaveText('0 · 93 · 93 · 2');
    await expect(page.getByTestId('meta-lab')).toHaveText(/^\d+\.\d · -?\d+\.\d · -?\d+\.\d$/);
    await expect(page.getByTestId('meta-lch')).toHaveText(/^\d+\.\d · \d+\.\d · \d+°$/);
    await expect(page.getByTestId('meta-nearest-name')).toHaveText(/^Red · (very close|same to the eye|close)$/);
    // stock one decimal, dye two decimals, everywhere
    for (const t of await page.locator('[data-testid^="stock-"]').allTextContents()) expect(t).toMatch(/^\d+\.\d\sg stock$/);
    for (const t of await page.locator('[data-testid="dye-g"]').allTextContents()) expect(t).toMatch(/^(\d+\.\d\d|<\s0\.01)\sg dye$/);
    // tiny black is a pinch
    await expect(page.getByTestId('pot-line').filter({ hasText: 'Black' })).toContainText('a pinch');
    // honest wording: no "ΔE n, close" style text
    await expect(page.getByTestId('expect')).not.toContainText(/ΔE \d+, close/);
    await expect(page.getByTestId('expect')).toContainText(/same to the eye|very close|close|noticeably different|clearly different|very different/i);
  });

  test('the grey note shows for greys, not for a vivid red with a trace of black', async ({ page }) => {
    await recipe(page, 'FA1212');
    await expect(page.getByTestId('pot-line').first()).toBeVisible();
    await expect(page.getByTestId('grey-note')).toHaveCount(0);
    await recipe(page, '8A7F80');
    await expect(page.getByTestId('grey-note')).toBeVisible();
  });

  test('journal mix keeps numbers with their units', async ({ page }) => {
    await recipe(page, '367588');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await page.goto('/#/journal');
    expect(await page.locator('.skein-card .mix').textContent()).toMatch(/\d\u00a0g/);
  });

  test('closeness words stay on one line and jar names are not cut mid-word', async ({ page }) => {
    await recipe(page, 'FA1212');
    const alts = page.locator('.mix-row .note');
    await unfold(page, /other ways to mix/);
    await expect(alts.first()).toBeVisible(); // the recipe chunk may still be loading
    expect(await alts.count()).toBeGreaterThan(0);
    for (const h of await alts.evaluateAll((els) => els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size === 1; }))) expect(h).toBe(true);
    const cut = await page.locator('.dye-line .who2 b, .mix-dye, .jar-row .who2 b').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis').map((e) => e.textContent));
    expect(cut).toEqual([]);
  });
});

test.describe('playtest bugs', () => {
  test('no screen is wider than the phone', async ({ page }) => {
    for (const route of ['/#/', '/#/recipe/FF6F61', '/#/recipe/FA1212', '/#/recipe/000000', '/#/recipe/FFFFFF', '/#/shelf', '/#/add', '/#/journal']) {
      await page.goto(route);
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(page.viewportSize().width);
    }
  });

  test('bottom nav does not cover the end of any screen, with iPhone safe areas', async ({ page }) => {
    await page.goto('/#/');
    await safeArea(page, { top: 47, bottom: 34, left: 0, right: 0 });
    for (const route of ['/#/recipe/FA1212', '/#/shelf', '/#/add', '/#/journal']) {
      await page.goto(route);
      await page.waitForTimeout(300);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const nav = document.querySelector('.nav').getBoundingClientRect();
        const main = document.querySelector('main');
        const last = main.lastElementChild.getBoundingClientRect();
        const icons = document.querySelector('.nav a').getBoundingClientRect();
        return { navTop: nav.top, lastBottom: last.bottom, navBottom: nav.bottom, linkBottom: icons.bottom, top: parseFloat(getComputedStyle(main).paddingTop) };
      });
      expect(r.lastBottom, route).toBeLessThanOrEqual(r.navTop);
      expect(r.navBottom - r.linkBottom, route).toBeGreaterThanOrEqual(34);
      expect(r.top, route).toBeGreaterThanOrEqual(47);
    }
  });

  test('no input under 16px, so iPhone Safari does not zoom', async ({ page }) => {
    const small = [];
    for (const route of ['/#/', '/#/recipe/FF6F61', '/#/shelf', '/#/add']) {
      await page.goto(route);
      if (route === '/#/add') await page.getByRole('button', { name: 'Add a custom dye' }).click();
      small.push(...(await page.locator('input:not([type=file]), select').evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.className))));
    }
    expect(small).toEqual([]);
  });

  test('a journal entry opens with the settings it was saved with', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await page.fill('#yarn', '250');
    await expect(page.getByTestId('stock-magenta')).toHaveText('36.0 g stock');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await page.fill('#yarn', '100');
    await expect(page.getByTestId('stock-magenta')).toHaveText('14.0 g stock');
    await page.goto('/#/journal');
    await page.getByTestId('journal-card').click();
    await expect(page.locator('#yarn')).toHaveValue('250');
    await expect(page.getByTestId('stock-magenta')).toHaveText('36.0 g stock');
  });

  test('the bookmark saves and unsaves', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    const saved = page.getByRole('button', { name: 'Saved, tap to unsave' });
    await expect(saved).toHaveAttribute('aria-pressed', 'true');
    await saved.click();
    await expect(page.getByRole('button', { name: 'Save to journal' })).toHaveAttribute('aria-pressed', 'false');
    await page.goto('/#/journal');
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
  });

  test('amount fields take a comma and flag a bad value', async ({ page }) => {
    await recipe(page, 'FF6F61');
    await page.fill('#dos', '1,5');
    await expect(page.getByTestId('stock-magenta')).toHaveText('22.0 g stock');
    await page.fill('#dos', 'abc');
    await expect(page.locator('#dos')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Type a number above 0')).toBeVisible();
    await expect(page.getByTestId('stock-magenta')).toHaveText('22.0 g stock');
    await page.fill('#dos', '');
    await expect(page.locator('#dos')).toHaveAttribute('aria-invalid', 'true');
    await page.locator('#dos').blur();
    await expect(page.locator('#dos')).toHaveValue('1.5');
    await expect(page.locator('#dos')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('swatch fills sit inside their outlines, and the skein has the color', async ({ page }) => {
    await page.goto('/#/');
    await openHexField(page);
    await page.fill('#hexin', '#FF6F61');
    await page.getByRole('button', { name: 'Go' }).click();
    const r = await page.locator('.sheet .swatch').first().evaluate((el) => {
      const fill = el.querySelector('.fill').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const filled = [...el.querySelectorAll('.sk-svg path')].filter((p) => p.getAttribute('fill') && p.getAttribute('fill') !== 'none').length;
      return { filled, dx: Math.abs(fill.x + fill.width / 2 - (box.x + box.width / 2)), dy: Math.abs(fill.y + fill.height / 2 - (box.y + box.height / 2)), bg: getComputedStyle(el.querySelector('.fill')).backgroundColor };
    });
    expect(r.filled).toBe(0);
    expect(r.dx).toBeLessThan(1);
    expect(r.dy).toBeLessThan(1);
    expect(r.bg).toBe('rgb(255, 111, 97)');
    await page.goto('/#/recipe/FF6F61');
    await expect(page.locator('.hero .hank')).toHaveCSS('color', 'rgb(255, 111, 97)');
  });
});
