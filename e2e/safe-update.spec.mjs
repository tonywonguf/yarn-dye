// The app takes a new version when it opens or comes back to the front, and never while something of theirs is only in
// the memory of the page. A test cannot put a page in the background: it sets visibilityState.
import { test, expect } from '@playwright/test';
import { seed, entry } from './fake-server.mjs';
import { tapImage, unfold, openHexField, keepMoreOpen } from './helpers.mjs';
import { breakPhotos, fault } from './photo-faults.mjs';
import { build, serveBuilds, WAITS } from './update-server.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
// The screens where a field always has text: their note, the amounts of a mix, their usual yarn.
const SETTINGS = { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' };
const FILLED = {
  'yd.v1.journal': [entry('e-rust', '#B5532E', { folderId: 'f-sun', settings: SETTINGS }), entry('e-saff', '#E0A030', { folderId: 'f-sun', settings: SETTINGS })],
  'yd.v1.folders': [{ id: 'f-sun', name: 'sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'm1', entryId: 'e-rust', share: 50, hex: '#B5532E' }, { id: 'm2', entryId: 'e-saff', share: 50, hex: '#E0A030' }] } }],
  'yd.v1.colors': [{ id: 'k-sea', name: 'Sea Glass', lab: [80.5, -17.2, 0.4], tol: 3, conf: 'high', note: 'two dips', createdAt: '2026-12-01T00:00:00.000Z' }],
};
const MANY = { 'yd.v1.journal': Array.from({ length: 200 }, (_, i) => entry('c-' + i, '#' + (0x336699 + i * 7919).toString(16).toUpperCase(), { name: 'Color ' + i })) };

let srv;
test.beforeEach(async () => void (srv = await serveBuilds(build('aaa'))));
test.afterEach(() => srv.stop());

const shown = (page) => page.evaluate(() => document.querySelector('meta[name=version], meta[name=mark]')?.content);
// '': Chromium gave no answer, because the next worker takes over at that moment.
const inCache = (page) => page.evaluate(() => fetch('/').then((r) => r.text()).then((t) => t.match(/name="(?:version|mark)" content="(\w+)"/)[1], () => ''));
const set = (page, state) =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, state);
const settled = (page) => page.waitForTimeout(700);

// Opens a screen of version aaa, with its worker. Each document that starts adds one to `loads`.
async function open(page, hash = '#/journal') {
  // The check of the browser itself comes about a second after the last request. A test deploys after it.
  const loads = { n: 0 };
  page.on('domcontentloaded', () => loads.n++);
  await page.goto(srv.url + '/' + hash);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.waitForTimeout(2600);
  expect([await shown(page), loads.n]).toEqual(['aaa', 1]); // the first install does not load the page again
  return loads;
}
// The user leaves, the server gets the build, and the phone has it before the user comes back or finds it then.
async function away(page, next, { fetched = true } = {}) {
  await set(page, 'hidden');
  srv.deploy(next);
  if (fetched) {
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await expect.poll(async () => ['', 'aaa'].includes(await inCache(page))).toBe(false);
    await settled(page);
  }
}
const back = (page) => set(page, 'visible').catch(() => {}); // the page can go away in the middle of the call
async function stays(page, loads, v = 'aaa') {
  await back(page);
  await settled(page);
  await settled(page);
  expect([await shown(page), loads.n]).toEqual([v, 1]);
}

test.describe('the new version shows', () => {
  for (const [what, hash, field] of [['a color with a note', '#/color/k-sea', '#color-note'], ['a bin with a mix', '#/journal?f=f-sun', '.cw-part input'], ['their profile', '#/profile', '#d-yarn']]) {
    test(`back to ${what}: text that is saved already does not stop it`, async ({ page, context }) => {
      await seed(context, FILLED);
      const loads = await open(page, hash);
      await expect(page.locator(field).first()).not.toHaveValue('');
      await away(page, build('bbb'));
      await back(page);
      await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
      await settled(page);
      expect(loads.n).toBe(2);
      await expect(page).toHaveURL(srv.url + '/' + hash);
    });
  }
  for (const fetched of [true, false]) {
    test(`back to the front, ${fetched ? 'the phone has it' : 'the phone finds it then'}: the same screen at the same place`, async ({ page, context }) => {
      await seed(context, MANY);
      const loads = await open(page);
      await page.locator('h1').first().click();
      for (let y = 500; y <= 3000; y += 500) {
        await expect.poll(() => page.evaluate((to) => (window.scrollTo(0, to), Math.round(window.scrollY)), y)).toBe(y);
        await page.waitForTimeout(40);
      }
      const card = page.locator('a[href*="c-"]').filter({ visible: true });
      const place = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=journal-card]')].map((c) => [c.getAttribute('href'), Math.round(c.getBoundingClientRect().top)]).find(([, t]) => t > 200));
      await expect(card.first()).toBeAttached();
      const before = await place();
      await away(page, build('bbb'), { fetched });
      expect([await shown(page), loads.n]).toEqual(['aaa', 1]); // not in the background
      await back(page);
      await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
      await expect(page).toHaveURL(/#\/journal$/);
      await expect.poll(place).toEqual(before);
      await settled(page);
      await settled(page);
      expect([await place(), loads.n]).toEqual([before, 2]); // one time only
    });
  }

  test('the open of the app: the old version is in the cache, the new one comes in the first seconds', async ({ page }) => {
    await open(page, '#/shelf');
    srv.deploy(build('bbb'));
    await page.reload();
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
    await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
  });

  test('back to an older build: it shows, and the page loads one time', async ({ page }) => {
    const loads = await open(page);
    await away(page, build('0ld', { old: true }));
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('0ld');
    await settled(page);
    await settled(page);
    expect([await shown(page), loads.n]).toEqual(['0ld', 2]);
  });

  // In WebKit a page that goes away while it asks for a version stops all later checks, also those of the browser.
  test('two new versions, one after the other: the phone finds each one', async ({ page }) => {
    const loads = await open(page);
    await away(page, build('bbb'));
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
    await settled(page);
    await away(page, build('ccc'), { fetched: false });
    await back(page);
    await expect.poll(() => shown(page).catch(() => ''), { timeout: 10000 }).toBe('ccc');
    await settled(page);
    expect(loads.n).toBe(3);
  });

  test('a version that does not start: the second open shows the repaired one', async ({ page }) => {
    test.setTimeout(60000);
    await open(page);
    await away(page, build('bad', { files: { '/main.js': 'throw new Error("no start")' } }));
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bad');
    // Only the browser looks for a new version now: the code of this page did not start. It waits one second after the
    // last request of the page, and each look into the cache is such a request.
    srv.deploy(build('ccc'));
    await page.reload();
    await page.waitForTimeout(4000);
    await expect.poll(() => inCache(page), { intervals: [4000], timeout: 24000 }).toBe('ccc');
    expect(await shown(page)).toBe('bad');
    await page.reload();
    await expect.poll(() => shown(page).catch(() => '')).toBe('ccc');
    await expect(page.getByRole('heading', { name: 'my dye journal' })).toBeVisible();
  });

  test('offline: a version that is complete in the cache shows, and the app works', async ({ page, context }) => {
    await open(page, '#/shelf');
    await away(page, build('bbb'));
    await context.setOffline(true);
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
    await expect(page.getByTestId('jar-row').first()).toBeVisible();
    await context.setOffline(false);
  });
});

// A build gives each part (the code of a screen) a new name, and the server has only the names of its last build. An old
// page gets its own parts from the cache of its version, also when the phone did not finish a version.
test.describe('an old page opens a screen for the first time', () => {
  const next = (v, more) => build(v, { parts: true, ...more });
  const update = (page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
  // Takes the build, and the page stays: the user used it, so it waits for the next time.
  async function take(page, b, v) {
    srv.deploy(b);
    await update(page);
    // The worker took the old caches away only when it is activated. No request before that: Chromium then sometimes lets
    // the old worker go on for 5 minutes.
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => [r.installing, r.waiting, r.active.state].join(' ')))).toBe('  activated');
    await expect.poll(() => inCache(page)).toBe(v);
  }
  async function old(page) {
    await page.addInitScript(() => (window.requestIdleCallback = () => 0)); // a slow phone: no part is there before its screen
    srv.deploy(next('aaa'));
    await open(page, '#/');
    await page.mouse.click(4, 4);
  }
  const WAYS = {
    'one new version': async (page) => take(page, next('bbb'), 'bbb'),
    'two new versions': async (page) => {
      await take(page, next('bbb'), 'bbb');
      await take(page, next('ccc'), 'ccc');
    },
    'a version that the phone did not finish, then the next one': async (page) => {
      srv.deploy(next('bbb', { files: { '/main.css': null } }));
      await update(page);
      await settled(page);
      await take(page, next('ccc'), 'ccc');
    },
    // Safari then loses the files of the second try without an error.
    'a version that the phone did not finish, then the same one': async (page) => {
      srv.deploy(next('bbb', { files: { '/main.css': null } }));
      await update(page);
      await settled(page);
      await take(page, next('bbb'), 'bbb');
    },
    'a rollback, then a new version': async (page) => {
      await take(page, next('bbb'), 'bbb');
      await take(page, next('aaa'), 'aaa');
      await take(page, next('ccc'), 'ccc');
    },
  };
  for (const [what, way] of Object.entries(WAYS))
    for (const net of ['online', 'offline'])
      test(`${what}, ${net}: the screen opens`, async ({ page, context }) => {
        await old(page);
        await way(page);
        if (net === 'offline') await context.setOffline(true);
        await page.getByRole('link', { name: 'Shelf' }).click();
        await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
        expect(await shown(page)).toBe('aaa');
        await context.setOffline(false);
      });

  test('the host has only a part of the new version: the phone does not take it', async ({ page }) => {
    await old(page);
    const half = next('bbb');
    srv.deploy(Object.fromEntries(Object.entries(half).filter(([f]) => !f.startsWith('/c/screens'))));
    await update(page);
    await settled(page);
    await settled(page);
    expect(await inCache(page)).toBe('aaa');
    await take(page, half, 'bbb');
    await page.reload();
    await page.getByRole('link', { name: 'Shelf' }).click();
    await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
    expect(await shown(page)).toBe('bbb');
  });

  // The version is complete: the page and a screen that the user opens for the first time come from the cache.
  async function complete(page, context, v) {
    await context.setOffline(true);
    await page.reload();
    expect(await shown(page)).toBe(v);
    await page.getByRole('link', { name: 'Shelf' }).click();
    await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
    expect(await page.evaluate(() => fetch('/main.css').then((r) => r.ok))).toBe(true);
    await context.setOffline(false);
  }
  test('the connection stops while the phone gets the new version: the next try gets all of it, also for offline', async ({ page, context }) => {
    await old(page);
    await WAYS['a version that the phone did not finish, then the same one'](page);
    await complete(page, context, 'bbb');
  });

  test('the user closes the app while the phone gets the new version: the next open gets all of it, also for offline', async ({ playwright, browserName }, info) => {
    const { launchOptions, ...use } = info.project.use;
    const start = async () => {
      const context = await playwright[browserName].launchPersistentContext(info.outputPath('profile'), { ...use, ...launchOptions });
      return [await context.newPage(), context];
    };
    let [page, context] = await start();
    await old(page);
    srv.deploy(next('bbb', { files: { '/main.css': WAITS } }));
    await update(page);
    await settled(page);
    await context.close();
    srv.deploy(next('bbb'));
    [page, context] = await start();
    await page.goto(srv.url + '/#/');
    await expect.poll(() => shown(page).catch(() => ''), { timeout: 10000 }).toBe('bbb');
    await settled(page);
    await complete(page, context, 'bbb');
    await context.close();
  });

  test.describe('no service worker yet', () => {
    test.use({ serviceWorkers: 'block' });
    const first = async (page) => {
      await page.addInitScript(() => (window.requestIdleCallback = () => 0));
      srv.deploy(next('aaa'));
      await page.goto(srv.url + '/#/');
      await expect(page.getByRole('link', { name: 'Shelf' })).toBeVisible();
      await settled(page);
    };
    test('the server has the next version already: the page loads it, on the screen that the user opened', async ({ page }) => {
      await first(page);
      srv.deploy(next('bbb'));
      await page.getByRole('link', { name: 'Shelf' }).click();
      await expect(page.getByRole('heading', { name: 'my dye shelf' })).toBeVisible();
      expect(await shown(page)).toBe('bbb');
    });
    test('their photo is only in memory: the app says that the part did not load, and the photo stays', async ({ page }) => {
      await first(page);
      await page.getByTestId('file').setInputFiles(PHOTO);
      await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
      srv.deploy(next('bbb'));
      await page.getByRole('link', { name: 'Shelf' }).click();
      await expect(page.getByRole('alert')).toContainText('did not load');
      expect(await shown(page)).toBe('aaa');
      await page.evaluate(() => (location.hash = '#/'));
      await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    });
  });
});

test.describe('the page stays as it is', () => {
  test('the user types: the text and the focus stay', async ({ page }) => {
    const loads = await open(page, '#/journal/colors');
    await page.goto(srv.url + '/#/');
    await openHexField(page);
    await page.locator('#hexin').fill('#FF6F');
    await away(page, build('bbb'));
    await stays(page, loads);
    await expect(page.locator('#hexin')).toHaveValue('#FF6F');
    // Without the focus, the text alone stops it.
    await page.locator('#hexin').blur();
    await set(page, 'hidden');
    await stays(page, loads);
    await expect(page.locator('#hexin')).toHaveValue('#FF6F');
  });

  test('a sheet with a new name is open', async ({ page, context }) => {
    await seed(context, MANY);
    const loads = await open(page);
    await page.getByRole('button', { name: 'new bin', exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Autumn');
    await away(page, build('bbb'));
    await stays(page, loads);
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue('Autumn');
  });

  for (const [name, hash] of [['a recipe card', '#/recipe/FF6F61'], ['the yarn form', '#/yarn/new'], ['add a dye', '#/add']]) {
    test(`${name} is open`, async ({ page }) => {
      const loads = await open(page, hash);
      await away(page, build('bbb'));
      await stays(page, loads);
    });
  }

  test('a photo is on the camera screen, also when the user looks at the shelf', async ({ page }) => {
    const loads = await open(page, '#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder canvas.shot')).toBeVisible();
    await tapImage(page, 470, 240);
    await expect(page.getByTestId('hex')).toBeVisible();
    await away(page, build('bbb'));
    await stays(page, loads);
    await page.getByRole('link', { name: 'Shelf' }).click();
    await settled(page);
    await set(page, 'hidden');
    await stays(page, loads);
    await page.getByRole('link', { name: 'Camera' }).click();
    await expect(page.getByTestId('hex')).toBeVisible();
  });

  test('a photo that the phone did not store waits in memory. When it is stored, the new version comes', async ({ page }) => {
    await breakPhotos(page);
    const loads = await open(page, '#/yarn/new');
    await page.fill('#yname', 'Merino Sock');
    await fault(page, 'full');
    await unfold(page, /more about this yarn/);
    await page.setInputFiles('[data-testid=yarn-file]', PHOTO);
    await expect(page.locator('.yf-img')).toBeVisible();
    await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
    await page.getByRole('dialog', { name: 'The photo is not saved' }).getByRole('button', { name: 'Close' }).click();
    await page.locator('h1').first().click();
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15000 });
    await away(page, build('bbb'));
    await stays(page, loads);
    await page.getByTestId('yarn-row').first().click();
    await fault(page, null);
    await unfold(page, /more about this yarn/);
    await page.getByTestId('photo-again').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('photo-again')).toHaveCount(0);
    await page.goBack();
    await expect(page.getByTestId('yarn-row')).toBeVisible();
    await set(page, 'hidden');
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
  });

  test('the user chooses a photo: the page is in front again before the file comes', async ({ page }) => {
    const loads = await open(page, '#/');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /photo/i }).first().click()]);
    await away(page, build('bbb'));
    await back(page);
    await page.waitForTimeout(300);
    await chooser.setFiles(PHOTO);
    await expect(page.locator('.finder canvas.shot')).toBeVisible();
    await settled(page);
    expect([await shown(page), loads.n]).toEqual(['aaa', 1]);
  });

  test('the user closes the chooser and the browser does not say so: their next touch of the page ends the wait', async ({ page }) => {
    await open(page, '#/');
    await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /photo/i }).first().click()]);
    await away(page, build('bbb'));
    await back(page);
    await page.waitForTimeout(1100);
    expect(await shown(page)).toBe('aaa');
    await page.mouse.click(4, 4);
    await set(page, 'hidden');
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
  });

  test('the camera runs', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'the test browser has no camera there');
    const loads = await open(page, '#/');
    await page.getByRole('button', { name: /camera/i }).first().click();
    await expect(page.locator('video')).toBeVisible();
    await away(page, build('bbb'));
    await stays(page, loads);
    await expect(page.locator('video')).toBeVisible();
  });

  test('a message with Undo is on the screen', async ({ page }) => {
    const loads = await open(page, '#/shelf');
    await page.getByTestId('jar-row').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove from shelf' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await set(page, 'hidden');
    srv.deploy(build('bbb'));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await expect.poll(() => inCache(page)).toBe('bbb');
    await back(page);
    await page.waitForTimeout(500);
    expect([await shown(page), loads.n]).toEqual(['aaa', 1]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('jar-row')).toHaveCount(9);
  });

  test('the user touched the screen before the new version came: it waits for the next time', async ({ page }) => {
    const loads = await open(page, '#/shelf');
    await set(page, 'hidden');
    srv.deploy(build('bbb'));
    const arrive = srv.hold(); // on a slow computer, the new version can come before the click of the test
    await back(page);
    await page.locator('h1').first().click();
    arrive();
    await expect.poll(() => inCache(page), { timeout: 10000 }).toBe('bbb');
    await settled(page);
    expect([await shown(page), loads.n]).toEqual(['aaa', 1]);
    await set(page, 'hidden');
    await back(page);
    await expect.poll(() => shown(page).catch(() => '')).toBe('bbb');
  });

  test('three checks at one time: the new version still comes', async ({ page }) => {
    await open(page, '#/shelf');
    await set(page, 'hidden');
    srv.deploy(build('bbb'));
    // In WebKit, the second call does not end while the first one runs.
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => { for (let i = 0; i < 3; i++) r.update().catch(() => {}); }));
    await expect.poll(() => inCache(page), { timeout: 10000 }).toBe('bbb');
    // And one more version after it.
    srv.deploy(build('ccc'));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => { r.update().catch(() => {}); }));
    await expect.poll(() => inCache(page), { timeout: 10000 }).toBe('ccc');
  });

  test('no new version, and offline: a return changes nothing', async ({ page, context }) => {
    const loads = await open(page, '#/shelf');
    await set(page, 'hidden');
    await stays(page, loads);
    await set(page, 'hidden');
    await context.setOffline(true);
    await stays(page, loads);
    await context.setOffline(false);
  });
});

// Nothing can hold an old version for ever: the user closes the app, and the next start has the new version.
test.describe('the wait ends when the user closes the app', () => {
  const again = async (page, context) => {
    await page.close();
    const next = await context.newPage();
    await next.goto(srv.url + '/#/journal');
    await expect.poll(() => shown(next).catch(() => '')).toBe('bbb');
    await expect(next.locator('h1').first()).toBeVisible();
    return next;
  };

  test('a photo that the phone cannot store: the app says so before, and their yarn stays', async ({ page, context }) => {
    await breakPhotos(page);
    const loads = await open(page, '#/yarn/new');
    await page.fill('#yname', 'Merino Sock');
    await fault(page, 'full');
    await unfold(page, /more about this yarn/);
    await page.setInputFiles('[data-testid=yarn-file]', PHOTO);
    await expect(page.locator('.yf-img')).toBeVisible();
    await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
    const sheet = page.getByRole('dialog', { name: 'The photo is not saved' });
    await expect(sheet).toContainText('The photo is still here until you close the app.');
    await away(page, build('bbb'));
    await stays(page, loads);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await set(page, 'hidden');
    await stays(page, loads);
    const next = await again(page, context);
    await next.goto(srv.url + '/#/shelf/yarn');
    await expect(next.getByTestId('yarn-row')).toContainText('Merino Sock');
  });

  test('a sheet that stays open', async ({ page, context }) => {
    await seed(context, MANY);
    const loads = await open(page);
    await page.getByRole('button', { name: 'new bin', exact: true }).click();
    await away(page, build('bbb'));
    for (let i = 0; i < 3; i++) {
      await stays(page, loads);
      await set(page, 'hidden');
    }
    await again(page, context);
  });

  test('a tab that never comes to the front', async ({ page, context }) => {
    const loads = await open(page, '#/shelf');
    await away(page, build('bbb'), { fetched: false });
    await page.waitForTimeout(3000);
    expect([await shown(page), loads.n]).toEqual(['aaa', 1]);
    await again(page, context);
  });
});
