// The user keeps their place, sees that a control waits, can read a message, and the focus stays with them.
import { test, expect } from '@playwright/test';
import { fakeAccount, SIGNED_IN, seed, entry, stored } from './fake-server.mjs';
import { tapImage, openHexField, keepMoreOpen, savePhoto } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const hexOf = (i) => '#' + ((i * 7919 + 0x336699) % 0xffffff).toString(16).padStart(6, '0').toUpperCase();
const MANY = { 'yd.v1.journal': Array.from({ length: 300 }, (_, i) => entry('c-' + i, hexOf(i), { name: 'Color ' + i })) };
const COLORS = {
  'yd.v1.colors': Array.from({ length: 14 }, (_, i) => ({ id: 'k-' + i, name: i % 5 ? 'Named ' + i : 'Barn ' + i, lab: [30 + i * 4, 20 - i * 3, i * 3], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T10:00:00.000Z' })),
};
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY));
const back = (page) => page.locator('[data-testid="screen-header"] .hdr-lead a');
const focusIs = (page) => page.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.id || a.getAttribute('href') || a.textContent.trim(); });
const near = async (page, y) => expect.poll(async () => Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(2);
const slowCamera = (page) =>
  page.addInitScript(() => {
    window.cam = { asks: 0 };
    const getUserMedia = () => new Promise((ok, no) => Object.assign(window.cam, { asks: window.cam.asks + 1, no: () => no(new DOMException('no', 'NotAllowedError')) }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  });

// A view transition covers the page: a tap before its end does not get to the page, and Playwright then scrolls the page.
const settled = (page) => page.waitForTimeout(500);

// Scrolls down the long journal as the user does, screen by screen, and gives the scroll place and a card that is in the middle of the screen.
async function deep(page) {
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card').first()).toBeVisible();
  await page.locator('h1').first().click(); // their first touch
  for (let y = 500; y <= 4000; y += 500) {
    await expect.poll(() => page.evaluate((to) => (window.scrollTo(0, to), Math.round(window.scrollY)), y)).toBe(y);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  await settled(page);
  const id = await page.evaluate(() => {
    const mid = innerHeight / 2;
    const c = [...document.querySelectorAll('[data-testid=journal-card]')].find((e) => e.getBoundingClientRect().bottom > mid);
    return c.getAttribute('href');
  });
  const card = page.locator(`a[href="${id}"]`);
  return { y: await scrollY(page), id, card, top: (await card.boundingBox()).y };
}

test.describe('back keeps their place', () => {
  test.beforeEach(({ context }) => seed(context, { ...MANY, ...COLORS }));

  test('the back link and the back gesture show the same cards at the same place', async ({ page }) => {
    const { y, card, top } = await deep(page);
    for (const way of [() => back(page).click(), () => page.goBack()]) {
      await card.click();
      await expect(page).toHaveURL(/#\/recipe\//);
      await expect.poll(() => scrollY(page)).toBe(0);
      await way();
      await expect(page).toHaveURL(/#\/journal$/);
      await near(page, y);
      expect(Math.abs((await card.boundingBox()).y - top)).toBeLessThanOrEqual(2);
      await settled(page);
      expect(Math.abs((await card.boundingBox()).y - top)).toBeLessThanOrEqual(2);
      expect(await focusIs(page)).not.toBe('my dye journal'); // the title is out of view: VoiceOver would scroll to it
    }
  });

  test('a tab starts at the top', async ({ page }) => {
    await deep(page);
    const tab = (name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
    await tab('Shelf').click();
    await expect(page).toHaveURL(/#\/shelf$/);
    await tab('Journal').click();
    await expect(page).toHaveURL(/#\/journal$/);
    await expect(page.getByTestId('journal-card').first()).toBeInViewport();
    expect(await scrollY(page)).toBe(0);
    await expect(page.getByTestId('journal-card')).toHaveCount(40);
  });

  test('the search text comes back, and a new visit has none', async ({ page }) => {
    await page.goto('/#/journal/colors');
    const q = page.getByRole('searchbox', { name: 'Find a color' });
    await q.fill('barn');
    await expect(page.getByTestId('color-card')).toHaveCount(3);
    await page.getByTestId('color-card').nth(1).click();
    await expect(page.getByTestId('color-name')).toBeVisible();
    await back(page).click();
    await expect(q).toHaveValue('barn');
    await expect(page.getByTestId('color-card')).toHaveCount(3);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Journal', exact: true }).click();
    await expect(page).toHaveURL(/#\/journal$/);
    await page.getByRole('link', { name: /my colors/i }).click();
    await expect(q).toHaveValue('');
  });

  test('with a keyboard, the focus goes back to the card', async ({ page }) => {
    const { y, id, card } = await deep(page);
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/recipe\//);
    await back(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/journal$/);
    await expect.poll(() => focusIs(page)).toBe(id);
    await near(page, y);
  });

  test('with a keyboard, the title of the new screen has the focus', async ({ page }) => {
    await page.goto('/#/journal');
    await page.getByTestId('journal-card').first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/recipe\//);
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('H1');
  });

  test('a fling after the return scrolls on, with no jump back', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'the fling comes from the Chromium protocol');
    const { y, card } = await deep(page);
    const cdp = await page.context().newCDPSession(page);
    for (const speed of [3000, 6000]) {
      await card.click();
      await expect(page).toHaveURL(/#\/recipe\//);
      await page.evaluate(() => {
        window.ys = [];
        addEventListener('hashchange', () => { const f = () => (window.ys.push(scrollY), window.ys.length < 600 && requestAnimationFrame(f)); f(); }, { once: true });
      });
      await page.goBack();
      await near(page, y);
      await settled(page);
      const n = await page.evaluate(() => window.ys.length);
      // One swipe of 500 px at this speed, and the finger goes up while it moves.
      const pt = (dy) => [{ x: 195, y: 560 - dy }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
      for (let i = 1; i <= 10; i++) {
        await page.waitForTimeout(Math.round(50000 / speed));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(i * 50) });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(1200);
      const ys = (await page.evaluate(() => window.ys)).slice(n);
      expect(ys.at(-1)).toBeGreaterThan(y + 400);
      expect(ys.filter((v, i) => i && v < ys[i - 1] - 1)).toEqual([]);
      // The fling is at rest before the next try.
      await expect.poll(async () => { const a = await scrollY(page); await page.waitForTimeout(100); return (await scrollY(page)) - a; }).toBe(0);
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await near(page, y);
    }
  });
});

test.describe('a control shows that it waits', () => {
  test('Open camera is busy until the camera answers, and a second tap asks no second time', async ({ page }) => {
    await slowCamera(page);
    await page.goto('/#/');
    const open = page.getByRole('button', { name: 'Open camera' });
    const shutter = page.locator('.nav a.shoot');
    await expect(open).not.toHaveAttribute('aria-busy', 'true');
    await open.click();
    await expect(open).toHaveAttribute('aria-busy', 'true');
    await expect(shutter).toHaveAttribute('aria-busy', 'true');
    await open.click();
    await shutter.click();
    expect(await page.evaluate(() => window.cam.asks)).toBe(1);
    await page.evaluate(() => window.cam.no());
    await expect(page.getByText('Camera access was blocked.')).toBeVisible();
    await expect(open).not.toHaveAttribute('aria-busy', 'true');
    await expect(shutter).not.toHaveAttribute('aria-busy', 'true');
  });

  test('Retake is busy too, and a photo that the user picks ends it', async ({ page }) => {
    await slowCamera(page);
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    const again = page.locator('.finder .tool').filter({ hasText: 'Retake' });
    await again.click();
    await expect(again).toHaveAttribute('aria-busy', 'true');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(again).not.toHaveAttribute('aria-busy', 'true');
  });

  test('two taps on Export zip give one file', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')] });
    await page.goto('/#/profile');
    let files = 0;
    page.on('download', () => files++);
    const b = btn(page, 'Export zip');
    // The file is ready before the second tap.
    await b.evaluate((e) => (e.click(), setTimeout(() => e.click(), 200)));
    await expect.poll(() => files).toBe(1);
    await expect(b).not.toHaveAttribute('aria-busy', 'true');
    await page.waitForTimeout(600);
    expect(files).toBe(1);
    await b.click(); // later: a new export
    await expect.poll(() => files).toBe(2);
  });

  test('Sign out is busy until the server answers', async ({ page, context }) => {
    await fakeAccount(context);
    await seed(context, SIGNED_IN);
    let answer;
    const wait = new Promise((r) => (answer = r));
    let asks = 0;
    await context.route('**/api/auth/sign-out', async (r) => (asks++, await wait, r.fulfill({ json: { success: true } })));
    await page.goto('/#/profile');
    const out = btn(page, 'Sign out');
    await out.click();
    await expect(out).toHaveAttribute('aria-busy', 'true');
    await out.click();
    answer();
    await expect(page.getByText('Sign in with Google')).toBeVisible();
    expect(asks).toBe(1);
  });
});

test.describe('the user can read a message', () => {
  const toast = (page) => page.locator('.toast:not(.leaving)');
  test('a failure shows for 7 seconds', async ({ page }) => {
    await page.clock.install();
    await page.goto('/?autherror=1#/profile');
    await expect(toast(page)).toBeVisible();
    await page.clock.runFor(5500);
    await expect(toast(page)).toBeVisible();
    await page.clock.runFor(1600);
    await expect(toast(page)).toHaveCount(0);
  });

  test('a message under the mouse stays, and its time starts again after that', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')] });
    await page.clock.install();
    await page.goto('/#/recipe/FF6F61?j=c-1');
    await btn(page, 'Remove from journal').click();
    await expect(toast(page)).toBeVisible();
    await settled(page);
    const at = await toast(page).boundingBox();
    await page.mouse.move(at.x + 20, at.y + at.height / 2);
    await page.clock.runFor(9000);
    await expect(toast(page)).toBeVisible();
    await page.mouse.move(5, 5);
    await page.clock.runFor(4500);
    await expect(toast(page)).toBeVisible();
    await page.clock.runFor(1600);
    await expect(toast(page)).toHaveCount(0);
  });

  test('a message with the focus stays', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')] });
    await page.clock.install();
    await page.goto('/#/recipe/FF6F61?j=c-1');
    await btn(page, 'Remove from journal').click();
    await settled(page);
    await toast(page).getByRole('button', { name: 'Undo' }).focus();
    await page.clock.runFor(9000);
    await toast(page).getByRole('button', { name: 'Undo' }).press('Enter');
    await expect.poll(async () => (await stored(page, 'journal')).length).toBe(1);
  });
});

test.describe('the photo backup stops at each time', () => {
  // The photo of one color goes up slowly: each file waits for `answer`.
  async function backing(page, context) {
    await fakeAccount(context);
    const srv = { files: new Set(), wipes: 0, puts: 0, down: false };
    const wait = new Promise((r) => (srv.answer = r));
    await context.route('**/api/backup', async (r) => {
      if (r.request().method() !== 'DELETE') return r.fulfill({ json: { keys: [...srv.files], bytes: 0, limit: 4e8 } });
      srv.wipes++;
      if (srv.down) return r.fulfill({ status: 500, body: 'no' });
      srv.files.clear();
      return r.fulfill({ json: { ok: true } });
    });
    await context.route('**/api/backup/**', async (r) => {
      srv.puts++;
      await wait;
      srv.files.add(decodeURIComponent(r.request().url().split('/').pop()));
      return r.fulfill({ status: 201, json: {} });
    });
    await seed(context, { ...SIGNED_IN, 'yd.v1.profile': { name: 'Ana', backupOff: true } });
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    await savePhoto(page, { back: false });
    await expect.poll(async () => (await stored(page, 'journal'))?.[0]?.hasThumb).toBe(true);
    await page.goto('/#/profile');
    const sw = page.getByRole('switch', { name: 'Back up photos' });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.click();
    await expect.poll(() => srv.puts).toBeGreaterThan(0);
    return { srv, sw };
  }

  // The server has two photos that no color of this phone uses, so a run with backup on removes them.
  test('off during a run: no later file goes away from the backup', async ({ page, context }) => {
    await fakeAccount(context);
    const files = new Set(['photo:x', 'photo:y']);
    const asked = [];
    let answer;
    const wait = new Promise((r) => (answer = r));
    await context.route('**/api/backup', (r) => r.fulfill({ json: { keys: [...files], bytes: 0, limit: 4e8 } }));
    await context.route('**/api/backup/**', async (r) => {
      const key = decodeURIComponent(r.request().url().split('/').pop());
      if (r.request().method() === 'DELETE') {
        asked.push(key);
        await wait;
        files.delete(key);
      }
      return r.fulfill({ json: { ok: true } });
    });
    await seed(context, { ...SIGNED_IN, 'yd.v1.profile': { name: 'Ana', backupOff: true } });
    const synced = page.waitForResponse('**/api/sync**');
    await page.goto('/#/profile');
    await synced;
    const sw = page.getByRole('switch', { name: 'Back up photos' });
    await sw.click();
    await expect.poll(() => asked.length).toBe(1);
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    answer();
    await page.waitForTimeout(500);
    expect([asked, [...files]]).toEqual([['photo:x'], ['photo:y']]);
  });

  test('off during a run: no later file goes up, and the server keeps what it has', async ({ page, context }) => {
    const { srv, sw } = await backing(page, context);
    await expect(sw).toBeEnabled();
    const puts = srv.puts;
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.toast')).toContainText('Photo backup is off. The photos that are in it stay there.');
    srv.answer();
    await expect.poll(() => srv.files.size).toBe(puts);
    await page.waitForTimeout(300);
    expect([srv.wipes, srv.puts, srv.files.size]).toEqual([0, puts, puts]);
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(sw).toBeEnabled();
  });

  test('with sync off, the backup waits, and the user can still delete the backed-up photos', async ({ page, context }) => {
    const { srv, sw } = await backing(page, context);
    srv.answer();
    await expect.poll(() => srv.files.size).toBeGreaterThan(0);
    await page.getByRole('switch', { name: 'Sync with my account' }).click();
    await expect(page.getByText('waits until sync is on')).toBeVisible();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await btn(page, 'Delete the backed-up photos').click();
    await expect(btn(page, 'Yes, delete them')).toBeVisible();
    await page.waitForTimeout(600); // src/ui/use-busy.js: a second tap in this time is a double tap
    await btn(page, 'Yes, delete them').click();
    await expect.poll(() => srv.files.size).toBe(0);
    await expect(sw).toHaveAttribute('aria-checked', 'false');
  });

  test('the backed-up photos go away only after the question, which names what this phone does not have', async ({ page, context }) => {
    const { srv, sw } = await backing(page, context);
    const del = btn(page, 'Delete the backed-up photos');
    await expect(del).toHaveCount(0); // with the backup on, the next run sends them again
    await sw.click();
    srv.answer();
    await expect.poll(() => srv.files.size).toBeGreaterThan(0);
    srv.files.add('photo:other');
    await del.click();
    await expect.poll(() => focusIs(page)).toMatch(/^This deletes every photo in your private backup\. 1 picture in it is not on this phone/);
    await btn(page, 'Keep them').click();
    await expect.poll(() => focusIs(page)).toBe('Delete the backed-up photos');
    expect(srv.wipes).toBe(0);
    await page.waitForTimeout(600); // src/ui/use-busy.js: a second tap in this time is a double tap
    await del.click();
    await expect(btn(page, 'Yes, delete them')).toBeVisible();
    await page.waitForTimeout(600);
    srv.down = true;
    await btn(page, 'Yes, delete them').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not reach the backup.' })).toBeVisible();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(srv.files.size).toBeGreaterThan(1);
    await page.waitForTimeout(600);
    srv.down = false;
    await btn(page, 'Yes, delete them').click();
    await expect(page.locator('.toast')).toContainText('The photos in your private backup are deleted.');
    expect(srv.files.size).toBe(0);
    await expect(del).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal'))[0].hasThumb)).toBe(true);
  });
});

test.describe('the focus stays with them', () => {
  async function saved(page) {
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    await page.getByRole('link', { name: 'Get the recipe' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.toast')).toContainText('Saved');
  }
  // Enter on "Get the recipe" saves; the same pick opened again saves nothing.
  test('Get the recipe works from the keyboard, and a second time saves nothing', async ({ page }) => {
    await saved(page);
    await page.goBack();
    await page.getByRole('link', { name: 'Get the recipe' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    expect(await stored(page, 'journal')).toHaveLength(1);
  });

  test('Delete my data: the focus goes to the question, and back when the user keeps their data', async ({ page, context }) => {
    await fakeAccount(context);
    await seed(context, SIGNED_IN);
    await page.goto('/#/profile');
    await btn(page, 'Delete my data').click();
    await expect.poll(() => focusIs(page)).toMatch(/^This deletes your account/);
    await btn(page, 'Keep it').click();
    await expect.poll(() => focusIs(page)).toBe('Delete my data');
  });

  test('the photo zooms at the finger, and the focus goes back to its button', async ({ page }) => {
    await saved(page);
    await expect.poll(async () => (await stored(page, 'journal'))?.[0]?.hasThumb).toBe(true);
    await page.goto('/#/journal');
    await page.getByTestId('journal-card').first().click();
    const photo = page.getByRole('button', { name: 'See the full photo' });
    await expect(photo).toBeVisible();
    await settled(page);
    await photo.focus();
    await page.keyboard.press('Enter');
    const img = page.locator('.viewer-img');
    await expect(img).toHaveAttribute('data-zoom', '1.00');
    await expect(img).toBeVisible();
    // The full photo is on the screen (in Safari it was 2.4 times as wide as the screen).
    const box = await img.boundingBox();
    const stage = await page.getByTestId('viewer-stage').boundingBox();
    expect(Math.round(box.width / box.height * 100)).toBe(133);
    expect([box.x >= stage.x - 1, box.x + box.width <= stage.x + stage.width + 1, box.y >= stage.y - 1, box.y + box.height <= stage.y + stage.height + 1]).toEqual([true, true, true, true]);
    const p = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.4 };
    const under = async () => { const b = await img.boundingBox(); return [(p.x - b.x) / b.width, (p.y - b.y) / b.height]; };
    await page.mouse.dblclick(p.x, p.y);
    await expect(img).toHaveAttribute('data-zoom', '2.50');
    await expect.poll(async () => Math.abs((await under())[0] - 0.25)).toBeLessThan(0.01);
    const big = await img.boundingBox(); // no empty space above or under the photo that it does not need
    expect(Math.abs(big.y + big.height / 2 - stage.y - stage.height / 2)).toBeLessThanOrEqual(Math.max(0, (big.height - stage.height) / 2) + 1);
    await page.waitForTimeout(350); // the next two taps are a new double tap
    await page.mouse.dblclick(p.x, p.y);
    await expect(img).toHaveAttribute('data-zoom', '1.00');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.viewer')).toHaveCount(0);
    await expect(photo).toBeFocused();
  });
});

test.describe('a form marks the wrong field', () => {
  const invalid = (page) => page.evaluate(() => [...document.querySelectorAll('[aria-invalid=true]')].map((e) => [e.id, !!document.getElementById(e.getAttribute('aria-describedby'))]));
  test('the hex field', async ({ page }) => {
    await page.goto('/#/');
    await openHexField(page);
    await page.fill('#hexin', 'reddish');
    await btn(page, 'Go').click();
    await expect(page.getByRole('alert')).toHaveText('Type a color like #FF6F61.');
    expect(await invalid(page)).toEqual([['hexin', true]]);
    expect(await focusIs(page)).toBe('hexin');
    await openHexField(page);
    await page.fill('#hexin', '#FF6F61');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await invalid(page)).toEqual([]);
    await btn(page, 'Go').click();
    await expect(page.getByTestId('hex')).toHaveText('#FF6F61');
  });

  test('the custom dye', async ({ page }) => {
    await page.goto('/#/add');
    await page.getByRole('button', { name: /add a custom dye/i }).click();
    await expect.poll(() => focusIs(page)).toBe('custom dye');
    await btn(page, 'Save to shelf').click();
    expect(await invalid(page)).toEqual([['cname', true]]);
    expect(await focusIs(page)).toBe('cname');
    await page.fill('#cname', 'Moss');
    expect(await invalid(page)).toEqual([]);
    await expect(page.locator('#custom-msg')).toHaveCount(0);
    await btn(page, 'Save to shelf').click();
    expect(await invalid(page)).toEqual([['chex', true]]);
    await page.fill('#chex', '#3A7D44');
    expect(await invalid(page)).toEqual([]);
    await btn(page, 'Save to shelf').click();
    await expect(page.locator('#custom-msg')).toHaveText('Added to your shelf.');
  });

  test('the yarn form, and each field shows a ring with the focus', async ({ page }) => {
    await page.goto('/#/yarn/new');
    expect(await invalid(page)).toEqual([]);
    await page.fill('#yg', 'abc');
    await btn(page, 'Add to yarn shelf').click();
    expect(await invalid(page)).toEqual([['ybrand', true], ['yname', true], ['yg', true]]);
    await page.fill('#yname', 'Rios');
    await page.fill('#yg', '100');
    expect(await invalid(page)).toEqual([]);
    await page.getByRole('button', { name: 'nylon', exact: true }).click();
    await page.keyboard.press('Tab');
    for (const id of ['ybrand', 'yg', 'pct-nylon', 'yskeins']) {
      await page.locator('#' + id).focus();
      const ring = await page.evaluate(() => {
        for (let e = document.activeElement, n = 0; e && n < 4; e = e.parentElement, n++) {
          const s = getComputedStyle(e);
          if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) return true;
        }
        return false;
      });
      expect([id, ring]).toEqual([id, true]);
    }
  });
});
