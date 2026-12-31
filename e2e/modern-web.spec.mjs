import { test, expect } from '@playwright/test';
import { goRoute, keepMoreOpen } from './helpers.mjs';
import { readFileSync } from 'node:fs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Google Chrome modern web guides: dialogs, view transitions,
// SPA titles, one live region, text scale, manifest id, image sizes. Runs on phone and desktop sizes.

// Count view transitions the app starts.
const countVT = (page) =>
  page.addInitScript(() => {
    window.__vt = 0;
    const orig = Document.prototype.startViewTransition;
    if (orig)
      Document.prototype.startViewTransition = function (...a) {
        window.__vt++;
        return orig.apply(this, a);
      };
  });

test('nav: no view transition on tabs, own title, focus on the new heading', async ({ page }) => {
  await countVT(page);
  await goRoute(page, '/#/');
  await page.locator('.nav').getByRole('link', { name: 'Shelf' }).click();
  await expect(page).toHaveTitle(/^dye shelf · /);
  await expect(page.getByRole('heading', { level: 1, name: 'my dye shelf' })).toBeFocused();
  // FEEL.md T1: a tab change swaps at once. Only a push or a pop fades (T2).
  expect(await page.evaluate(() => window.__vt)).toBe(0);
  await page.locator('.nav').getByRole('link', { name: 'Journal' }).click();
  await expect(page).toHaveTitle(/^journal · /);
  await expect(page.locator('main h1')).toBeFocused();
  expect(await page.evaluate(() => window.__vt)).toBe(0);
  await page.evaluate(() => (location.hash = '#/profile'));
  await expect(page).toHaveTitle(/^your profile · /);
  expect(await page.evaluate(() => window.__vt)).toBeGreaterThanOrEqual(1);
});

test('every screen has its own title', async ({ page }) => {
  const seen = new Set();
  for (const r of ['/#/', '/#/recipe/FF6F61', '/#/journal', '/#/shelf', '/#/shelf/yarn', '/#/yarn/new', '/#/add', '/#/profile']) {
    await goRoute(page, r);
    seen.add(await page.title());
  }
  expect(seen.size).toBe(8);
});

test('reduced motion: no view transition, the screen still changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await countVT(page);
  await goRoute(page, '/#/');
  await page.locator('.nav').getByRole('link', { name: 'Shelf' }).click();
  await expect(page).toHaveTitle(/^dye shelf · /);
  await expect(page.getByRole('heading', { level: 1, name: 'my dye shelf' })).toBeVisible();
  expect(await page.evaluate(() => window.__vt)).toBe(0);
});

test('focus in a form stays put when the route changes from code', async ({ page }) => {
  await goRoute(page, '/#/recipe/FF6F61');
  await page.locator('#dos').focus();
  await page.evaluate(() => (location.hash = '#/recipe/FF6F62'));
  await page.waitForTimeout(400);
  await expect(page.locator('main h1')).not.toBeFocused();
});

test('sheet: closedby any, scroll stays in the dialog, tap outside closes', async ({ page }) => {
  await goRoute(page, '/#/recipe/B5532E');
  await page.getByRole('button', { name: 'What is depth of shade?' }).click();
  const d = page.locator('dialog.sheet-dlg[open]');
  await expect(d).toHaveAttribute('closedby', 'any');
  expect(await d.evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe('contain');
  expect(await d.evaluate((el) => getComputedStyle(el, '::backdrop').overflow)).toBe('hidden');
  const y0 = await page.evaluate(() => scrollY);
  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(y0);
  await page.mouse.click(10, 10);
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('bad amount: marked invalid, hint linked, said once by the one live region', async ({ page }) => {
  await goRoute(page, '/#/recipe/FF6F61');
  await expect(page.locator('#live')).toHaveAttribute('aria-live', 'polite');
  await page.locator('#dos').fill('abc');
  await expect(page.locator('#dos')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#dos')).toHaveAttribute('aria-describedby', 'dos-hint');
  await expect(page.locator('#dos-hint')).not.toHaveAttribute('role', /.+/);
  await expect(page.locator('#live')).toHaveText('Type a number above 0, up to 20');
  expect(await page.locator('[role=alert]').count()).toBe(0);
});

test('text scale opt-in, rem type tokens, manifest id', async ({ page, request }) => {
  await goRoute(page, '/#/');
  await expect(page.locator('meta[name="text-scale"]')).toHaveAttribute('content', 'scale');
  const t = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--t-md').trim());
  expect(t).toMatch(/rem$/);
  const man = await (await request.get('/manifest.webmanifest')).json();
  expect(man.id).toBe('/');
  expect(man.start_url).toBe('/');
});

test('large text (2x root size): no screen scrolls sideways, nav still fits', async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style');
      s.textContent = 'html { font-size: 32px }';
      document.head.append(s);
    });
  });
  const vw = page.viewportSize().width;
  for (const r of ['/#/', '/#/recipe/FF6F61', '/#/shelf', '/#/shelf/yarn', '/#/add', '/#/journal', '/#/profile']) {
    await goRoute(page, r);
    // A longer name of the app in the camera header.
    await page.evaluate(() => document.querySelector('.brand span') && (document.querySelector('.brand span').textContent = 'a-longer-name'));
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), r).toBeLessThanOrEqual(vw);
    for (const name of ['Journal', 'Shelf']) await expect(page.locator('.nav').getByRole('link', { name })).toBeInViewport();
  }
});

test('every image has width and height', async ({ page }) => {
  const src = ['src/ui/journal.jsx', 'src/ui/ref-photo.jsx', 'src/ui/photo-viewer.jsx', 'src/ui/yarn.jsx'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  const imgs = src.match(/<img\b[^>]*>/g) || [];
  expect(imgs.length).toBeGreaterThan(3);
  for (const i of imgs) {
    expect(i, i).toMatch(/\bwidth=/);
    expect(i, i).toMatch(/\bheight=/);
  }
  await goRoute(page, '/#/');
  expect(await page.evaluate(() => [...document.images].filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length)).toBe(0);
});

test('a tap right after the first drawing is not lost', async ({ page }) => {
  // The first drawing of the app changes the address at once: the app does not listen yet at that time.
  await page.addInitScript(() => {
    const o = new MutationObserver(() => {
      if (!document.querySelector('#app main')) return;
      o.disconnect();
      if (location.hash === '#/shelf') location.hash = '#/journal';
    });
    o.observe(document, { childList: true, subtree: true });
  });
  await page.goto('/#/shelf');
  await expect(page).toHaveURL(/#\/journal$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('my dye journal');
});

test('quick hash changes end on the last screen', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.locator('main')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    // Three changes in three tasks, faster than a view transition.
    await page.evaluate(() => new Promise((done) => {
      location.hash = '#/shelf';
      setTimeout(() => { location.hash = '#/journal'; setTimeout(() => { location.hash = '#/profile'; setTimeout(done, 0); }, 0); }, 0);
    }));
    await expect(page.getByRole('heading', { level: 1, name: 'your profile' })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.getByRole('heading', { level: 1, name: 'your profile' })).toBeVisible();
    await page.evaluate(() => (location.hash = '#/'));
    await page.waitForTimeout(400);
  }
});
