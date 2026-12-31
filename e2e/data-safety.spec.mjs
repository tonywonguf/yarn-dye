// What the user made is never lost, and the app never says "saved" when it is not.
import { test, expect } from '@playwright/test';
import { fakeAccount, SIGNED_IN, seed, entry, stored } from './fake-server.mjs';
import { tapImage, keepMoreOpen, savePhoto } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const focus = (page) => page.evaluate(() => dispatchEvent(new Event('focus')));
// Waits for a sync that starts after this call and is complete on the page.
async function pull(page, srv) {
  const n = srv.posts.length;
  await focus(page);
  await expect.poll(() => srv.posts.length).toBeGreaterThan(n);
  await page.waitForTimeout(200);
}
const ids = async (page) => (await stored(page, 'journal')).map((e) => e.id).sort();
const fullStorage = (page, key) =>
  page.evaluate((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (a, b) {
      if (a === k) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, a, b);
    };
  }, key);
async function savePhotoColor(page, x = 470) {
  await page.getByTestId('file').setInputFiles(PHOTO);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, x, 240);
  await savePhoto(page, { back: false });
}

test('a sync does not change a recipe card that is open', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  await seed(context, { ...SIGNED_IN, 'yd.v1.journal': [entry('c-1', '#FF6F61', { settings: { yarnG: 60, dosPct: 2, stockPct: 1, rounding: 'notebook' } })] });
  await page.goto('/#/recipe/FF6F61');
  await expect.poll(() => srv.posts.length).toBeGreaterThan(0);
  await page.fill('#yarn', '50');
  await expect(page.getByTestId('stock-magenta')).toContainText('7.0');
  const grams = await page.getByTestId('stock-magenta').textContent();
  await pull(page, srv);
  await expect(page.locator('#yarn')).toHaveValue('50');
  expect(await page.getByTestId('stock-magenta').textContent()).toBe(grams);
  // also when the defaults of the other phone change in the meantime
  srv.db.pref = [{ id: 'profile', t: Date.now() + 5, data: { id: 'profile', name: 'Ana', color: null, yarnG: 33, dosPct: 1, stockPct: 1, rounding: 'notebook' } }];
  await pull(page, srv);
  expect((await stored(page, 'settings')).yarnG).toBe(33);
  await expect(page.locator('#yarn')).toHaveValue('50');
  // a saved color keeps its own weight and depth
  await page.goto('/#/recipe/FF6F61?j=c-1');
  await expect(page.locator('#yarn')).toHaveValue('60');
  await pull(page, srv);
  await expect(page.locator('#yarn')).toHaveValue('60');
  await expect(page.locator('#dos')).toHaveValue('2');
});

test('Undo puts back only its own change: a color of the other phone stays', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  await seed(context, { ...SIGNED_IN, 'yd.v1.journal': [entry('c-1', '#FF6F61'), entry('c-2', '#367588')] });
  await page.goto('/#/recipe/FF6F61?j=c-1');
  await expect.poll(() => srv.posts.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Remove from journal' }).click();
  srv.db.journal.push({ id: 'c-other', t: Date.now(), data: entry('c-other', '#9FD4C1') });
  await pull(page, srv);
  expect(await ids(page)).toEqual(['c-2', 'c-other']);
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await ids(page)).toEqual(['c-1', 'c-2', 'c-other']);
  await pull(page, srv);
  expect(srv.has('journal', 'c-other')).toBeTruthy();
  await expect.poll(() => !!srv.has('journal', 'c-1')).toBe(true);
});

test('two open tabs keep all data', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-0', '#112233')] });
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
  const two = await context.newPage();
  await two.goto('/#/recipe/FF6F61');
  await two.getByRole('button', { name: 'Save to journal' }).click();
  await expect.poll(async () => (await ids(two)).length).toBe(2);
  await expect(page.getByTestId('journal-card')).toHaveCount(2); // the first tab shows it by itself
  await page.goto('/#/recipe/367588');
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect.poll(async () => (await stored(page, 'journal')).map((e) => e.hex).sort()).toEqual(['#112233', '#367588', '#FF6F61']);
});

test('full storage: the message says that the color is not saved, and offers the export', async ({ page }) => {
  await page.goto('/#/recipe/FF6F61');
  await page.getByRole('button', { name: 'Save to journal' }).waitFor();
  await fullStorage(page, 'yd.v1.journal');
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect(page.locator('.toast')).toContainText('Not saved');
  await expect(page.locator('.toast')).not.toContainText('Saved');
  const file = page.waitForEvent('download');
  await page.locator('.toast').getByRole('button', { name: 'Export' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.zip$/);
  // the color is on the screen until the app closes
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
});

test('no room for the photo: the message says that the color is saved without it', async ({ page }) => {
  await page.goto('/#/');
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await savePhotoColor(page);
  const sheet = page.getByRole('dialog', { name: 'The photo is not saved' });
  await expect(sheet).toContainText('is saved, but its photo is not');
  await expect(sheet.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect((await stored(page, 'journal')).length).toBe(1);
});

// As on a page that stays open while the app updates: the old files are gone from the server, and no cache has them.
test.describe('no service worker', () => {
  test.use({ serviceWorkers: 'block' });
  test('the parts that a save needs load soon after the start, so an update cannot take them away', async ({ page, context }) => {
    await page.goto('/#/');
    await page.waitForLoadState('load');
    await page.waitForTimeout(3500); // the idle load is complete
    await context.route('**/c/**', (r) => r.fulfill({ status: 404 }));
    await savePhotoColor(page);
    await expect(page.locator('.toast')).toContainText('Saved');
    await expect.poll(async () => !!((await stored(page, 'journal')) || [{}])[0].photoId).toBe(true);
  });

  test('a screen that does not load says it and tries again', async ({ page, context }) => {
    let broken = true;
    // Only the file of this screen: some versions of Bun also put a part of the start page in /c/.
    await context.route('**/c/journal-*.js', (r) => (broken ? r.abort() : r.continue()));
    await page.goto('/#/journal');
    await expect(page.getByRole('alert')).toContainText('did not load');
    broken = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'my dye journal' })).toBeVisible();
  });
});

for (const session of [503, 'wifi'])
  test(`a session check that fails (${session}) does not sign them out`, async ({ page, context }) => {
    const srv = await fakeAccount(context);
    srv.session = session;
    await seed(context, SIGNED_IN);
    await page.goto('/#/profile');
    await expect(page.getByTestId('sync-status')).toContainText('synced');
    await expect(page.locator('.me-hero')).toContainText('dyer@example.test');
    expect((await stored(page, 'account')).id).toBe('u1');
  });

test('a session that ended says it and offers the sign-in', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  srv.session = 'none';
  await seed(context, SIGNED_IN);
  await page.goto('/#/journal');
  await expect(page.locator('.toast')).toContainText('signed out');
  await expect(page.locator('.toast').getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(await stored(page, 'account')).toBe(null);
});

test('a busy server is not "offline"', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  srv.sync = 503;
  await seed(context, SIGNED_IN);
  await page.goto('/#/profile');
  await expect(page.getByTestId('sync-status')).toHaveText('not synced yet, tries again soon');
});

test('a phone clock 2 days ahead: the color still goes to the account', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  await context.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now.call(Date) + 2 * 864e5;
  });
  await seed(context, SIGNED_IN);
  await page.goto('/#/recipe/FF6F61');
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect.poll(() => srv.db.journal.filter((x) => !x.deleted).length, { timeout: 10000 }).toBe(1);
  expect(srv.db.journal[0].t).toBeLessThan(Date.now() + 1000);
});

test('2001 colors sync in parts', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  await seed(context, { ...SIGNED_IN, 'yd.v1.journal': Array.from({ length: 2001 }, (_, i) => entry('c' + i, '#FF6F61')) });
  await page.goto('/#/profile');
  await expect.poll(() => srv.db.journal.length, { timeout: 15000 }).toBe(2001);
  await expect(page.getByTestId('sync-status')).toContainText('synced just now');
});

test('closing the page right after a save sends only that color', async ({ page, context }) => {
  const srv = await fakeAccount(context);
  await seed(context, { ...SIGNED_IN, 'yd.v1.journal': Array.from({ length: 200 }, (_, i) => entry('c' + i, '#FF6F61', { note: 'n'.repeat(400) })) });
  await page.goto('/#/recipe/367588');
  await expect.poll(() => srv.posts.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  const n = srv.posts.length;
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect(page.locator('.toast')).toContainText('Saved'); // before the push that comes 1.5 s after a change
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await expect.poll(() => srv.posts.length).toBe(n + 1);
  expect(srv.posts[n].journal.map((x) => x.data.hex)).toEqual(['#367588']);
  expect(srv.posts[n].shelf).toEqual([]);
});

test('the Home Screen tip shows one time', async ({ page, isMobile }) => {
  await page.goto('/#/');
  test.skip(!(await page.evaluate(() => /iPhone/.test(navigator.userAgent))) || !isMobile, 'only on iPhone');
  await savePhotoColor(page);
  // The card saves itself, and the tip waits until its Undo had its time.
  await expect(page.locator('.toast')).toContainText('Add to Home Screen', { timeout: 12000 });
  await page.goto('about:blank');
  await page.goto('/#/');
  await savePhotoColor(page, 480);
  await expect(page.locator('.toast')).toContainText('Saved');
  await page.waitForTimeout(3200);
  await expect(page.locator('.toast', { hasText: 'Home Screen' })).toHaveCount(0);
});
