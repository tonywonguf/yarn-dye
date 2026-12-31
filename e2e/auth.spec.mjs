import { test, expect } from '@playwright/test';
import { tapImage, removeJar, openHexField, keepMoreOpen, saveTyped } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// A phone with the mock provider. Most tests here make their own phones, so the fold "more" opens here too.
const mock = async (ctx) => {
  await keepMoreOpen(ctx);
  await ctx.addInitScript(() => (window.__AUTH_PROVIDER = 'mock'));
};
async function signIn(page) {
  await page.goto('/#/');
  await page.getByTestId('me-btn').click();
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await expect(page.getByRole('heading', { name: 'your profile' })).toBeVisible();
  await expect(page.locator('.me-hero')).toContainText('Signed in as ana@example.test');
  await expect(page.getByTestId('sync-status')).toContainText(/synced/);
  await page.goto('/#/shelf');
  await expect(page.getByTestId('me-btn')).toHaveAttribute('data-state', 'in');
  await page.goto('/#/profile');
}
// All tests share one mock account. A failed test does not reach its deleteAccount, so its data would
// break the next tests: delete the account here after a failure.
test.afterEach(async ({ browser }, info) => {
  if (info.status === info.expectedStatus) return;
  const ctx = await browser.newContext();
  await mock(ctx);
  const p = await ctx.newPage();
  await signIn(p)
    .then(() => deleteAccount(p))
    .catch(() => {});
  await ctx.close();
});
// A named color and a logged batch with its photo.
const YARN = [{ id: 'y-merino', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
async function logBatch(page, name = 'Coral') {
  const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
  await page.evaluate((y) => localStorage.setItem('yd.v1.yarn', JSON.stringify(y)), YARN);
  await page.goto('about:blank');
  await page.goto('/#/');
  await openHexField(page);
  await page.fill('#hexin', '#FF6D63');
  await page.getByRole('button', { name: 'Go' }).click();
  await page.getByTestId('name-btn').click();
  await page.fill('#color-name', name);
  await page.getByRole('button', { name: 'Save the name' }).click();
  await expect(page.locator('.toast')).toContainText('Named ' + name);
  await page.goto('/#/journal/colors');
  await page.getByTestId('color-card').first().click();
  await page.getByRole('button', { name: 'Log a batch' }).click();
  await page.getByTestId('batch-bases').getByRole('button', { name: 'Plain Merino Sock' }).click();
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await page.getByRole('button', { name: 'white card' }).click();
  await tapImage(page, 150, 240);
  await tapImage(page, 470, 240);
  await page.getByRole('button', { name: 'Save this batch' }).click();
  await expect(page.getByTestId('batch-row')).toHaveCount(1);
}
async function deleteAccount(page) {
  await page.goto('/#/profile');
  await page.getByRole('button', { name: 'Delete my data' }).click();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
}
// Sync runs by itself; a window focus makes it pull now (as when the user switches back to the app).
async function syncNow(page) {
  await page.goto('/#/profile');
  // The status says "syncing…" only when it takes time, so the end of a sync is the new time in the list of the uploads.
  const ends = () => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.ui') || '{}').upload?.from);
  const before = await ends();
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/sync');
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await done;
  await expect.poll(ends).not.toBe(before);
  await expect(page.getByTestId('sync-status')).toContainText(/synced/);
}

test('signed out: the app makes no calls to /api and the profile offers optional sign-in', async ({ page }) => {
  const api = [];
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && api.push(r.url()));
  await page.goto('/#/');
  await expect(page.locator('.brand')).toContainText('yarn-dye');
  await page.goto('/#/recipe/FF6F61');
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await page.goto('/#/profile');
  await expect(page.getByTestId('account-card')).toContainText('Optional');
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
  expect(api).toEqual([]);
});

test('sign in with a mocked provider, merge, sync between two phones, delete everything', async ({ browser }) => {
  // Phone A: local changes before sign-in are merged into the new account.
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await pa.goto('/#/shelf');
  await removeJar(pa, 'Magenta');
  await pa.goto('/#/recipe/FF6F61');
  await pa.getByRole('button', { name: 'Save to journal' }).click();
  await signIn(pa);
  const cookies = await a.cookies();
  const session = cookies.find((c) => /session_token/.test(c.name));
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe('Lax');

  // Phone B: own local entry, then sign in: both journals are kept, A's delete wins.
  const b = await browser.newContext();
  await mock(b);
  const pb = await b.newPage();
  await pb.goto('/#/recipe/367588');
  await pb.getByRole('button', { name: 'Save to journal' }).click();
  await signIn(pb);
  await pb.goto('/#/shelf');
  await expect(pb.getByTestId('jar-row')).toHaveCount(8);
  await expect(pb.locator('body')).not.toContainText('643 Magenta');
  await pb.goto('/#/journal');
  await expect(pb.getByTestId('journal-card')).toHaveCount(2);

  // B deletes the coral entry; A gets it after a sync.
  await pb.getByTestId('journal-card').filter({ hasText: '#FF6F61' }).click();
  await pb.getByRole('button', { name: 'Remove from journal' }).click();
  await pb.waitForTimeout(2500); // debounced sync
  await syncNow(pa);
  await pa.goto('/#/journal');
  await expect(pa.getByTestId('journal-card')).toHaveCount(1);
  await expect(pa.getByTestId('journal-card')).toContainText('#367588');

  // Yarn shelf: A adds a yarn, B gets it; B deletes it, A loses it.
  await pa.goto('/#/yarn/new');
  await pa.fill('#ybrand', 'Malabrigo');
  await pa.fill('#yname', 'Rios');
  await pa.getByRole('group', { name: 'Fibers' }).getByRole('button', { name: 'superwash merino', exact: true }).click();
  await pa.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(pa.getByTestId('yarn-row')).toHaveCount(1);
  await pa.waitForTimeout(2500); // debounced sync
  await syncNow(pb);
  await pb.goto('/#/shelf/yarn');
  await expect(pb.getByTestId('yarn-row')).toContainText('Malabrigo Rios');
  await pb.getByRole('link', { name: /Malabrigo Rios/ }).click();
  await pb.getByRole('button', { name: 'Remove from shelf' }).click();
  await pb.waitForTimeout(2500);
  await syncNow(pa);
  await pa.goto('/#/shelf/yarn');
  await expect(pa.getByTestId('yarn-row')).toHaveCount(0);

  // Sign out on A: data stays on the phone.
  await pa.goto('/#/profile');
  await pa.getByRole('button', { name: 'Sign out' }).click();
  await expect(pa.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
  await pa.goto('/#/shelf');
  await expect(pa.getByTestId('me-btn')).toHaveAttribute('data-state', 'out');
  await expect(pa.getByTestId('jar-row')).toHaveCount(8);

  // Delete on B: server keeps nothing; the next sign-in starts a fresh account.
  await deleteAccount(pb);
  expect(await pb.evaluate(() => fetch('/api/auth/get-session').then((r) => r.json()))).toBeNull();
  const c = await browser.newContext();
  await mock(c);
  const pc = await c.newPage();
  await signIn(pc);
  await pc.goto('/#/shelf');
  await expect(pc.getByTestId('jar-row')).toHaveCount(9);
  await pc.goto('/#/journal');
  await expect(pc.getByTestId('journal-card')).toHaveCount(0);
  await deleteAccount(pc);
  for (const x of [a, b, c]) await x.close();
});

test('profile, recipe defaults and bins sync; photo backup on, off and deleted with the account', async ({ browser }) => {
  const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await signIn(pa);
  await pa.getByTestId('color-row').click();
  await expect(pa.getByTestId('yarn-picker')).toHaveAttribute('data-hex', /^#[0-9A-F]{6}$/);
  const avatarBefore = await pa.getByTestId('yarn-picker').getAttribute('data-hex');
  await pa.fill('#p-name', 'Ana');
  await pa.locator('#p-name').blur();
  await pa.locator('#yp-hex').fill('#9B6BC7');
  await pa.locator('#yp-hex').press('Enter');
  await pa.fill('#d-yarn', '300');
  await pa.locator('#d-yarn').blur();
  // A color saved from a photo: crop and full photo stay on the phone until backup is on.
  await pa.goto('/#/');
  await pa.getByTestId('file').setInputFiles(photo);
  await pa.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await pa.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
  await expect(pa.getByTestId('ref-card')).toBeVisible();
  // The journal offers a new bin once a color is saved.
  await pa.goto('/#/journal');
  await pa.getByRole('button', { name: 'new bin', exact: true }).click();
  await pa.fill('#bin-name', 'Shop batch');
  await pa.getByRole('button', { name: 'Make bin' }).click();
  await syncNow(pa);
  const list = () => pa.evaluate(() => fetch('/api/backup').then((r) => r.json()));
  // Photo backup is on by default after sign-in: no switch press.
  await expect(pa.getByRole('switch', { name: 'Back up photos' })).toHaveAttribute('aria-checked', 'true');
  await expect
    .poll(
      async () =>
        (await list()).keys
          .sort()
          .map((k) => k.split(':')[0])
          .join(' '),
      { timeout: 15000 },
    )
    .toBe('photo thumb');
  const info = await list();
  expect(info.bytes).toBeGreaterThan(0);
  expect(info.limit).toBe(400 * 1024 * 1024);
  await expect(pa.getByTestId('backup-note')).toHaveCount(0);
  // Phone B gets the profile, defaults and bin; and the photos from the backup.
  const b = await browser.newContext();
  await mock(b);
  const pb = await b.newPage();
  await signIn(pb);
  await expect(pb.locator('#p-name')).toHaveValue('Ana');
  await pb.getByTestId('color-row').click();
  await expect(pb.getByTestId('yarn-picker')).toHaveAttribute('data-hex', '#9B6BC7');
  await expect(pb.locator('#d-yarn')).toHaveValue('300');
  expect(avatarBefore).not.toBe(null);
  await pb.goto('/#/journal');
  await expect(pb.getByTestId('bin-card')).toContainText('Shop batch');
  await expect(pb.getByTestId('journal-card')).toHaveCount(1);
  await expect(pb.locator('.thumb img')).toHaveCount(1, { timeout: 15000 });
  // Off keeps the server copies. The separate delete removes them.
  await pb.goto('/#/profile');
  await pb.getByRole('switch', { name: 'Back up photos' }).click();
  await expect(pb.locator('.toast')).toContainText('The photos that are in it stay there.');
  expect((await list()).keys).toHaveLength(2);
  await pb.getByRole('button', { name: 'Delete the backed-up photos' }).click();
  await expect(pb.getByText(/^This deletes every photo in your private backup/)).toBeVisible();
  await pb.waitForTimeout(600); // src/ui/use-busy.js: a second tap in this time is a double tap
  await pb.getByRole('button', { name: 'Yes, delete them' }).click();
  await expect(pb.locator('.toast')).toContainText('The photos in your private backup are deleted.');
  expect((await list()).keys).toEqual([]);
  // On again, then delete the account: the backup goes with it.
  await pa.goto('/#/profile');
  await pa.reload();
  await expect(pa.getByRole('switch', { name: 'Back up photos' })).toHaveAttribute('aria-checked', 'true');
  await pa.getByRole('switch', { name: 'Back up photos' }).click();
  await pa.getByRole('switch', { name: 'Back up photos' }).click();
  await expect.poll(async () => (await list()).keys.length).toBe(2);
  await deleteAccount(pa);
  const c = await browser.newContext();
  await mock(c);
  const pc = await c.newPage();
  await signIn(pc);
  expect((await pc.evaluate(() => fetch('/api/backup').then((r) => r.json()))).keys).toEqual([]);
  await deleteAccount(pc);
  for (const x of [a, b, c]) await x.close();
});

test('an empty phone removes no server photo before its first sync; batch photos stay (floor build)', async ({ browser }) => {
  test.setTimeout(120000);
  const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await signIn(pa);
  // A hash-only goto from the profile does not load the page again: go through about:blank.
  await pa.goto('about:blank');
  await pa.goto('/#/');
  await pa.getByTestId('file').setInputFiles(photo);
  await expect(pa.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await pa.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await pa.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
  await expect(pa.getByTestId('ref-card')).toBeVisible();
  await syncNow(pa);
  // A batch with its photo: its files use the batch prefixes (an older build keeps prefixes it does not know).
  await logBatch(pa);
  await syncNow(pa);
  const list = (p) =>
    p.evaluate(() =>
      fetch('/api/backup')
        .then((r) => r.json())
        .then((j) => j.keys.sort()),
    );
  await expect.poll(async () => (await list(pa)).map((k) => k.split(':')[0]).join(' '), { timeout: 15000 }).toBe('bcard bphoto bthumb photo thumb');
  const before = await list(pa);
  // Phone B: signed in with backup on, then its journal is empty and the sync cannot reach the server.
  const b = await browser.newContext();
  await mock(b);
  const pb = await b.newPage();
  await signIn(pb);
  await pb.route('**/api/sync', (r) => r.abort());
  await pb.evaluate(() => {
    localStorage.setItem('yd.v1.journal', '[]');
    localStorage.removeItem('yd.v1.sync');
  });
  const backupCalls = [];
  pb.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/backup') && backupCalls.push(r.method()));
  await pb.reload();
  await expect.poll(() => backupCalls.filter((m) => m === 'GET').length, { timeout: 15000 }).toBeGreaterThan(0);
  await pb.waitForTimeout(5500);
  expect(backupCalls).not.toContain('DELETE');
  expect(await list(pa)).toEqual(before);
  // The sync comes back: the journal returns, and the backup still keeps every photo.
  await pb.unroute('**/api/sync');
  await syncNow(pb);
  await pb.goto('/#/journal');
  await expect(pb.getByTestId('journal-card')).toHaveCount(1);
  await pb.waitForTimeout(5500);
  expect(await list(pa)).toEqual(before);
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('reinstall: browser storage cleared, sign in again, the photos come back; delete my data removes them', async ({ browser }) => {
  test.setTimeout(120000);
  const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await signIn(pa);
  await pa.goto('about:blank');
  await pa.goto('/#/');
  await pa.getByTestId('file').setInputFiles(photo);
  await expect(pa.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await pa.locator('.finder .tap-layer').click({ position: { x: 280, y: 200 } });
  await pa.getByRole('link', { name: /Get the recipe/ }).click(); // It saves itself
  await expect(pa.getByTestId('ref-card')).toBeVisible();
  await syncNow(pa);
  const list = (p) =>
    p.evaluate(() =>
      fetch('/api/backup')
        .then((r) => (r.ok ? r.json() : { keys: [] }))
        .then((j) => j.keys.sort()),
    );
  await expect.poll(async () => (await list(pa)).map((k) => k.split(':')[0]).join(' '), { timeout: 15000 }).toBe('photo thumb');
  const keys = await list(pa);
  const mediaKeys = (p) =>
    p.evaluate(
      () =>
        new Promise((ok) => {
          const r = indexedDB.open('yd-media', 1);
          // No database yet: do not make an empty one (the app makes its own store on first open).
          r.onupgradeneeded = () => r.transaction.abort();
          r.onsuccess = () => {
            const db = r.result;
            const names = [...db.objectStoreNames];
            if (!names.length) return ok([]);
            const q = db.transaction(names[0]).objectStore(names[0]).getAllKeys();
            q.onsuccess = () => (db.close(), ok(q.result.map(String).sort()));
          };
          r.onerror = () => ok([]);
        }),
    );
  expect(await mediaKeys(pa)).toEqual(keys);
  // The phone deletes the web app: cookies, local storage, IndexedDB, caches and the service worker go.
  const wipePhone = async () => {
    await pa.evaluate(async () => {
      localStorage.clear();
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      for (const k of await caches.keys()) await caches.delete(k);
      await new Promise((ok) => {
        const d = indexedDB.deleteDatabase('yd-media');
        d.onsuccess = d.onerror = d.onblocked = () => ok();
      });
    });
    await a.clearCookies();
  };
  await wipePhone();
  await pa.goto('about:blank');
  await pa.goto('/#/journal');
  await expect(pa.getByTestId('journal-card')).toHaveCount(0);
  expect(await mediaKeys(pa)).toEqual([]);
  // Sign in again: the sync brings the color back, and the backup brings its photo and crop back.
  await signIn(pa);
  await pa.goto('/#/journal');
  await expect(pa.getByTestId('journal-card')).toHaveCount(1);
  await expect(pa.locator('.thumb img')).toHaveCount(1, { timeout: 15000 });
  await expect.poll(() => mediaKeys(pa), { timeout: 15000 }).toEqual(keys);
  // Delete my data: the photo rows go with the account. The phone keeps its copy, so wipe it before
  // the next sign-in; else the backup (on by default) would send its photos again.
  await deleteAccount(pa);
  await wipePhone();
  await signIn(pa);
  await pa.waitForTimeout(5000);
  expect(await list(pa)).toEqual([]);
  await deleteAccount(pa);
  await a.close();
});

test('backup: one user cannot read the photos of another user', async ({ browser }) => {
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await signIn(pa);
  const put = (p, key) =>
    p.evaluate(
      (key) =>
        fetch('/api/backup/' + encodeURIComponent(key), { method: 'PUT', body: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }), headers: { 'content-type': 'image/webp' } }).then(
          (r) => r.status,
        ),
      key,
    );
  expect(await put(pa, 'photo:mine1')).toBe(201);
  // A signed-out browser (another person) gets 401 for the list and for the file.
  const b = await browser.newContext();
  const pb = await b.newPage();
  await pb.goto('/#/');
  expect(await pb.evaluate(() => fetch('/api/backup/photo%3Amine1').then((r) => r.status))).toBe(401);
  expect(await pb.evaluate(() => fetch('/api/backup').then((r) => r.status))).toBe(401);
  // Back on phone A the file reads back byte for byte.
  expect(
    await pa.evaluate(() =>
      fetch('/api/backup/photo%3Amine1')
        .then((r) => r.arrayBuffer())
        .then((b) => [...new Uint8Array(b)]),
    ),
  ).toEqual([1, 2, 3]);
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('backup refuses other origins, bad keys and signed-out calls', async ({ request }) => {
  expect((await request.put('/api/backup/photo:abc', { headers: { origin: 'https://evil.example', 'content-type': 'image/webp' }, data: Buffer.from('x') })).status()).toBe(403);
  expect((await request.get('/api/backup')).status()).toBe(401);
});

test('sync refuses other origins and signed-out calls', async ({ request }) => {
  expect((await request.post('/api/sync', { headers: { origin: 'https://evil.example' }, data: {} })).status()).toBe(403);
  expect((await request.post('/api/sync', { headers: { origin: 'http://localhost:8788' }, data: {} })).status()).toBe(401);
});

test('privacy and terms load, also with the service worker active', async ({ page }) => {
  await page.goto('/#/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  await expect(page.locator('body')).toContainText('Photos leave your phone only if you sign in.');
  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: 'Terms' })).toBeVisible();
});

test('error log: the function stores a clean report in D1 and rate-limits a client', async ({ page }) => {
  await page.goto('/#/');
  const post = (body) => page.evaluate((body) => fetch('/api/errors', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), body);
  const good = { kind: 'error', message: 'e2e boom ' + Date.now(), stack: 'at x', route: 'journal', version: 'e2e', ua: 'Chrome mobile', email: 'x@y.io' };
  expect(await post(good)).toBe(204);
  expect(await post({ ...good, kind: 'spam' })).toBe(400);
  expect(await page.evaluate(() => fetch('/api/errors', { method: 'POST', body: '{' }).then((r) => r.status))).toBe(400);
  expect(await page.evaluate(() => fetch('/api/errors', { method: 'POST', body: 'x'.repeat(9000) }).then((r) => r.status))).toBe(413);
  // 19 more fill the window for this client (same address and browser); the next one is refused.
  for (let i = 0; i < 19; i++) expect(await post({ ...good, message: 'fill ' + i })).toBe(204);
  expect(await post(good)).toBe(429);
  // Another origin is refused.
  const res = await page.request.post('/api/errors', { data: good, headers: { origin: 'https://evil.example' } });
  expect(res.status()).toBe(403);
});

test('a batch with its photo goes to phone B with photo backup on', async ({ browser }) => {
  test.setTimeout(150000);
  const [a, b] = [await browser.newContext(), await browser.newContext()];
  for (const x of [a, b]) await mock(x);
  const [pa, pb] = [await a.newPage(), await b.newPage()];
  await signIn(pa);
  await logBatch(pa);
  const label = await pa.getByTestId('batch-label').textContent();
  await syncNow(pa);
  const list = () =>
    pa.evaluate(() =>
      fetch('/api/backup')
        .then((r) => r.json())
        .then((j) =>
          j.keys
            .map((k) => k.split(':')[0])
            .sort()
            .join(' '),
        ),
    );
  await expect.poll(list, { timeout: 15000 }).toBe('bcard bphoto bthumb');
  await signIn(pb);
  await syncNow(pb);
  await pb.goto('/#/journal/colors');
  await pb.getByTestId('color-card').first().click();
  await expect(pb.getByTestId('batch-row')).toHaveCount(1);
  await expect(pb.getByTestId('batch-label')).toHaveText(label);
  await expect(pb.getByTestId('batch-row').locator('img')).toBeVisible({ timeout: 15000 });
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('named colors sync: phone A names a color, phone B renames it, A sees the new name', async ({ browser }) => {
  test.setTimeout(120000);
  const [a, b] = [await browser.newContext(), await browser.newContext()];
  for (const x of [a, b]) await mock(x);
  const [pa, pb] = [await a.newPage(), await b.newPage()];
  await signIn(pa);
  await signIn(pb);
  // A names a pick.
  await pa.goto('/#/');
  await openHexField(pa);
  await pa.fill('#hexin', '#9FD4C1');
  await pa.getByRole('button', { name: 'Go' }).click();
  await pa.getByTestId('name-btn').click();
  await pa.fill('#color-name', 'Sea Glass');
  await pa.getByRole('button', { name: 'Save the name' }).click();
  await expect(pa.locator('.toast')).toContainText('Named Sea Glass');
  await syncNow(pa);
  // B gets it and renames it.
  await syncNow(pb);
  await pb.goto('/#/journal/colors');
  await expect(pb.getByTestId('color-card')).toHaveCount(1);
  await expect(pb.getByTestId('color-card')).toContainText('Sea Glass');
  await pb.getByTestId('color-card').click();
  await pb.getByRole('button', { name: 'Rename Sea Glass' }).click();
  await pb.fill('#rename-color', 'Lagoon');
  await pb.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(pb.getByTestId('color-name')).toContainText('Lagoon');
  await syncNow(pb);
  await syncNow(pa);
  await pa.goto('/#/journal/colors');
  await expect(pa.getByTestId('color-card')).toHaveCount(1);
  await expect(pa.getByTestId('color-card')).toContainText('Lagoon');
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('recipes sync: phone A keeps a recipe for a yarn base, phone B opens the card with it', async ({ browser }) => {
  test.setTimeout(120000);
  const yarn = [{ id: 'y-merino', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
  const [a, b] = [await browser.newContext(), await browser.newContext()];
  for (const x of [a, b]) await mock(x);
  const [pa, pb] = [await a.newPage(), await b.newPage()];
  await signIn(pa);
  await pa.evaluate((y) => localStorage.setItem('yd.v1.yarn', JSON.stringify(y)), yarn);
  await pa.goto('about:blank');
  await pa.goto('/#/');
  await openHexField(pa);
  await pa.fill('#hexin', '#B03A2E');
  await pa.getByRole('button', { name: 'Go' }).click();
  await pa.getByTestId('name-btn').click();
  await pa.fill('#color-name', 'Brick');
  await pa.getByRole('button', { name: 'Save the name' }).click();
  await saveTyped(pa);
  await pa.goto('/#/journal');
  await pa.getByTestId('journal-card').first().click();
  await pa.selectOption('#ypick', 'y-merino');
  await pa.getByRole('button', { name: 'More magenta' }).click();
  await pa.getByRole('button', { name: 'Keep as the Brick recipe for Plain Merino Sock' }).click();
  await expect(pa.locator('.toast')).toContainText('Kept the Brick recipe');
  await syncNow(pa);
  await signIn(pb);
  await syncNow(pb);
  await pb.goto('/#/journal/colors');
  await pb.getByTestId('color-card').click();
  await expect(pb.getByTestId('base-row')).toContainText('magenta +5%');
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('bounded upload: shadow counts compared syncs with 0 differences; after the switch a sync sends only changes', async ({ browser }) => {
  test.setTimeout(120000);
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  const errors = [];
  pa.on('request', (r) => new URL(r.url()).pathname === '/api/errors' && errors.push(r.postData()));
  await signIn(pa);
  for (let i = 0; i < 3; i++) await syncNow(pa);
  const up = await pa.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.ui')).upload);
  expect(up.n).toBeGreaterThanOrEqual(3);
  expect(up.diffs).toBe(0);
  expect(up.from).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  // Switch as after 500 syncs: the first sync of an app start stays full, the next ones are bounded.
  await pa.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('yd.v1.ui'));
    localStorage.setItem('yd.v1.ui', JSON.stringify({ ...u, upload: { ...u.upload, n: 500, diffs: 0 } }));
  });
  await pa.reload();
  const sizes = [];
  pa.on('request', (r) => new URL(r.url()).pathname === '/api/sync' && sizes.push(JSON.parse(r.postData() || '{}')));
  await syncNow(pa);
  await syncNow(pa);
  const count = (b) => Object.values(b).reduce((n, l) => n + l.length, 0);
  expect(count(sizes[0])).toBeGreaterThan(0);
  expect(count(sizes.at(-1))).toBeLessThan(count(sizes[0]));
  // Undo flag: full again.
  await pa.evaluate(() => {
    const u = JSON.parse(localStorage.getItem('yd.v1.ui'));
    localStorage.setItem('yd.v1.ui', JSON.stringify({ ...u, upload: { ...u.upload, off: true } }));
  });
  await pa.reload();
  await syncNow(pa);
  await syncNow(pa);
  expect(count(sizes.at(-1))).toBe(count(sizes[0]));
  await deleteAccount(pa);
  await a.close();
});

test('sync is automatic: a change on phone A shows on open phone B without a reload or a button', async ({ browser }) => {
  test.setTimeout(90000);
  const a = await browser.newContext();
  await mock(a);
  const pa = await a.newPage();
  await signIn(pa);
  const b = await browser.newContext();
  await mock(b);
  const pb = await b.newPage();
  await signIn(pb);
  await expect(pb.getByRole('button', { name: 'Sync now' })).toHaveCount(0);
  await pb.goto('/#/shelf');
  // count() does not wait: first wait until the shelf shows its jars.
  await expect(pb.getByTestId('jar-row').first()).toBeVisible();
  const before = await pb.getByTestId('jar-row').count();
  // A removes a jar; nothing is pressed on B, and B is not reloaded.
  await pa.goto('/#/shelf');
  await removeJar(pa, '');
  await expect(pa.getByTestId('jar-row')).toHaveCount(before - 1);
  const t = Date.now();
  await expect(pb.getByTestId('jar-row')).toHaveCount(before - 1, { timeout: 35000 });
  console.log('B saw the change after', Math.round((Date.now() - t) / 1000), 's');
  // Pulling on B did not push a loop: B is quiet until the next poll.
  const calls = [];
  pb.on('request', (r) => new URL(r.url()).pathname === '/api/sync' && calls.push(Date.now()));
  await pb.waitForTimeout(3000);
  expect(calls.length).toBe(0);
  await deleteAccount(pa);
  for (const x of [a, b]) await x.close();
});

test('wrong phone clocks: an edit on a slow phone and a color of a phone 2 days ahead reach the other phone', async ({ browser }) => {
  test.setTimeout(120000);
  const phone = async (offset) => {
    const ctx = await browser.newContext();
    await mock(ctx);
    await ctx.addInitScript((ms) => {
      const now = Date.now;
      Date.now = () => now.call(Date) + ms;
    }, offset);
    const page = await ctx.newPage();
    await signIn(page);
    return page;
  };
  const save = async (page, hex) => {
    await page.goto('/#/recipe/' + hex);
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.locator('.toast')).toBeVisible();
  };
  const note = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]').map((e) => e.note || '').join('|'));
  const pa = await phone(0);
  const slow = await phone(-10 * 60e3);
  await save(pa, 'FF6F61');
  await syncNow(pa);
  await syncNow(slow);
  // The slow phone edits the color that A saved "in the future" of the slow phone.
  await slow.goto('/#/journal');
  await slow.getByTestId('journal-card').click();
  await slow.fill('#entry-note', 'two dips');
  await slow.locator('#entry-note').blur();
  await expect.poll(() => note(slow)).toBe('two dips');
  await syncNow(slow);
  await syncNow(pa);
  await expect.poll(() => note(pa)).toBe('two dips');
  // A phone that is 2 days ahead: the server refuses its time, the phone corrects it and sends again.
  const ahead = await phone(2 * 864e5);
  await save(ahead, '9FD4C1');
  await syncNow(ahead);
  await expect
    .poll(async () => {
      await syncNow(pa);
      return pa.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal')).map((e) => e.hex).sort().join(' '));
    })
    .toBe('#9FD4C1 #FF6F61');
  await deleteAccount(pa);
  for (const p of [pa, slow, ahead]) await p.context().close();
});
