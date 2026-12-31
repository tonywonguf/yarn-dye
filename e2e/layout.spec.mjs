import { test, expect } from '@playwright/test';
import { SCREENS, measure, seedLayout } from './layout-measure.mjs';

// Cross-screen alignment (DESIGN.md "Layout grid"). Every screen renders one
// ScreenHeader, so the shared parts sit on the same lines everywhere. Runs on phone-390, iphone-15
// and desktop-1280. A screen that drifts by more than 1 px fails here.
const near = (a, b, what) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(1);

async function all(page) {
  await seedLayout(page);
  const out = {};
  for (const sc of SCREENS) {
    await page.goto('about:blank');
    await page.goto('/' + sc.hash);
    await page.locator('main.screen:not([aria-busy]) > [data-testid="screen-header"]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    out[sc.name] = { ...sc, m: await page.evaluate(measure) };
  }
  return Object.values(out);
}

test('every screen puts the shared header parts on the same lines', async ({ page }) => {
  const rows = await all(page);
  const ref = rows.find((r) => r.name === 'journal').m;
  for (const { name, kind, m } of rows) {
    // One header, first in the screen; the avatar lives only in its avatar slot.
    expect(m.head, name).not.toBeNull();
    if (name === 'profile') {
      expect(m.avatars, name).toBe(0);
    } else {
      expect(m.avatars, name).toBe(1);
      expect(m.avatarInHeader, name).toBe(true);
      for (const k of ['x', 'y', 'w', 'h']) near(m.avatar[k], ref.avatar[k], `${name} avatar ${k}`);
    }
    near(m.left, ref.left, `${name} left edge`);
    near(m.head.y, ref.head.y, `${name} header top`);
    near(m.nav.y, ref.nav.y, `${name} tab bar`);
    near(m.nav.h, ref.nav.h, `${name} tab bar height`);
    // Same kind, same lines: title baseline, sub, chip row, first content.
    const peer = rows.find((r) => r.kind === kind).m;
    near(m.baseline, peer.baseline, `${name} title baseline`);
    expect(m.titleFont, name).toBe(peer.titleFont);
    // The guide has a sub line like the root screens, then its own jump chips (not pill tabs).
    if (kind === 'guide') near(m.sub.y, ref.sub.y, `${name} sub`);
    if (kind === 'root') {
      near(m.sub.y, peer.sub.y, `${name} sub`);
      near(m.chips.y, peer.chips.y, `${name} chip row`);
    }
    near(m.content.y, peer.content.y, `${name} first content`);
  }
  // The grid itself (DESIGN.md "Layout grid"): row 1 is 44 px with the avatar on its top, the sub
  // row starts 4 px below it, and the first content of a pushed screen 12 px below row 1.
  near(ref.avatar.y - ref.head.y, 0, 'avatar on row 1');
  near(ref.sub.y - ref.head.y, 48, 'sub row');
  near(rows.find((r) => r.kind === 'sub').m.content.y - ref.head.y, 56, 'pushed screen content');
  // Pushed screens and the camera start their content on the same line.
  const sub = rows.find((r) => r.kind === 'sub').m;
  near(rows.find((r) => r.kind === 'brand').m.content.y, sub.content.y, 'camera first content');
});

test('the pill tabs of the journal, my colors and the shelf share their top, height and left edge', async ({ page }) => {
  const rows = await all(page);
  const tabs = ['journal', 'my colors', 'dye shelf', 'yarn shelf'].map((n) => rows.find((r) => r.name === n).m.chips);
  for (const t of tabs.slice(1)) for (const k of ['x', 'y', 'h']) near(t[k], tabs[0][k], `pill tabs ${k}`);
});

test('the first title line is centered on the avatar, for both title sizes', async ({ page }) => {
  for (const { kind, m } of await all(page)) {
    if (!m.avatar || kind === 'brand') continue;
    const fs = parseFloat(m.titleFont);
    // The first line box (line-height 1, so 1em tall) starts after the top padding.
    near(m.title.y + m.titlePad + fs / 2, m.avatar.y + m.avatar.h / 2, `${kind} title center`);
  }
});

test('a long bin name wraps, and the avatar and the back edge stay on their lines', async ({ page }) => {
  const long = 'Winter sock yarn, the long-repeat kettles'.slice(0, 40); // cleanName keeps 40 characters
  await page.addInitScript((name) => {
    if (sessionStorage.getItem('bin')) return;
    sessionStorage.setItem('bin', '1');
    localStorage.setItem('yd.v1.folders', JSON.stringify([{ id: 'f-long', name, parent: null }]));
  }, long);
  const rows = await all(page);
  const ref = rows.find((r) => r.name === 'journal').m;
  await page.goto('about:blank');
  await page.goto('/#/journal?f=f-long');
  await expect(page.getByRole('heading', { level: 1, name: long })).toBeVisible();
  const m = await page.evaluate(measure);
  if (page.viewportSize().width < 900) expect(m.title.h).toBeGreaterThan(parseFloat(m.titleFont) * 1.5); // it wraps on a phone
  for (const k of ['x', 'y']) near(m.avatar[k], ref.avatar[k], `avatar ${k}`);
  near(m.left, ref.left, 'left edge');
  near(m.baseline, ref.baseline, 'first line baseline');
  await expect(page.locator('.hdr-sub .crumbs')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
