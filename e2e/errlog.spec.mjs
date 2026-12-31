// Own error log: a page error and a failed save each send one small report to /api/errors.
import { test, expect } from '@playwright/test';
import { openJar } from './helpers.mjs';

async function capture(page) {
  const got = [];
  await page.route('**/api/errors', async (route) => {
    got.push(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 204, body: '' });
  });
  return got;
}

test('a page error sends one scrubbed report with the route name only', async ({ page }) => {
  const got = await capture(page);
  await page.goto('/#/journal?f=secret-bin');
  await page.getByRole('heading', { name: 'my dye journal' }).waitFor();
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('boom for ana@example.com');
    });
    setTimeout(() => {
      throw new Error('boom for ana@example.com');
    }, 50);
  });
  await expect.poll(() => got.length).toBe(1);
  await page.waitForTimeout(300);
  expect(got.length).toBe(1);
  expect(Object.keys(got[0]).sort()).toEqual(['kind', 'message', 'route', 'stack', 'ua', 'version']);
  expect(got[0]).toMatchObject({ kind: 'error', message: 'boom for [email]', route: 'journal' });
  expect(JSON.stringify(got[0])).not.toContain('secret-bin');
});

test('a failed save sends a save report without the data', async ({ page }) => {
  const got = await capture(page);
  await page.goto('/#/shelf');
  await page.getByTestId('jar-row').first().waitFor();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await openJar(page, '');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove from shelf' }).click();
  await expect.poll(() => got.length).toBeGreaterThan(0);
  expect(got[0]).toMatchObject({ kind: 'save', route: 'shelf' });
  // The first failed write wins (the sync outbox or the shelf); only the kind of data and the cause are named.
  expect(got[0].message).toMatch(/^save failed: (sync|shelf) \(QuotaExceededError: full\)$/);
  expect(JSON.stringify(got[0])).not.toMatch(/#[0-9A-F]{6}|Turquoise|Jacquard/i);
});

test('no errors, no reports and no other calls', async ({ page }) => {
  const calls = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/') || u.hostname !== 'localhost') calls.push(r.url());
  });
  for (const r of ['', 'shelf', 'journal', 'profile']) {
    await page.goto('/#/' + r);
    await page.waitForTimeout(300);
  }
  expect(calls).toEqual([]);
});
