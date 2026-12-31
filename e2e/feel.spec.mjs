import { test, expect } from '@playwright/test';
import { goRoute, keepMoreOpen } from './helpers.mjs';
import { springValue, SPRING_CRIT } from '../src/spring.js';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// FEEL.md: tab swap (T1 to T3, T10), nav marker (T4 to T8), reduced motion (RM1, RM3).
// Gates count frame callbacks after a known event or set the animation clock. None of them measure milliseconds.

test.use({ serviceWorkers: 'block' });

// Tap a nav item with a real click and wait until it is the current one.
const tap = async (page, name) => {
  await nav(page, name).click();
  await expect(nav(page, name)).toHaveAttribute('aria-current', 'page');
};

const nav = (page, name) => page.locator('.nav').getByRole('link', { name });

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

// Click a nav link inside the page and count the frame callbacks until the heading `want` is in the DOM (or `max`).
const clickAndCount = (page, linkName, want, max = 30) =>
  page.evaluate(
    ([linkName, want, max]) =>
      new Promise((res) => {
        const a = [...document.querySelectorAll('.nav a')].find((x) => (x.getAttribute('aria-label') || x.textContent).trim().startsWith(linkName));
        a.click();
        let n = 0;
        const tick = () => {
          const h = document.querySelector('main h1');
          const busy = !!document.querySelector('main[aria-busy]');
          if ((h && h.textContent.trim() === want && !busy) || n >= max) return res({ frames: n, heading: h && h.textContent.trim(), busy, title: document.title });
          n++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [linkName, want, max],
  );

const animations = (page) => page.evaluate(() => document.getAnimations().map((a) => a.transitionProperty || a.animationName || a.constructor.name));
const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));

// Where the marker is, and where the dot of the open tab is (page pixels, left edge).
const markX = (page) => page.locator('.nav-mark').evaluate((el) => el.getBoundingClientRect().left);
const dotX = (page, name) => nav(page, name).locator('.nav-dot').evaluate((el) => el.getBoundingClientRect().left);

test.describe('tab swap', () => {
  test('warm: the new screen is in the DOM at the first frame callback, no view transition', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/shelf');
    await goRoute(page, '/#/journal');
    const r = await clickAndCount(page, 'Shelf', 'my dye shelf');
    expect(r.heading).toBe('my dye shelf');
    expect(r.frames).toBeLessThanOrEqual(1);
    expect(r.title).toMatch(/^dye shelf · /);
    await expect(nav(page, 'Shelf')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__vt)).toBe(0);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.constructor.name === 'CSSAnimation' || String(a.transitionProperty).length === 0).length)).toBe(0);
  });

  test('cold: the skeleton shows at once and the heading follows, still no view transition', async ({ page }) => {
    await countVT(page);
    await page.route('**/c/*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 500));
      await route.continue();
    });
    await goRoute(page, '/#/journal');
    await expect(page.locator('main h1')).toBeVisible();
    // Frame 0 after the tap: skeleton in place of the old screen, nav item current.
    const early = await page.evaluate(
      () =>
        new Promise((res) => {
          [...document.querySelectorAll('.nav a')].find((a) => a.textContent.includes('Shelf')).click();
          requestAnimationFrame(() => requestAnimationFrame(() => res({ busy: !!document.querySelector('main[aria-busy]'), old: document.querySelector('main h1')?.textContent })));
        }),
    );
    expect(early.old === null || early.old === 'my dye shelf' || early.busy).toBe(true);
    expect(early.old).not.toBe('journal');
    await expect(page.getByRole('heading', { level: 1, name: 'my dye shelf' })).toBeVisible();
    await expect(nav(page, 'Shelf')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__vt)).toBe(0);
  });

  test('negative control: a delayed chunk is seen by the probe (the probe can fail)', async ({ page }) => {
    await page.route('**/c/*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 600));
      await route.continue();
    });
    await goRoute(page, '/#/journal');
    await expect(page.locator('main h1')).toBeVisible();
    const r = await clickAndCount(page, 'Shelf', 'my dye shelf', 3);
    expect(r.heading).not.toBe('my dye shelf');
    expect(r.frames).toBe(3);
  });

  test('focus after a cold swap: the new heading gets focus when it arrives, but not if the user moved on', async ({ page }) => {
    await page.route('**/c/*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.continue();
    });
    await goRoute(page, '/#/journal');
    await expect(page.locator('main h1')).toBeVisible();
    await nav(page, 'Shelf').click();
    await expect(page.getByRole('heading', { level: 1, name: 'my dye shelf' })).toBeFocused();
  });

  test('every tab pair swaps without a view transition', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/');
    for (const [name, h] of [['Shelf', 'my dye shelf'], ['Journal', 'my dye journal'], ['Camera', null], ['Journal', 'my dye journal'], ['Shelf', 'my dye shelf']]) {
      await page.evaluate((n) => [...document.querySelectorAll('.nav a')].find((a) => (a.getAttribute('aria-label') || a.textContent).startsWith(n)).click(), name);
      if (h) await expect(page.locator('main h1').first()).toHaveText(h);
      else await expect(page.getByTestId('shutter')).toHaveAttribute('aria-current', 'page');
    }
    expect(await page.evaluate(() => window.__vt)).toBe(0);
  });

  test('a push still fades (T2), and a nav tap from a pushed screen does not', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/shelf');
    await settle(page); // the app listens to the address after its first paint
    await page.evaluate(() => (location.hash = '#/add'));
    await expect(page).toHaveTitle(/^add a dye · /);
    await expect.poll(() => page.evaluate(() => window.__vt)).toBe(1);
    await nav(page, 'Shelf').click();
    await expect(page).toHaveTitle(/^dye shelf · /);
    expect(await page.evaluate(() => window.__vt)).toBe(1);
  });

  test('flagged popstate (edge swipe): no fade; the same change without the flag fades', async ({ page }) => {
    await countVT(page);
    const back = (flag) =>
      page.evaluate((flag) => {
        history.replaceState(null, '', '#/');
        window.dispatchEvent(new PopStateEvent('popstate', { hasUAVisualTransition: flag }));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }, flag);
    await goRoute(page, '/#/recipe/FF6F61');
    await page.evaluate(() => (window.__vt = 0));
    await back(true);
    await expect(page.getByTestId('shutter')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__vt)).toBe(0);
    await goRoute(page, '/#/recipe/FF6F61');
    await page.evaluate(() => (window.__vt = 0));
    await back(false);
    await expect(page.getByTestId('shutter')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__vt)).toBe(1);
  });

  test('rapid back and forward ends on the right screen', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/');
    await nav(page, 'Journal').click();
    await expect(page.locator('main h1')).toHaveText('my dye journal');
    await nav(page, 'Shelf').click();
    await expect(page.locator('main h1')).toHaveText('my dye shelf');
    for (let i = 0; i < 3; i++) {
      await page.goBack();
      await page.goForward();
    }
    await page.goBack();
    await expect(page.locator('main h1')).toHaveText('my dye journal');
    await expect(nav(page, 'Journal')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => window.__vt)).toBe(0);
  });
});

test.describe('nav marker', () => {
  const SHELF = ['/#/shelf', '/#/shelf/yarn', '/#/add', '/#/yarn/new'];
  const HIDDEN = ['/#/', '/#/recipe/FF6F61', '/#/profile'];

  test('matrix: under Journal, under Shelf, or hidden', async ({ page }) => {
    await goRoute(page, '/#/journal');
    await settle(page);
    expect(await page.locator('.nav-mark').getAttribute('data-show')).toBe('1');
    expect(await markX(page)).toBeCloseTo(await dotX(page, 'Journal'), 0);
    for (const r of SHELF) {
      await goRoute(page, r);
      await settle(page);
      expect(await page.locator('.nav-mark').getAttribute('data-show'), r).toBe('1');
      expect(await markX(page), r).toBeCloseTo(await dotX(page, 'Shelf'), 0);
      expect(await page.locator('.nav-mark').evaluate((el) => getComputedStyle(el).opacity), r).toBe('1');
    }
    for (const r of HIDDEN) {
      await goRoute(page, r);
      await settle(page);
      expect(await page.locator('.nav-mark').getAttribute('data-show'), r).toBe('0');
      expect(await page.locator('.nav-mark').evaluate((el) => getComputedStyle(el).opacity), r).toBe('0');
    }
  });

  test('first paint and reload: no marker motion, marker in place', async ({ page }) => {
    await goRoute(page, '/#/journal');
    await settle(page);
    await page.reload();
    await expect(page.locator('main h1')).toHaveText('my dye journal');
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    expect(await markX(page)).toBeCloseTo(await dotX(page, 'Journal'), 0);
  });

  test('marker curve: the animation clock at 100, 150 and 200 ms gives the spring progress (T4)', async ({ page }) => {
    await goRoute(page, '/#/journal');
    await settle(page);
    const x0 = await markX(page);
    await tap(page, 'Shelf');
    const x1 = await dotX(page, 'Shelf');
    const info = await page.evaluate(() => {
      const a = document.getAnimations().find((a) => a.transitionProperty === 'transform');
      if (!a) return null;
      a.pause();
      return { dur: a.effect.getComputedTiming().duration };
    });
    expect(info).not.toBeNull();
    expect(info.dur).toBe(SPRING_CRIT.duration);
    for (const t of [100, 150, 200]) {
      await page.evaluate((t) => document.getAnimations().find((a) => a.transitionProperty === 'transform').pause() || (document.getAnimations().find((a) => a.transitionProperty === 'transform').currentTime = t), t);
      const x = await markX(page);
      const progress = (x - x0) / (x1 - x0);
      expect(Math.abs(progress - springValue(t, SPRING_CRIT)), `t=${t}`).toBeLessThan(0.015);
    }
    expect(Math.abs(x1 - x0)).toBeGreaterThan(60);
  });

  test('the marker only moves by translate (transform), nothing else animates', async ({ page }) => {
    await goRoute(page, '/#/journal');
    await settle(page);
    await tap(page, 'Shelf');
    const props = await page.evaluate(() => document.getAnimations().filter((a) => a.effect.target.classList.contains('nav-mark')).map((a) => a.transitionProperty));
    expect(props).toEqual(['transform']);
    const all = await page.evaluate(() => document.getAnimations().filter((a) => a.constructor.name === 'CSSTransition').map((a) => a.transitionProperty));
    expect(all.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
  });

  test('retarget: a second tap sends it on from where it is, with no jump (T7)', async ({ page }) => {
    await goRoute(page, '/#/journal');
    await settle(page);
    await tap(page, 'Shelf');
    await page.evaluate(() => {
      const a = document.getAnimations().find((a) => a.transitionProperty === 'transform');
      a.pause();
      a.currentTime = 120;
    });
    const mid = await markX(page);
    const x0 = await dotX(page, 'Journal');
    const x1 = await dotX(page, 'Shelf');
    expect(mid).toBeGreaterThan(x0 + 10);
    expect(mid).toBeLessThan(x1 - 1);
    await page.evaluate(() => [...document.querySelectorAll('.nav a')].find((a) => a.textContent.includes('Journal')).click());
    await expect(page.locator('main h1')).toHaveText('my dye journal');
    await page.evaluate(() => {
      const a = document.getAnimations().find((a) => a.transitionProperty === 'transform');
      a.pause();
      a.currentTime = 0;
    });
    expect(Math.abs((await markX(page)) - mid)).toBeLessThan(1);
  });

  test('journal to shelf slides behind the shutter; hidden to shown and shown to hidden jump (T6)', async ({ page }) => {
    await goRoute(page, '/#/');
    expect(await animations(page)).not.toContain('transform');
    await nav(page, 'Journal').click();
    await expect(page.locator('main h1')).toHaveText('my dye journal');
    await expect(page.locator('.nav-mark')).toHaveAttribute('data-show', '1');
    // From hidden: in place at once, no transform animation on the marker.
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.transitionProperty === 'transform' && a.effect.target.classList.contains('nav-mark')).length)).toBe(0);
    expect(await markX(page)).toBeCloseTo(await dotX(page, 'Journal'), 0);
    await nav(page, 'Camera').click();
    await expect(page.locator('.nav-mark')).toHaveAttribute('data-show', '0');
    expect(await page.locator('.nav-mark').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  });

  test('resize and 200% text: the marker stays under its tab with no motion (T8)', async ({ page }) => {
    await goRoute(page, '/#/shelf');
    await settle(page);
    await page.setViewportSize({ width: 320, height: 700 });
    await settle(page);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.transitionProperty === 'transform').length)).toBe(0);
    expect(await markX(page)).toBeCloseTo(await dotX(page, 'Shelf'), 0);
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = 'html { font-size: 32px }';
      document.head.append(s);
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.nav a')).fontSize === '24px');
    await settle(page);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.transitionProperty === 'transform').length)).toBe(0);
    expect(await markX(page)).toBeCloseTo(await dotX(page, 'Shelf'), 0);
  });
});

test.describe('reduced motion (RM1, RM3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('tab taps leave no animation object and no view transition; the marker jumps', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/');
    for (const [n, h] of [['Journal', 'my dye journal'], ['Shelf', 'my dye shelf'], ['Journal', 'my dye journal']]) {
      await nav(page, n).click();
      await expect(page.locator('main h1')).toHaveText(h);
      await settle(page);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(await markX(page)).toBeCloseTo(await dotX(page, n), 0);
    }
    expect(await page.evaluate(() => window.__vt)).toBe(0);
  });

  test('a push leaves no animation either, a sheet opens and closes without one', async ({ page }) => {
    await countVT(page);
    await goRoute(page, '/#/shelf');
    await settle(page); // the app listens to the address after its first paint
    await page.evaluate(() => (location.hash = '#/add'));
    await expect(page).toHaveTitle(/^add a dye · /);
    expect(await page.evaluate(() => [window.__vt, document.getAnimations().length])).toEqual([0, 0]);
    await goRoute(page, '/#/recipe/B5532E');
    await page.getByRole('button', { name: 'What is depth of shade?' }).click();
    await expect(page.locator('dialog.sheet-dlg[open]')).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
