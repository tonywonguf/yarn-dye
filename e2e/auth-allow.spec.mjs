// The sign-in allowlist with the mock provider. scripts/dev-auth.sh lists ana and ben.
import { test, expect } from '@playwright/test';

async function open(browser, who) {
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => (window.__AUTH_PROVIDER = 'mock'));
  await ctx.addCookies([{ name: 'mockuser', value: who, domain: 'localhost', path: '/' }]);
  const page = await ctx.newPage();
  await page.goto('/#/profile');
  return { ctx, page };
}
const press = (page) => page.getByRole('button', { name: /Sign in with Google/ }).click();

test('a stranger is refused with a clear text, gets no account and keeps the app', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'stranger');
  await press(page);
  await expect(page.locator('.toast')).toContainText('cannot sign in here');
  await expect(page.locator('.toast')).toContainText('without an account');
  await expect(page.getByTestId('account-card')).toBeVisible();
  const session = await page.request.get('/api/auth/get-session');
  expect(await session.json()).toBeNull();
  const origin = { origin: 'http://localhost:8788' };
  expect((await page.request.post('/api/sync', { headers: origin, data: {} })).status()).toBe(401);
  expect((await page.request.put('/api/backup/photo:x', { headers: { ...origin, 'content-type': 'image/webp' }, data: 'x' })).status()).toBe(401);
  // No row was made: a second try is refused in the same way (a row would have signed them in).
  await page.goto('/#/profile');
  await press(page);
  await expect(page.locator('.toast')).toContainText('cannot sign in here');
  await page.goto('about:blank'); // a new page, without the message over the button
  await page.goto('/#/recipe/FF6F61');
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
  await ctx.close();
});

for (const who of ['ben', 'ana']) {
  test(`${who} signs in, syncs and backs up`, async ({ browser }) => {
    const { ctx, page } = await open(browser, who);
    await press(page);
    await expect(page.locator('.me-hero')).toContainText(`Signed in as ${who}@example.test`);
    await expect(page.getByTestId('sync-status')).toContainText(/synced/);
    const headers = { origin: 'http://localhost:8788' };
    expect((await page.request.put('/api/backup/photo:allow', { headers: { ...headers, 'content-type': 'image/webp' }, data: Buffer.from([1, 2, 3]) })).status()).toBe(201);
    expect((await (await page.request.get('/api/backup')).json()).keys).toEqual(['photo:allow']);
    expect((await page.request.post('/api/auth/delete-user', { headers, data: {} })).status()).toBe(200);
    await ctx.close();
  });
}
