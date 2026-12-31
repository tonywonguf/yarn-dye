import { test, expect } from '@playwright/test';
import { tapImage, keepMoreOpen } from './helpers.mjs';
import { hexToHsl } from '../src/picker.js';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const shots = process.env.SHOTS_DIR;
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png` });

// Real touch input through the DevTools protocol (pointerType "touch", like a thumb).
async function touchDrag(page, points) {
  const cdp = await page.context().newCDPSession(page);
  const [first, ...rest] = points;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: first.x, y: first.y }] });
  for (const p of rest) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(8); // a thumb sends about one move per frame
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function geometry(page) {
  const svg = page.getByTestId('yarn-picker');
  // Center the picker above the bottom bar, as their thumb would.
  await svg.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = await svg.boundingBox();
  const k = b.width / 300;
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const at = (deg, r) => ({ x: c.x + Math.sin((deg * Math.PI) / 180) * r * k, y: c.y - Math.cos((deg * Math.PI) / 180) * r * k });
  return { c, k, at };
}
// The picker folds away after a pick; the color row (or the big avatar) opens it.
// The open from the avatar ends with a scroll after the fold move (FEEL.md F7). Wait until the move time is over
// and the page has not scrolled for 10 frames, so a position read now is still right at the drag.
const openDone = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const t0 = performance.now();
        let y = scrollY;
        let still = 0;
        const tick = () => {
          still = scrollY === y ? still + 1 : 0;
          y = scrollY;
          if ((performance.now() - t0 > 600 && still >= 10) || performance.now() - t0 > 3000) return done();
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

async function openPicker(page) {
  await page.goto('/#/profile');
  await page.getByTestId('color-row').click();
  await expect(page.getByTestId('yarn-picker')).toBeVisible();
  // Measure the ring only after the unfold animation and any scroll into view have settled.
  await page.locator('#yp-fold').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await page.waitForTimeout(100);
}
const shown = (page) => page.getByTestId('yarn-picker').getAttribute('data-hex');
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.profile') || '{}'));

test.describe('yarn color picker', () => {
  test('drag the knot around the ring with a thumb: the ball recolors, release saves', async ({ page }) => {
    await openPicker(page);
    const g = await geometry(page);
    const before = await shown(page);
    const startHue = hexToHsl(before).h;
    // From the knot, around a quarter turn, in many small steps.
    const pts = [];
    for (let i = 0; i <= 30; i++) pts.push(g.at(startHue + i * 4, 124));
    const fills = [];
    page.on('console', () => {});
    await touchDrag(page, pts.slice(0, 16));
    await expect(page.getByTestId('yarn-picker')).not.toHaveClass(/dragging/);
    const mid = await shown(page);
    fills.push(mid);
    await touchDrag(page, [g.at(startHue + 60, 124), g.at(startHue + 90, 124), g.at(startHue + 120, 124)]);
    const after = await shown(page);
    expect(after).not.toBe(before);
    expect(Math.abs(((hexToHsl(after).h - (startHue + 120) + 540) % 360) - 180)).toBeLessThan(4);
    await expect.poll(async () => (await saved(page)).color).toBe(after);
    expect((await saved(page)).recent[0]).toBe(after);
    await shot(page, 'picker-hue');
    await page.reload();
    await expect(page.getByTestId('color-row')).toContainText(after);
    await page.goto('/#/shelf');
    await expect(page.getByTestId('me-btn').locator('circle').first()).toBeVisible();
  });

  test('drag the ball for shade: up is lighter, right is brighter', async ({ page }) => {
    await openPicker(page);
    const g = await geometry(page);
    await touchDrag(page, [{ x: g.c.x, y: g.c.y }, { x: g.c.x, y: g.c.y + 20 * g.k }, { x: g.c.x + 10 * g.k, y: g.c.y + 30 * g.k }]);
    const deep = hexToHsl(await shown(page));
    await touchDrag(page, [{ x: g.c.x, y: g.c.y }, { x: g.c.x + 20 * g.k, y: g.c.y - 20 * g.k }, { x: g.c.x + 40 * g.k, y: g.c.y - 40 * g.k }]);
    const light = hexToHsl(await shown(page));
    expect(light.l).toBeGreaterThan(deep.l + 20);
    expect(light.s).toBeGreaterThan(deep.s);
    await shot(page, 'picker-shade');
  });

  test('hex field takes #RGB and #RRGGBB and stays in sync both ways', async ({ page }) => {
    await openPicker(page);
    const hex = page.locator('#yp-hex');
    await hex.fill('#36c');
    await expect.poll(() => shown(page)).toBe('#3366CC');
    await hex.press('Enter');
    await expect.poll(async () => (await saved(page)).color).toBe('#3366CC');
    // Enter is a pick: the picker folds, the color row shows the color, a tap opens it again.
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    await expect(page.getByTestId('color-row')).toContainText('#3366CC');
    await page.getByTestId('color-row').click();
    await expect(hex).toHaveValue('#3366CC');
    await hex.fill('9B6BC7');
    await hex.press('Enter');
    await expect.poll(async () => (await saved(page)).color).toBe('#9B6BC7');
    await page.getByTestId('color-row').click();
    await hex.fill('#12');
    await expect(hex).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.yp .note')).toContainText('3 or 6 hex digits');
    await hex.blur();
    await expect(hex).toHaveValue('#9B6BC7');
    // Ring to field: a drag updates the field.
    const g = await geometry(page);
    await touchDrag(page, [g.at(200, 124), g.at(205, 124)]);
    await expect(hex).toHaveValue(await shown(page));
  });

  test('keyboard and screen reader: arrows move hue and shade, value text names the color', async ({ page }) => {
    await openPicker(page);
    await page.locator('#yp-hex').fill('#FF6F61');
    await page.locator('#yp-hex').press('Enter');
    // Keyboard users open it again from the color row (a button with aria-expanded).
    const row = page.getByTestId('color-row');
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    const ring = page.getByRole('slider', { name: /Yarn hue/ });
    await ring.focus();
    const h0 = Number(await ring.getAttribute('aria-valuenow'));
    for (let i = 1; i <= 3; i++) {
      await ring.press('ArrowRight');
      await expect(ring).toHaveAttribute('aria-valuenow', String((h0 + 5 * i) % 360));
    }
    await expect(ring).toHaveAttribute('aria-valuetext', /hue \d+ degrees, .+, #[0-9A-F]{6}/);
    const pad = page.getByRole('slider', { name: /Yarn shade/ });
    await pad.focus();
    const l0 = Number(await pad.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(pad).toHaveAttribute('aria-valuenow', String(Math.min(92, l0 + 12)));
    await expect(pad).toHaveAttribute('aria-valuetext', /lightness \d+%, saturation \d+%, .+, #[0-9A-F]{6}/);
    await expect.poll(async () => (await saved(page)).color).toBe(await shown(page));
  });

  test('quick picks from recent, journal and shelf; eyedropper from a photo', async ({ page }) => {
    await page.goto('/#/recipe/367588');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await openPicker(page);
    await expect(page.getByRole('group', { name: 'from your journal' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'from your shelf' }).getByTestId('quick-pick')).not.toHaveCount(0);
    await page.getByRole('group', { name: 'from your journal' }).getByRole('button', { name: 'Use #367588' }).click();
    await expect.poll(async () => (await saved(page)).color).toBe('#367588');
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    // The big avatar opens it too.
    await page.getByTestId('avatar-toggle').click();
    await page.getByRole('group', { name: 'from your shelf' }).getByTestId('quick-pick').first().click();
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    await page.getByTestId('color-row').click();
    await expect(page.getByRole('group', { name: 'recent' }).getByTestId('quick-pick')).toHaveCount(2);
    await shot(page, 'picker-quick');
    // Eyedropper
    await page.getByRole('button', { name: /pick it from a photo/ }).click();
    await expect(page.locator('.pick-banner')).toBeVisible();
    await page.getByTestId('file').setInputFiles(photo);
    await page.getByRole('button', { name: 'white card' }).click();
    await tapImage(page, 150, 240);
    await tapImage(page, 470, 240);
    const hex = await page.getByTestId('hex').textContent();
    await shot(page, 'picker-eyedropper');
    await page.getByRole('button', { name: 'Use for my yarn ball' }).click();
    await expect(page.getByRole('heading', { name: 'your profile' })).toBeVisible();
    await expect.poll(async () => (await saved(page)).color).toBe(hex);
    await expect(page.getByTestId('color-row')).toContainText(hex);
  });

  test('folds after a pick and opens from the avatar; a drag does not fold it', async ({ page }) => {
    await page.goto('/#/profile');
    const toggle = page.getByTestId('avatar-toggle');
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.getByTestId('yarn-picker')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await openDone(page);
    // Fine-tuning with a drag keeps it open.
    const g = await geometry(page);
    await touchDrag(page, [g.at(200, 124), g.at(230, 124)]);
    await expect(page.getByTestId('yarn-picker')).toBeVisible();
    // A quick pick folds it. The color of the drag is in the recent row the next time, so no row moves now.
    await expect(page.getByRole('group', { name: 'recent' })).toHaveCount(0);
    await page.getByRole('group', { name: 'from your shelf' }).getByTestId('quick-pick').first().click();
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // The avatar again closes it when open.
    await toggle.click();
    await toggle.click();
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
  });

  test('cheap to drag: no long tasks, one paint per frame, no layout shift', async ({ page }) => {
    await openPicker(page);
    const g = await geometry(page);
    await page.evaluate(() => {
      window.__long = [];
      window.__shift = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: false });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__shift += e.value))).observe({ type: 'layout-shift', buffered: false });
      window.__writes = 0;
      const ball = document.querySelector('.yp-pad circle[r="66"]') || document.querySelector('.yp-ball > circle');
      new MutationObserver((m) => (window.__writes += m.length)).observe(ball, { attributes: true });
    });
    const pts = [];
    for (let i = 0; i <= 120; i++) pts.push(g.at(i * 3, 124));
    await touchDrag(page, pts);
    const r = await page.evaluate(() => ({ long: window.__long, shift: window.__shift, writes: window.__writes }));
    console.log(`drag of 121 moves: long tasks ${JSON.stringify(r.long)}, ball repaints ${r.writes}, layout shift ${r.shift}`);
    expect(r.long.filter((d) => d > 50)).toEqual([]);
    expect(r.writes).toBeLessThanOrEqual(122);
    expect(r.shift).toBe(0);
  });

  test('reduced motion: no wiggle, no bounce', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPicker(page);
    const g = await geometry(page);
    const cdp = await page.context().newCDPSession(page);
    const p = g.at(30, 124);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await expect(page.getByTestId('yarn-picker')).toHaveClass(/dragging/);
    const anim = await page.locator('.yp-thread').evaluate((e) => getComputedStyle(e).animationName);
    expect(anim).toBe('none');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  });
});
