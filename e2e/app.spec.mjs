import { test, expect } from '@playwright/test';
import { deltaEHex, hexShown, tapImage, typeHex, openJar, removeJar, unfold, openHexField, keepMoreOpen, saveTyped } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;

test.describe('camera screen', () => {
  test('photo upload: white card corrects warm light to the true coral', async ({ page }) => {
    const requests = [];
    page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), size: (r.postDataBuffer() || Buffer.alloc(0)).length }));
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(photo);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    // Without a card: approximate
    await tapImage(page, 470, 240);
    await expect(page.locator('.finder .status')).toContainText('Approximate');
    const rough = await hexShown(page);
    // With the card
    await page.getByRole('button', { name: 'white card' }).click();
    await tapImage(page, 150, 240);
    await expect(page.locator('.finder .status')).toContainText('Light corrected');
    const hex = await hexShown(page);
    const dE = deltaEHex(hex, '#FF6F61');
    console.log(`photo: uncorrected-fallback ${rough} (dE ${deltaEHex(rough, '#FF6F61').toFixed(2)}), card ${hex} (dE ${dE.toFixed(2)})`);
    expect(dE).toBeLessThan(5);
    // Privacy: nothing left the origin, nothing was posted.
    for (const r of requests) {
      expect(new URL(r.url).origin).toBe(new URL(page.url()).origin);
      expect(r.method).toBe('GET');
      expect(r.size).toBe(0);
    }
  });

  test('fake camera: live preview, freeze, card and yarn taps', async ({ page }) => {
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Open camera' }).click();
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'live');
    await page.waitForFunction(() => document.querySelector('.finder video')?.videoWidth > 0);
    const [vw, vh] = await page.evaluate(() => [document.querySelector('video').videoWidth, document.querySelector('video').videoHeight]);
    await page.getByRole('button', { name: 'white card' }).click();
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    const sx = vw / 640;
    const sy = vh / 480;
    await tapImage(page, 150 * sx, 240 * sy, vw, vh, 'cover');
    await tapImage(page, 470 * sx, 240 * sy, vw, vh, 'cover');
    const hex = await hexShown(page);
    const dE = deltaEHex(hex, '#FF6F61');
    console.log(`camera: ${hex} dE ${dE.toFixed(2)} (${vw}x${vh})`);
    expect(dE).toBeLessThan(5);
    await expect(page.getByRole('button', { name: 'Retake' })).toBeVisible();
  });

  test('typed hex shows the result sheet with jars', async ({ page }) => {
    await typeHex(page, '#ff6f61');
    await expect(page.getByTestId('hex')).toHaveText('#FF6F61');
    await expect(page.locator('.sheet')).not.toContainText('C0 M56 Y61 K0');
    // The grams are on the card.
    await page.getByRole('link', { name: 'Get the recipe' }).click();
    await expect(page.getByTestId('stock-magenta')).toHaveText('14.0 g stock');
    await expect(page.getByTestId('stock-yellow')).toHaveText('16.0 g stock');
  });

  test('bad hex shows an error', async ({ page }) => {
    await typeHex(page, 'nope');
    await expect(page.getByRole('alert')).toContainText('#FF6F61');
  });
});

test.describe('recipe', () => {
  test('golden numbers, all color formats, editable weights', async ({ page }) => {
    await typeHex(page, '#FF6F61');
    await page.getByRole('link', { name: /Get the recipe/ }).click();
    await expect(page.getByTestId('stock-magenta')).toHaveText('14.0 g stock');
    await expect(page.getByTestId('stock-yellow')).toHaveText('16.0 g stock');
    await unfold(page, /color data/i);
    for (const k of ['hex', 'rgb', 'hsl', 'hsv', 'cmyk', 'lab', 'lch', 'nearest-name']) await expect(page.getByTestId('meta-' + k)).not.toBeEmpty();
    await expect(page.getByTestId('meta-rgb')).toHaveText('255 · 111 · 97');
    // The ritual math section is gone.
    await expect(page.getByText('the ritual math')).toHaveCount(0);
    await page.fill('#yarn', '200');
    await expect(page.getByTestId('stock-magenta')).toHaveText('29.0 g stock'); // 2 g x 30% x 47.86% = 0.287 -> 0.29 g dye (notebook rounding)
    await expect(page.getByTestId('stock-yellow')).toHaveText('31.0 g stock');
    await unfold(page, /recipe settings/);
    await page.fill('#stock', '2');
    await expect(page.getByTestId('stock-magenta')).toHaveText('14.5 g stock');
    await page.getByRole('button', { name: 'precise', exact: true }).click();
    await expect(page.getByTestId('stock-magenta')).toHaveText('14.8 g stock');
    // Changes on the card are for this card; a reload starts from their profile defaults.
    await page.reload();
    await expect(page.locator('#yarn')).toHaveValue('100');
    // Each pot line names a real jar
    await expect(page.getByTestId('pot-line').first()).toContainText(/Jacquard|Dharma/);
  });

  test('a color that needs a missing jar says so', async ({ page }) => {
    await page.goto('/#/shelf');
    for (const name of ['Turquoise', 'True Turquoise']) await removeJar(page, name);
    await page.goto('/#/recipe/367588');
    await expect(page.locator('.warn-text')).toContainText('No cyan jar');
  });
});

test.describe('journal', () => {
  test('save, reopen and delete with undo (no warm or cool filter)', async ({ page }) => {
    await page.goto('/#/recipe/FF6F61');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await page.goto('/#/recipe/367588');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await page.getByRole('link', { name: 'Journal' }).click();
    await expect(page.getByTestId('journal-card')).toHaveCount(2);
    await expect(page.getByRole('button', { name: /^(Warm|Cool)$/ })).toHaveCount(0);
    await page.getByTestId('journal-card').filter({ hasText: '#367588' }).click();
    await expect(page.getByRole('heading', { name: 'recipe card' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove from journal' }).click();
    await expect(page.getByTestId('journal-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('journal-card')).toHaveCount(2);
  });
});

test.describe('shelf and catalog', () => {
  test('default shelf, delete, add from catalog, role change, survives reload', async ({ page }) => {
    await page.goto('/#/shelf');
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
    await expect(page.getByTestId('reach-num')).toContainText('%');
    await removeJar(page, 'Magenta');
    await expect(page.getByTestId('jar-row')).toHaveCount(8);
    await page.getByRole('link', { name: 'add dye', exact: true }).click();
    await page.fill('#q', '410');
    await expect(page.getByTestId('hit').first()).toContainText('410');
    await page.getByTestId('hit').first().getByRole('button').click();
    await expect(page.getByTestId('hit').first().getByRole('button')).toHaveText('on shelf');
    await page.getByRole('link', { name: 'Back to shelf' }).click();
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
    const role = page.getByRole('dialog').getByRole('button', { name: 'cyan', exact: true });
    await openJar(page, 'Kelly Green');
    await role.click();
    await expect(role).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
    await expect(page.locator('body')).not.toContainText('643 Magenta');
    await openJar(page, 'Kelly Green');
    await expect(role).toHaveAttribute('aria-pressed', 'true');
  });

  test('search by name, number and color with brand filter', async ({ page }) => {
    await page.goto('/#/add');
    await page.fill('#q', 'turq');
    await expect(page.getByTestId('hit')).toHaveCount(2);
    await page.getByRole('button', { name: 'Dharma' }).click();
    await expect(page.getByTestId('hit')).toHaveCount(1);
    await expect(page.getByTestId('hit')).toContainText('424 True Turquoise');
    await page.getByRole('button', { name: 'All brands' }).click();
    await page.fill('#q', '624');
    await expect(page.getByTestId('hit').first()).toContainText('624 Turquoise');
    await page.fill('#q', '#00B6EA');
    await expect(page.getByTestId('hit-count')).toContainText('closest colors first');
    await expect(page.getByTestId('hit').first()).toContainText('424 True Turquoise');
  });

  test('custom dye with color from a photo', async ({ page }) => {
    await page.goto('/#/add');
    await page.getByRole('button', { name: 'Add a custom dye' }).click();
    await page.fill('#cname', 'Coral test');
    await page.getByTestId('custom-file').setInputFiles(photo);
    await expect(page.locator('.picker')).toBeVisible();
    const box = await page.locator('.picker .tap-layer').boundingBox();
    const s = Math.min(box.width / 640, box.height / 480);
    await page.locator('.picker .tap-layer').click({ position: { x: (box.width - 640 * s) / 2 + 470 * s, y: (box.height - 480 * s) / 2 + 240 * s } });
    await expect(page.locator('#chex')).toHaveValue(/^#[0-9A-F]{6}$/);
    await page.getByRole('button', { name: 'Save to shelf' }).click();
    await page.goto('/#/shelf');
    await expect(page.getByText('Coral test', { exact: true })).toBeVisible();
  });
});

test.describe('offline and app shell', () => {
  test('works offline after the first visit', async ({ page, context }) => {
    await page.goto('/#/shelf');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await removeJar(page, 'Magenta');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
    await expect(page.getByTestId('jar-row')).toHaveCount(8);
    await page.goto('/#/recipe/FF6F61');
    await expect(page.getByTestId('stock-magenta')).toBeVisible();
    await context.setOffline(false);
  });

  // The Guide link is on the profile.
  test('bottom nav reaches every screen and the profile opens the Guide', async ({ page }) => {
    await page.goto('/#/');
    await page.getByRole('link', { name: 'Shelf' }).click();
    await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
    await page.getByRole('link', { name: 'Journal' }).click();
    await expect(page.getByRole('heading', { name: 'my dye journal' })).toBeVisible();
    await page.getByRole('link', { name: 'Camera' }).click();
    await page.getByTestId('me-btn').click();
    await page.locator('a.guide-link').click();
    await expect(page).toHaveURL(/#\/guide/);
    await expect(page.getByTestId('quick-start').locator('li')).toHaveCount(3);
    await expect(page.locator('main')).toContainText('December 2025');
    await expect(page.locator('main')).not.toContainText('No accounts');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to profile', exact: true }).click();
    await page.getByRole('link', { name: 'Back to camera', exact: true }).click();
    await expect(page).toHaveURL(/#\/$/);
  });

  test('fast touch fling on the recipe scrolls smoothly to the end', async ({ page }) => {
    await page.goto('/#/recipe/FF6F61');
    await page.waitForTimeout(300);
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
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const frames = await page.evaluate(() => window.__frames.slice(1).sort((a, b) => a - b));
    const p95 = frames[Math.floor(frames.length * 0.95)];
    console.log(`fling: scrollY ${y} of ${max}, frame p95 ${p95.toFixed(1)} ms`);
    expect(p95).toBeLessThan(50);
    expect(y).toBeGreaterThan(max * 0.9);
    await expect(page.locator('.nav')).toBeInViewport();
  });
});

// The one button of the sheet is in thumb reach, and a typed color saves on the card.
test('the result sheet saves to the journal in thumb reach', async ({ page }) => {
  await page.goto('/#/');
  await openHexField(page);
  await page.fill('#hexin', '#2E6DB4');
  await page.getByRole('button', { name: 'Go' }).click();
  const get = page.locator('.sheet').getByRole('link', { name: 'Get the recipe' });
  const b = await get.boundingBox();
  expect(b.y).toBeGreaterThan(page.viewportSize().height * 0.4);
  await saveTyped(page);
  await expect(page.locator('.toast')).toContainText('to your journal');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('yd.v1.journal'))).map((e) => e.hex)).toEqual(['#2E6DB4']);
});
