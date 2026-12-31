import { test, expect } from '@playwright/test';
import { goRoute } from './helpers.mjs';

// FEEL.md section 7 (P1, P2) and R1, RM4: press feedback.
// The probe looks at the first frame callback after pointerdown. Curves are read with the animation clock set, not by waiting.

test.use({ serviceWorkers: 'block' });

const TARGETS = [
  { name: 'nav item', route: '/#/shelf', sel: '.nav a[href="#/journal"]', token: '--press-sm', scale: 0.95 },
  { name: 'shutter', route: '/#/shelf', sel: '.nav a.shoot', token: '--press-shutter', scale: 0.9 },
  { name: 'button', route: '/#/', sel: '.btn:visible', token: '--press-md', scale: 0.97 },
];

// Arm a probe: on the next pointerdown on `sel`, record the state at the first frame callback.
const arm = (page, sel) =>
  page.evaluate((sel) => {
    window.__press = null;
    const el = document.querySelector(sel.replace(':visible', ''));
    const target = [...document.querySelectorAll(sel.replace(':visible', ''))].find((e) => e.getClientRects().length) || el;
    target.addEventListener(
      'pointerdown',
      () =>
        requestAnimationFrame(() => {
          const tr = target.getAnimations().filter((a) => a.transitionProperty === 'transform');
          let end = null;
          if (tr.length) {
            tr[0].pause();
            tr[0].currentTime = tr[0].effect.getComputedTiming().duration;
            end = new DOMMatrix(getComputedStyle(target).transform).a;
            tr[0].play();
          } else {
            end = new DOMMatrix(getComputedStyle(target).transform).a;
          }
          window.__press = { active: target.matches(':active'), transitions: tr.length, duration: tr[0]?.effect.getComputedTiming().duration ?? 0, end };
        }),
      { once: true, capture: true },
    );
  }, sel);

const center = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};

test.describe('press (R1, P1)', () => {
  for (const t of TARGETS) {
    test(`press shows in the next frame: ${t.name} scales to ${t.token}`, async ({ page }) => {
      await goRoute(page, t.route);
      const [x, y] = await center(page, t.sel);
      await arm(page, t.sel);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.waitForFunction(() => window.__press);
      const p = await page.evaluate(() => window.__press);
      expect(p.active).toBe(true);
      expect(p.transitions).toBe(1);
      expect(p.duration).toBe(120); // --dur-press
      expect(p.end).toBeCloseTo(t.scale, 5);
      await page.mouse.up();
    });
  }

  test('P2: no script holds the press: the pressed state is gone at the first frame after the finger lifts', async ({ page }) => {
    await goRoute(page, '/#/');
    const sel = '.btn:visible';
    const [x, y] = await center(page, sel);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect.poll(() => page.locator(sel).first().evaluate((e) => e.matches(':active'))).toBe(true);
    await page.locator(sel).first().evaluate((e) => {
      window.__up = null;
      e.addEventListener('pointerup', () => requestAnimationFrame(() => (window.__up = { active: e.matches(':active') })), { once: true });
    });
    await page.mouse.up();
    await page.waitForFunction(() => window.__up);
    expect((await page.evaluate(() => window.__up)).active).toBe(false);
  });
});

test.describe('press with reduced motion (RM4)', () => {
  test.use({ reducedMotion: 'reduce' });
  test('the pressed scale shows at once, with no animation object', async ({ page }) => {
    await goRoute(page, '/#/shelf');
    const sel = '.nav a.shoot';
    const [x, y] = await center(page, sel);
    await arm(page, sel);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForFunction(() => window.__press);
    const p = await page.evaluate(() => window.__press);
    expect(p.active).toBe(true);
    expect(p.transitions).toBe(0);
    expect(p.end).toBeCloseTo(0.9, 5);
    await page.mouse.up();
  });
});
