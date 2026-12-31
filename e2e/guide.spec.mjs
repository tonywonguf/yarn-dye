import { test, expect } from '@playwright/test';
import { WORDS, HOWTOS } from '../src/guide.js';

// The Guide. It opens only from the profile, takes deep links,
// loads clips only near the screen, and works offline with the still pictures.
const clipUrl = /\/guide\/[^/]+\.(webm|mp4)$/;

function watch(page) {
  const seen = { clips: [], api: [], guideNav: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (clipUrl.test(u.pathname)) seen.clips.push(u.pathname);
    if (u.pathname.startsWith('/api/')) seen.api.push(u.pathname);
  });
  page.on('framenavigated', (f) => f === page.mainFrame() && f.url().includes('#/guide') && seen.guideNav.push(f.url()));
  return seen;
}

const headingFocused = (page, id) => page.waitForFunction((x) => document.activeElement && document.activeElement.id === x, id);

test('the guide never opens by itself and has no badge', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/#/');
  await page.waitForTimeout(1500);
  for (const hash of ['#/journal', '#/shelf', '#/profile']) {
    await page.goto('/' + hash);
    await page.waitForTimeout(300);
  }
  expect(seen.guideNav).toEqual([]);
  expect(seen.clips).toEqual([]);
  expect(await page.evaluate(() => location.hash)).not.toContain('guide');
  await expect(page.locator('a[href^="#/guide"]:visible')).toHaveCount(1); // the one profile link, no badge
  await expect(page.locator('a[href^="#/guide"] .badge, a[href^="#/guide"] [class*="dot"]')).toHaveCount(0);
});

// The Guide link is on the profile, not in the camera header.
test('the profile link opens the Guide; back returns to the profile', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/#/profile');
  await page.locator('a.guide-link').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'guide' })).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('#/guide');
  await expect(page.locator('.g-flow')).toBeVisible();
  await expect(page.locator('.g-how')).toHaveCount(HOWTOS.length);
  await expect(page.locator('.g-word')).toHaveCount(WORDS.length);
  await page.getByRole('link', { name: 'Back' }).first().click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/profile');
  expect(seen.api).toEqual([]);
});

test('profile link opens the guide; back returns to the profile', async ({ page }) => {
  await page.goto('/#/profile');
  await page.getByRole('link', { name: 'Guide: pictures and words' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'guide' })).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).first().click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/profile');
});

test('a deep link to a word shows that card and focuses its heading', async ({ page }) => {
  await page.goto('/#/guide/colorway');
  await headingFocused(page, 'g-colorway-h');
  await expect(page.locator('#g-colorway')).toBeInViewport();
  await page.goto('/#/guide/how-mix');
  await headingFocused(page, 'g-how-mix-h');
  await expect(page.locator('#g-how-mix h3')).toBeInViewport();
});

test('an unknown deep link shows the top and says so', async ({ page }) => {
  await page.goto('/#/guide/no-such-word');
  await expect(page.locator('#live')).toContainText('not here any more');
  expect(await page.evaluate(() => scrollY)).toBeLessThan(5);
});

test('jumps inside the guide go to the part, without a screen change', async ({ page }) => {
  await page.goto('/#/guide');
  await page.getByRole('link', { name: 'words', exact: true }).first().click();
  await headingFocused(page, 'g-words');
  await expect(page.locator('#g-words')).toBeInViewport();
  await expect(page.getByRole('heading', { level: 1, name: 'guide' })).toHaveCount(1);
  // A word inside a how-to step goes to its card.
  await page.goto('/#/guide/how-journal');
  await page.locator('#g-how-journal').getByRole('link', { name: 'bin', exact: true }).first().click();
  await headingFocused(page, 'g-bin-h');
  await expect(page.locator('#g-bin')).toBeInViewport();
});

test('search finds words and says how many', async ({ page }) => {
  await page.goto('/#/guide/words');
  await page.getByTestId('guide-search').fill('bin');
  await expect(page.locator('.g-word').first()).toContainText('bin');
  const n = await page.locator('.g-word').count();
  expect(n).toBeLessThan(WORDS.length);
  await expect(page.locator('#live')).toContainText(`${n} word`);
  await page.getByTestId('guide-search').fill('zzzz');
  await expect(page.locator('.g-word')).toHaveCount(0);
  await expect(page.locator('#live')).toContainText('No word matches');
});

for (const w of WORDS) {
  test(`"where" for ${w.word} opens the app screen`, async ({ page }) => {
    await page.goto('/#/guide/' + w.id);
    await page.getByTestId('where-' + w.id).click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe(w.where.href);
    await expect(page.locator('main.screen:not([aria-busy]) h1').first()).toBeVisible();
  });
}

test('clips load only near the screen', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/#/guide');
  await page.waitForTimeout(800);
  // Only a clip near the first screen may load (the first how-to on a wide screen); the mix clip is far down.
  expect(seen.clips.filter((p) => !p.startsWith('/guide/sample.'))).toEqual([]);
  await page.locator('#g-how-mix').scrollIntoViewIfNeeded();
  await expect.poll(() => seen.clips.some((p) => p.startsWith('/guide/mix.'))).toBe(true);
  expect(seen.clips.every((p) => /\/guide\/(sample|journal|mix)\./.test(p))).toBe(true);
});

test('a clip poster loads when its card comes near, so no panel stays empty', async ({ page }) => {
  const posters = [];
  page.on('requestfinished', (r) => new URL(r.url()).pathname === '/guide/mix.webp' && posters.push(r.url()));
  await page.goto('/#/guide/how-mix');
  await expect.poll(() => posters.length).toBeGreaterThan(0);
  const shown = await page.getByTestId('clip-mix').evaluate(
    (v) => new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img.naturalWidth > 0 && v.getAttribute('poster') === '/guide/mix.webp');
      img.onerror = () => ok(false);
      img.src = v.getAttribute('poster');
    }),
  );
  expect(shown).toBe(true);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('shows the still, loads no clip, and play starts it', async ({ page }) => {
    const seen = watch(page);
    await page.goto('/#/guide/how-mix');
    await headingFocused(page, 'g-how-mix-h');
    await page.waitForTimeout(800);
    expect(seen.clips).toEqual([]);
    const video = page.getByTestId('clip-mix');
    await expect(video).toHaveAttribute('poster', '/guide/mix.webp');
    expect(await video.evaluate((v) => v.autoplay || !v.paused)).toBe(false);
    await page.getByTestId('play-mix').click();
    await expect.poll(() => seen.clips.some((p) => p.startsWith('/guide/mix.'))).toBe(true);
    await expect(page.getByTestId('play-mix')).toHaveAttribute('aria-label', 'Pause the clip');
  });
});

test('works offline after the first visit: steps and stills', async ({ page, context }) => {
  await page.goto('/#/guide');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await expect(page.getByRole('heading', { level: 1, name: 'guide' })).toBeVisible();
  const cached = await page.evaluate(async () => Promise.all(['/guide/sample.webp', '/guide/journal.webp', '/guide/mix.webp', '/guide/mix.webm'].map(async (u) => !!(await caches.match(u)))));
  expect(cached).toEqual([true, true, true, false]);
  await context.setOffline(true);
  await page.goto('/#/guide/how-mix');
  await page.reload();
  await expect(page.locator('#g-how-mix ol li').first()).toBeVisible();
  await expect(page.getByTestId('clip-mix')).toHaveAttribute('poster', '/guide/mix.webp');
  await context.setOffline(false);
});

test('no sideways scroll on the guide', async ({ page }) => {
  await page.goto('/#/guide');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('fast touch fling on the guide scrolls smoothly', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop-1280', 'touch only');
  await page.goto('/#/guide');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (t) => {
      window.__frames.push(t - last);
      last = t;
      if (window.__frames.length < 60) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const cdp = await page.context().newCDPSession(page);
  const pt = (y) => [{ x: 195, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(760) });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(760 - i * 100) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200);
  const y = await page.evaluate(() => scrollY);
  const frames = await page.evaluate(() => window.__frames.slice(1).sort((a, b) => a - b));
  const p95 = frames[Math.floor(frames.length * 0.95)];
  console.log(`guide fling: scrollY ${y}, frame p95 ${p95.toFixed(1)} ms`);
  expect(p95).toBeLessThan(50);
  expect(y).toBeGreaterThan(500);
  await expect(page.locator('.nav')).toBeInViewport();
});
