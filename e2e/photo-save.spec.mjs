// A photo that is not stored is not lost. The faults are in e2e/photo-faults.mjs.
// Also on webkit-iphone-15: the photo store of Safari is not the one of Chromium.
import { test, expect } from '@playwright/test';
import { seed, stored, entry } from './fake-server.mjs';
import { tapImage, unfold, keepMoreOpen, savePhoto } from './helpers.mjs';
import { breakPhotos, fault } from './photo-faults.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const SEA = { id: 'k-sea', name: 'Sea Glass', lab: [62.4, -26, -4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const sheet = (page) => page.getByRole('dialog', { name: 'The photo is not saved' });
const toast = (page) => page.locator('.toast:not(.leaving)');
const again = (at) => at.getByRole('button', { name: 'Try again' });
const last = async (page) => ((await stored(page, 'journal')) || [])[0];

async function pick(page, x = 470) {
  // A save leaves them on the recipe card, so the next photo starts at the camera.
  if (!(await page.getByTestId('file').count())) await page.locator('nav.nav a[href="#/"]').click();
  await page.getByTestId('file').setInputFiles(PHOTO);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, x, 240);
}
async function save(page, x) {
  await pick(page, x);
  await savePhoto(page, { back: false });
}
// The crop is a real picture in the img element of this card.
// It loads when it comes into view, and a sheet that closes puts the scroll place back.
const drawn = (img) => expect.poll(() => img.evaluate((i) => (i.scrollIntoView({ block: 'center' }), i.complete && i.naturalWidth))).toBe(256);
const firstCrop = (page) => page.getByTestId('journal-card').first().locator('img');

// Without a service worker: Playwright does not see its requests in WebKit, and the error log goes through it.
test.use({ serviceWorkers: 'block' });

let reports;
test.beforeEach(async ({ page, context }) => {
  reports = [];
  await context.route('**/api/errors', (r) => (reports.push(r.request().postDataJSON()), r.fulfill({ status: 204 })));
  // The same for a beacon. Without one the error log uses fetch.
  await page.addInitScript(() => (navigator.sendBeacon = () => false));
  await breakPhotos(page);
  await page.goto('/#/');
  // The parts that a save needs load after the start.
  await page.waitForLoadState('load');
});

for (const [name, why] of [
  ['closed', 'iOS closed the photo store in the background'],
  ['abort1', 'the browser stopped the write'],
  ['blob', 'the browser does not store a Blob'],
])
  test(`${why}: the photo is stored, and the user sees only "Saved"`, async ({ page }) => {
    await save(page, 200); // the first use opens the store
    await expect(toast(page)).toContainText('Saved');
    await fault(page, name);
    await save(page);
    await expect(toast(page)).toContainText('Saved');
    await expect(toast(page)).not.toContainText('without its photo');
    await expect(sheet(page)).toHaveCount(0);
    expect(await last(page)).toMatchObject({ photoId: expect.any(String), hasThumb: true });
    expect(reports).toEqual([]);
    await page.goto('/#/journal');
    await page.reload();
    await drawn(firstCrop(page));
    await firstCrop(page).click();
    await page.getByRole('button', { name: /see full photo/i }).click();
    await expect.poll(() => page.locator('.viewer img, dialog.viewer img').first().evaluate((i) => i.naturalWidth)).toBe(640);
  });

test('no more room: the sheet says it at once, and "Try again" stores the photo when there is room', async ({ page }) => {
  await fault(page, 'full');
  await save(page);
  await expect(sheet(page)).toContainText('is saved, but its photo is not. This phone has no more room for it.');
  await expect(sheet(page)).toContainText('The photo is still here until you close the app.');
  await expect(page.locator('.toast')).toHaveCount(0); // not a message behind the sheet
  const e = await last(page);
  expect(e.photoId).toBeNull();
  expect([e.hasThumb, e.hasCard]).toEqual([false, false]);
  await again(sheet(page)).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('There is still no room for it. Save the photo to your phone, so you do not lose it.');
  await page.screenshot({ path: test.info().outputPath('sheet.png') });
  await page.waitForTimeout(600); // a double tap is one tap
  await fault(page, null);
  await again(sheet(page)).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toHaveText(new RegExp(`^The photo of ${e.name} is saved$`));
  expect(await last(page)).toMatchObject({ id: e.id, photoId: expect.any(String), hasThumb: true });
  await page.goto('/#/journal');
  await page.reload();
  await drawn(firstCrop(page));
  // The cause is in the error log, with no name of a color and no address.
  expect(reports.length).toBeGreaterThan(0);
  expect(reports[0]).toMatchObject({ kind: 'save', route: 'recipe', stack: '' }); // The card saves
  expect(reports[0].message).toMatch(/^save failed: photo \(QuotaExceededError: The quota has been exceeded\.; try 1; free (\d+ MB|space not known)\)$/);
});

test('the user closes the sheet: then the message, and the card of the color keeps the two buttons', async ({ page }) => {
  await fault(page, 'full');
  await save(page);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  // The message of a card that saved itself has Undo, not Open.
  await expect(toast(page)).toContainText('Saved, without its photo');
  await page.locator('nav.nav a[href="#/journal"]').click();
  await page.getByTestId('journal-card').first().getByRole('link').or(page.getByTestId('journal-card').first()).first().click();
  const card = page.getByTestId('ref-card');
  await page.waitForTimeout(500); // the screen change is over, for the picture
  await expect(card.getByTestId('photo-again')).toContainText('This photo is not saved yet. It goes away when you close the app.');
  await expect(card).not.toContainText('typed or linked');
  await page.screenshot({ path: test.info().outputPath('card.png'), fullPage: true });
  await fault(page, null);
  await again(card).click();
  await expect(card.getByTestId('photo-again')).toHaveCount(0);
  await drawn(card.getByRole('img', { name: 'The spot you tapped' }));
});

test('the user closes the app: the card says that the photo was not saved', async ({ page }) => {
  await fault(page, 'full');
  await save(page);
  await expect(sheet(page)).toBeVisible();
  const { id, hex } = await last(page);
  await page.goto(`/#/recipe/${hex.slice(1)}?j=${id}`);
  await page.reload();
  await expect(page.getByTestId('ref-card')).toContainText('The photo of this color was not saved.');
  await expect(page.getByTestId('photo-again')).toHaveCount(0);
});

test('save the photo to the phone: the share sheet gets the picture, and without one it downloads', async ({ page }) => {
  await page.evaluate(() => {
    navigator.canShare = (d) => d.files.length === 1;
    navigator.share = async (d) => void (window.shared = { name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, keys: Object.keys(d).filter((k) => d[k] !== undefined) });
  });
  await fault(page, 'full');
  await save(page);
  await sheet(page).getByRole('button', { name: 'Save the photo to my phone' }).click();
  const { name } = await last(page);
  await expect.poll(() => page.evaluate(() => window.shared)).toEqual({ name: expect.stringMatching(new RegExp(`^${name.toLowerCase().replace(/[^a-z]+/g, '-')}-photo\\.(jpg|webp)$`)), type: expect.stringMatching(/^image\/(jpeg|webp)$/), size: expect.any(Number), keys: ['files'] });
  expect(await page.evaluate(() => window.shared.size)).toBeGreaterThan(1000);
  await expect(sheet(page)).toBeVisible(); // the user can still try again
  await page.evaluate(() => (navigator.canShare = () => false));
  await page.waitForTimeout(600);
  await again(sheet(page)).click(); // draws the buttons again
  await expect(sheet(page).getByRole('alert')).toBeVisible();
  const file = page.waitForEvent('download');
  await sheet(page).getByRole('button', { name: 'Download the photo' }).click();
  expect((await file).suggestedFilename()).toMatch(/-photo\.(jpg|webp)$/);
});

for (const name of ['denied', 'hang'])
  test(`the photo store ${name === 'denied' ? 'cannot be opened' : 'gives no answer'}: the color is saved, and the sheet opens`, async ({ page }) => {
    await fault(page, name);
    await save(page);
    await expect(sheet(page)).toBeVisible({ timeout: 12000 });
    await expect(sheet(page)).not.toContainText('no more room');
    expect((await stored(page, 'journal')).length).toBe(1);
    await expect.poll(() => reports.map((r) => r.message).join()).toContain(name === 'denied' ? 'SecurityError' : 'TimeoutError');
    await fault(page, null);
    await again(sheet(page)).click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await last(page)).photoId).toBeTruthy();
  });

test('make a colorway: the sheet opens on the new bin, and the message after it has Undo', async ({ page }) => {
  await fault(page, 'full');
  await pick(page);
  await page.getByRole('link', { name: /Get the recipe/ }).or(page.getByRole('button', { name: /Get the recipe/ })).first().click();
  // The card saves itself. After their Undo it is a fresh sample again.
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Make a colorway' }).click();
  await page.locator('dialog[open] input').fill('Dusk');
  await page.locator('dialog[open] button[type=submit]').click();
  await expect(page).toHaveURL(/#\/journal\?f=/);
  await expect(sheet(page)).toBeVisible();
  await fault(page, null);
  await again(sheet(page)).click();
  await expect(sheet(page)).toHaveCount(0);
  await drawn(firstCrop(page));
});

test('a batch: the sheet names the lot, and the row of the lot keeps the buttons', async ({ page, context }) => {
  await seed(context, { 'yd.v1.colors': [SEA] });
  await page.goto('/#/?batch=k-sea&y=white-wool');
  await page.reload();
  await fault(page, 'full');
  await pick(page);
  await page.getByRole('button', { name: 'Save this batch' }).click();
  await expect(page).toHaveURL(/#\/color\/k-sea/);
  await expect(sheet(page)).toContainText(/Lot \S+ of Sea Glass is saved, but its photo is not\./);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  const row = page.getByTestId('batch-row');
  await expect(row.getByTestId('photo-again')).toBeVisible();
  await fault(page, null);
  await again(row).click();
  await expect(row.getByTestId('photo-again')).toHaveCount(0);
  await drawn(row.locator('img'));
});

test('a yarn: it is on the shelf without a photo, and "Try again" adds it', async ({ page }) => {
  await page.goto('/#/yarn/new');
  await page.fill('#yname', 'Merino Sock');
  await fault(page, 'full');
  await unfold(page, /more about this yarn/);
  await page.setInputFiles('[data-testid=yarn-file]', PHOTO);
  await expect(page.locator('.yf-img')).toBeVisible();
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page.getByTestId('yarn-row')).toContainText('Merino Sock');
  await expect(sheet(page)).toContainText('Merino Sock is saved, but its photo is not.');
  expect((await stored(page, 'yarn'))[0].photo).toBe(false);
  await fault(page, null);
  await again(sheet(page)).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('.yarn-row img.yarn-thumb')).toBeVisible();
  expect((await stored(page, 'yarn'))[0].photo).toBe(true);
});

// The user taps the button before the phone has opened the photo.
test.describe('a yarn photo that takes time to open', () => {
  const BAD = { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a photo') };
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      const { createImageBitmap: make } = window;
      window.slow = 4000; // a click waits up to 1.5 s for the end of the fold
      window.createImageBitmap = (...a) => new Promise((r) => setTimeout(r, window.slow)).then(() => make(...a));
    }),
  );
  const add = (page) => page.getByRole('button', { name: 'Add to yarn shelf' });
  const photos = async (page) => (await stored(page, 'yarn')).map((y) => y.photo);
  const form = async (page, file) => {
    await page.goto('/#/yarn/new');
    await page.fill('#yname', 'Rios');
    await unfold(page, /more about this yarn/);
    await page.getByTestId('yarn-file').setInputFiles(file);
  };
  test('the user saves the yarn before that: the yarn has its photo', async ({ page }) => {
    await form(page, PHOTO);
    await add(page).click();
    await expect(add(page)).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByTestId('yarn-row').locator('img')).toBeVisible();
    expect(await photos(page)).toEqual([true]);
  });
  for (const file of [PHOTO, null])
    test(`two fast taps make one yarn, ${file ? 'with' : 'without'} a photo`, async ({ page }) => {
      await form(page, file || []);
      await add(page).dblclick();
      await expect(page.getByTestId('yarn-row')).toHaveCount(1);
      await page.waitForTimeout(1000);
      expect(await photos(page)).toEqual([!!file]);
    });
  test('the user chooses another photo before the first one is open: the yarn has the second one', async ({ page }) => {
    await form(page, PHOTO);
    const small = await page.evaluate(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 60, height: 90 });
      c.getContext('2d').fillRect(0, 0, 60, 90);
      window.slow = 0;
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.getByTestId('yarn-file').setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: Buffer.from(small, 'base64') });
    await expect(page.locator('.yf-img')).toBeVisible();
    await page.waitForTimeout(4200);
    expect(await page.locator('.yf-img').evaluate((i) => [i.naturalWidth, i.naturalHeight])).toEqual([60, 90]);
    await add(page).click();
    await expect(page.getByTestId('yarn-row').locator('img')).toBeVisible();
  });
  test('the file is not a photo: the form stays and says it, and the next save goes', async ({ page }) => {
    await form(page, BAD);
    await add(page).click();
    await expect(page.getByRole('alert')).toHaveText('That file could not be opened as a photo.');
    await expect(page.locator('#yname')).toHaveValue('Rios');
    expect(await page.evaluate(() => localStorage.getItem('yd.v1.yarn'))).toBeNull();
    await add(page).click();
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
  });
  test('a photo after a file that is not one: the message goes away', async ({ page }) => {
    await page.evaluate(() => (window.slow = 0));
    await form(page, BAD);
    await expect(page.getByRole('alert')).toHaveText('That file could not be opened as a photo.');
    await page.getByTestId('yarn-file').setInputFiles(PHOTO);
    await expect(page.locator('.yf-img')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
  test('the phone never opens the photo: the wait ends, and their yarn is saved with the next tap', async ({ page }) => {
    await page.evaluate(() => (window.slow = 1e9));
    await form(page, PHOTO);
    await add(page).click();
    await expect(page.getByRole('alert')).toHaveText('That file could not be opened as a photo.', { timeout: 12000 });
    await add(page).click();
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    expect(await photos(page)).toEqual([false]);
  });
});

test('the export has their lists also when the photo store does not open', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')] });
  await page.reload();
  await page.goto('/#/profile');
  await fault(page, 'denied');
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: /export/i }).first().click();
  expect((await file).suggestedFilename()).toMatch(/\.zip$/);
  await expect(toast(page)).toHaveText(/^Exported 1 colors\. The photos are not in this file/);
});
