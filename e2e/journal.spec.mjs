import { test, expect } from '@playwright/test';
import { tapImage, goRoute, unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const shots = process.env.SHOTS_DIR;
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, fullPage: true });

async function saveFromPhoto(page, x = 470) {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
  await tapImage(page, x, 240);
  await page.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
  await expect(page.getByTestId('ref-card')).toBeVisible();
}
const idb = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('yd-media', 1);
        r.onsuccess = () => {
          const s = r.result.transaction('files').objectStore('files');
          const out = [];
          s.openCursor().onsuccess = (e) => {
            const c = e.target.result;
            if (!c) return res(out);
            out.push({ key: c.key, size: c.value.size, type: c.value.type });
            c.continue();
          };
        };
      }),
  );

test.describe('journal photos', () => {
  test('a saved color keeps its crop, card crop and the full photo, shared between colors', async ({ page }) => {
    await page.addInitScript(() => {
      window.__persist = 0;
      if (navigator.storage) navigator.storage.persist = async () => (window.__persist++, true);
    });
    await saveFromPhoto(page);
    await expect(page.locator('.ref-thumb img')).toBeVisible();
    await expect(page.getByTestId('ref-light')).toHaveText('white card, light corrected');
    await expect(page.locator('.ref-card-crop img')).toBeVisible();
    expect(await page.evaluate(() => window.__persist)).toBe(1);
    await shot(page, 'recipe-saved');
    // A second color from the same picture shares the photo.
    await page.goto('/#/');
    await tapImage(page, 300, 120);
    await page.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
    await expect(page.getByTestId('ref-card')).toBeVisible();
    await expect.poll(async () => (await idb(page)).length).toBe(5);
    const files = await idb(page);
    const photos = files.filter((f) => f.key.startsWith('photo:'));
    expect(photos.length).toBe(1);
    for (const f of files) expect(['image/webp', 'image/jpeg']).toContain(f.type);
    for (const f of files.filter((f) => !f.key.startsWith('photo:'))) expect(f.size).toBeLessThan(60 * 1024);
    expect(photos[0].size).toBeLessThan(600 * 1024);
    console.log('media sizes', files.map((f) => `${f.key.split(':')[0]} ${Math.round(f.size / 1024)} KB`).join(', '));
    // Journal shows the crops, offline after a reload too.
    await page.goto('/#/journal');
    await expect(page.getByTestId('journal-card')).toHaveCount(2);
    await expect(page.locator('.thumb img')).toHaveCount(2);
    await shot(page, 'journal');
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.locator('.thumb img')).toHaveCount(2);
    await page.context().setOffline(false);
    expect(await page.getByRole('button', { name: /Warm|Cool/ }).count()).toBe(0);
  });

  test('a 12 MP phone photo is stored at 2048 px long side, about 300 to 600 KB', async ({ page }) => {
    await page.goto('/#/');
    // A busy yarn-like texture at phone camera size (4032 x 3024), made in the page as a JPEG.
    const b64 = await page.evaluate(async () => {
      const c = new OffscreenCanvas(4032, 3024);
      const g = c.getContext('2d');
      const d = g.createImageData(4032, 3024);
      let seed = 7;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let y = 0; y < 3024; y++)
        for (let x = 0; x < 4032; x++) {
          const i = (y * 4032 + x) * 4;
          const strand = Math.sin(x / 9 + Math.sin(y / 40) * 3) * 40 + Math.sin((x + y) / 23) * 20;
          const n = (rnd() - 0.5) * 18;
          d.data[i] = 200 + strand * 0.6 + n;
          d.data[i + 1] = 110 + strand + n;
          d.data[i + 2] = 90 + strand * 0.4 + n;
          d.data[i + 3] = 255;
        }
      g.putImageData(d, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      const u8 = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return btoa(s);
    });
    await page.getByTestId('file').setInputFiles({ name: 'yarn.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 1000, 750, 2048, 1536);
    await page.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
    await expect(page.getByTestId('ref-card')).toBeVisible();
    await expect.poll(async () => (await idb(page)).length).toBe(2);
    const files = await idb(page);
    const ph = files.find((f) => f.key.startsWith('photo:'));
    const th = files.find((f) => f.key.startsWith('thumb:'));
    console.log(`12 MP photo stored: ${Math.round(ph.size / 1024)} KB ${ph.type}; thumb ${Math.round(th.size / 1024)} KB`);
    expect(ph.size).toBeLessThanOrEqual(600 * 1024);
    expect(ph.size).toBeGreaterThan(100 * 1024);
    expect(th.size).toBeLessThan(60 * 1024);
    const [w, h] = await page.evaluate(async () => {
      const d = await new Promise((r) => (indexedDB.open('yd-media', 1).onsuccess = (e) => r(e.target.result)));
      const keys = await new Promise((r) => (d.transaction('files').objectStore('files').getAllKeys().onsuccess = (e) => r(e.target.result)));
      const k = keys.find((x) => x.startsWith('photo:'));
      const rec = await new Promise((r) => (d.transaction('files').objectStore('files').get(k).onsuccess = (e) => r(e.target.result)));
      const bmp = await createImageBitmap(rec.blob);
      return [bmp.width, bmp.height];
    });
    expect([w, h]).toEqual([2048, 1536]);
  });

  test('full photo viewer: markers, pinch zoom and double-tap', async ({ page }) => {
    await saveFromPhoto(page);
    await page.getByRole('button', { name: /see full photo/ }).click();
    const stage = page.getByTestId('viewer-stage');
    await expect(page.locator('.viewer-img img')).toBeVisible();
    await expect(page.getByTestId('marker-tap')).toHaveCount(1);
    await expect(page.getByTestId('marker-card')).toHaveCount(1);
    // The tap marker sits where the user tapped (470/640 across, half way down).
    const img = await page.locator('.viewer-img').boundingBox();
    const m = await page.getByTestId('marker-tap').boundingBox();
    expect(Math.abs((m.x + m.width / 2 - img.x) / img.width - 470 / 640)).toBeLessThan(0.02);
    expect(Math.abs((m.y + m.height / 2 - img.y) / img.height - 0.5)).toBeLessThan(0.02);
    await shot(page, 'viewer');
    // Pinch with two pointers.
    const b = await stage.boundingBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    await page.evaluate(
      ({ cx, cy }) => {
        const el = document.querySelector('.viewer-stage');
        const ev = (type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
        el.setPointerCapture = () => {};
        ev('pointerdown', 1, cx - 20, cy);
        ev('pointerdown', 2, cx + 20, cy);
        for (let i = 1; i <= 5; i++) {
          ev('pointermove', 1, cx - 20 - i * 12, cy);
          ev('pointermove', 2, cx + 20 + i * 12, cy);
        }
        ev('pointerup', 1, cx - 80, cy);
        ev('pointerup', 2, cx + 80, cy);
      },
      { cx, cy },
    );
    const z = Number(await page.locator('.viewer-img').getAttribute('data-zoom'));
    expect(z).toBeGreaterThan(2);
    await page.locator('.viewer-x').click();
    await expect(page.locator('.viewer')).toHaveCount(0);
  });

  test('bins: make, nest, rename, move a color, move a bin, unpack with undo', async ({ page }) => {
    await saveFromPhoto(page);
    await page.goto('/#/journal');
    await page.getByRole('button', { name: 'new bin', exact: true }).click();
    await page.fill('#bin-name', 'Winter socks');
    await page.getByRole('button', { name: 'Make bin' }).click();
    await expect(page.getByTestId('bin-card')).toHaveCount(1);
    await page.getByTestId('bin-card').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Winter socks' })).toBeVisible();
    await page.getByRole('button', { name: 'new bin', exact: true }).click();
    await page.fill('#bin-name', 'Blues');
    await page.getByRole('button', { name: 'Make bin' }).click();
    await expect(page.getByTestId('bin-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'bin options' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.fill('#bin-name', 'Cozy socks');
    await page.getByRole('button', { name: 'Rename' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cozy socks' })).toBeVisible();
    // Move the color into Blues (nested).
    await page.goto('/#/journal');
    await page.getByTestId('journal-card').click();
    await page.getByRole('button', { name: /move to bin/ }).click();
    await page.getByRole('button', { name: 'Blues' }).click();
    await expect(page.getByRole('button', { name: /move to bin · Blues/ })).toBeVisible();
    await page.goto('/#/journal');
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
    await expect(page.getByTestId('bin-card')).toContainText('1 color');
    await shot(page, 'bins');
    await page.getByTestId('bin-card').click();
    await page.getByTestId('bin-card').click();
    await expect(page.getByTestId('journal-card')).toHaveCount(1);
    await expect(page.locator('.crumbs')).toContainText('Cozy socks');
    await shot(page, 'bin-inside');
    // Move Blues to the top.
    await page.getByRole('button', { name: 'bin options' }).click();
    await page.getByRole('button', { name: 'Move to another bin' }).click();
    await page.getByRole('button', { name: /^journal/ }).click();
    await page.goto('/#/journal');
    await expect(page.getByTestId('bin-card')).toHaveCount(2);
    // Unpack Blues: the color comes back to the top, undo puts it back.
    await page.getByTestId('bin-card').filter({ hasText: 'Blues' }).click();
    await page.getByRole('button', { name: 'bin options' }).click();
    await page.getByRole('button', { name: 'Unpack this bin' }).click();
    await expect(page.getByTestId('journal-card')).toHaveCount(1);
    await expect(page.getByTestId('bin-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('bin-card')).toHaveCount(2);
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('bin-card')).toHaveCount(2);
  });

  test('note, share card, export and import round trip', async ({ page }) => {
    // Chromium on a Mac has the system share sheet, and then the app shares the file. Here it must download.
    await page.addInitScript(() => (Navigator.prototype.canShare = undefined));
    await saveFromPhoto(page);
    await page.fill('#entry-note', 'merino base, 2 dips');
    await page.locator('#entry-note').blur();
    await page.reload();
    await expect(page.locator('#entry-note')).toHaveValue('merino base, 2 dips');
    const share = page.waitForEvent('download');
    await page.getByRole('button', { name: 'share card' }).click();
    const card = await share;
    expect(card.suggestedFilename()).toMatch(/\.png$/);
    // Export
    await page.goto('/#/profile');
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export zip' }).click();
    const zip = await dl;
    expect(zip.suggestedFilename()).toMatch(/^yarn-dye-journal-.*\.zip$/);
    const path = test.info().outputPath('export.zip');
    await zip.saveAs(path);
    // Wipe the phone, then import.
    await page.evaluate(async () => {
      localStorage.clear();
      await new Promise((r) => {
        const d = indexedDB.deleteDatabase('yd-media');
        d.onsuccess = d.onerror = d.onblocked = () => r();
      });
    });
    await page.goto('/#/journal');
    await page.reload();
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
    await page.goto('/#/profile');
    await page.getByTestId('import-file').setInputFiles(path);
    await expect(page.locator('.toast')).toContainText('Imported 1 color and 3 images');
    await page.goto('/#/journal');
    await expect(page.locator('.thumb img')).toHaveCount(1);
    await page.getByTestId('journal-card').click();
    await expect(page.locator('#entry-note')).toHaveValue('merino base, 2 dips');
    await expect(page.getByRole('button', { name: /see full photo/ })).toBeVisible();
  });
});

test.describe('profile and avatar', () => {
  test('avatar on every screen, same place and size, 44 px', async ({ page }) => {
    const boxes = [];
    for (const r of ['/#/', '/#/journal', '/#/shelf', '/#/add', '/#/recipe/FF6F61']) {
      await goRoute(page, r);
      const b = await page.getByTestId('me-btn').boundingBox();
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      boxes.push(b);
    }
    const vw = page.viewportSize().width;
    for (const b of boxes) expect(Math.abs(b.x + b.width - vw)).toBeLessThan(24);
    await expect(page.getByTestId('me-btn')).toHaveAttribute('data-state', 'out');
    await expect(page.getByTestId('account-card')).toHaveCount(0);
    await page.goto('/#/shelf');
    await expect(page.getByTestId('account-card')).toHaveCount(0);
  });

  test('profile: name, color, recipe defaults feed the recipe, signed out makes no api call', async ({ page }) => {
    const api = [];
    page.on('request', (r) => r.url().includes('/api/') && api.push(r.url()));
    await page.goto('/#/');
    await page.getByTestId('me-btn').click();
    await expect(page.getByRole('heading', { name: 'your profile' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
    await shot(page, 'profile-out');
    await page.fill('#p-name', 'Ana');
    await page.locator('#p-name').blur();
    await expect(page.locator('.me-name')).toHaveText('hi, Ana');
    await page.getByTestId('color-row').click();
    await page.locator('#yp-hex').fill('#7BC47F');
    await page.locator('#yp-hex').press('Enter');
    // A pick folds the picker away; the color row shows the new color.
    await expect(page.getByTestId('yarn-picker')).toBeHidden();
    await expect(page.getByTestId('color-row')).toContainText('#7BC47F');
    await page.fill('#d-yarn', '250');
    await page.getByRole('button', { name: 'precise', exact: true }).click();
    await page.reload();
    await expect(page.locator('#p-name')).toHaveValue('Ana');
    await expect(page.locator('#d-yarn')).toHaveValue('250');
    await page.goto('/#/recipe/FF6F61');
    await expect(page.locator('#yarn')).toHaveValue('250');
    await unfold(page, /recipe settings/);
    await expect(page.getByRole('button', { name: 'precise', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // A change on the recipe card is for that card only.
    await page.fill('#yarn', '50');
    await page.goto('/#/profile');
    await expect(page.locator('#d-yarn')).toHaveValue('250');
    await expect(page.getByTestId('storage-used')).toContainText('0 photos');
    expect(api).toEqual([]);
  });
});
