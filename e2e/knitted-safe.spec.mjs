// What goes wrong in "See it knitted" stays in its sheet ("The app stays usable"): an old phone, no
// WebGL2, a picture that is lost for good, a worker that does not come, and a start without a connection.
import { test, expect } from '@playwright/test';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const RUST = '/#/recipe/B5532E';
const stage = (page) => page.getByTestId('pv-stage');
const button = (page) => page.getByTestId('see-knitted');
const state = (page, word) => expect(stage(page)).toHaveAttribute('data-ready', word, { timeout: 25000 });
const errors = new WeakMap();
test.describe.configure({ timeout: 60000 });
test.beforeEach(({ page }) => {
  errors.set(page, []);
  page.on('pageerror', (e) => errors.get(page).push(e.message));
});

// Is there a real graphics card? Without one the app shows the first picture, so nothing can be lost.
const card = (page) =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const more = gl?.getExtension('WEBGL_debug_renderer_info');
    return !!gl && !/swiftshader|llvmpipe|software/i.test(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
// The picture is not only paper: rust wool in the middle of the box.
async function wool(page) {
  const shot = (await stage(page).screenshot()).toString('base64');
  const [r, g] = await page.evaluate(async (shot) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
    const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const x = c.getContext('2d');
    x.drawImage(image, 0, 0);
    const d = x.getImageData(image.width * 0.4, image.height * 0.4, image.width * 0.2, image.height * 0.2).data;
    const sum = [0, 0];
    for (let i = 0; i < d.length; i += 4) (sum[0] += d[i]), (sum[1] += d[i + 1]);
    return sum;
  }, shot);
  expect(r).toBeGreaterThan(g * 1.4);
}
// The user closes the sheet and goes on with their work: the color goes into the journal, and the card opens again.
async function usable(page, wrong = []) {
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save to journal' }).click();
  await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
  await page.evaluate(() => (location.hash = '#/journal'));
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
  await page.evaluate(() => (location.hash = '#/recipe/B5532E'));
  await expect(button(page)).toBeVisible();
  expect(errors.get(page).filter((m) => !wrong.some((w) => w.test(m)))).toEqual([]);
}

test('a phone that has no WebGL2: a picture that does not turn, and the app goes on', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...more);
    };
  });
  await page.goto(RUST);
  await button(page).click();
  await state(page, 'plain');
  await expect(stage(page)).toContainText('does not turn');
  await expect(() => wool(page)).toPass();
  await usable(page);
});

test('a graphics card that cannot run the picture: a picture that does not turn, and the app goes on', async ({ page }) => {
  await page.goto(RUST);
  test.skip(!(await card(page)), 'no graphics card');
  await page.addInitScript(() => {
    const get = WebGL2RenderingContext.prototype.getProgramParameter;
    WebGL2RenderingContext.prototype.getProgramParameter = function (p, what) {
      return what === this.LINK_STATUS ? false : get.call(this, p, what);
    };
  });
  await page.reload();
  await button(page).click();
  await state(page, 'plain');
  await expect(stage(page)).toContainText('does not turn');
  await expect(() => wool(page)).toPass();
  await page.getByTestId('pv-item').selectOption('beanie');
  await usable(page, [/studio shader/]);
});

test('the phone takes the graphics away and does not give them back: the picture stays, and the app goes on', async ({ page }) => {
  await page.goto(RUST);
  test.skip(!(await card(page)), 'no graphics card');
  await button(page).click();
  await state(page, 'yes');
  await page.getByTestId('pv-live').evaluate((c) => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await state(page, 'no');
  await expect(() => wool(page)).toPass();
  await page.getByTestId('pv-item').selectOption('beanie');
  await page.getByTestId('pv-compare').click();
  await usable(page);
  await button(page).click(); // the next opening has a new one
  await state(page, 'yes');
});

test.describe('the worker', () => {
  test.use({ serviceWorkers: 'block' });
  test('its file does not come: the sheet says so, the app goes on, and the next opening gets it', async ({ page }) => {
    let there = false;
    await page.route('**/knit-worker.js', (r) => (there ? r.continue() : r.abort()));
    await page.goto(RUST);
    await button(page).click();
    await expect(stage(page)).toContainText('Close it and open it again');
    await usable(page);
    there = true;
    await button(page).click();
    await expect(page.getByTestId('pv-item').locator('option')).toHaveCount(8);
    await expect(stage(page)).not.toContainText('Close it and open it again');
  });
  test('the phone cannot start one: the sheet says so, and the app goes on', async ({ page }) => {
    await page.addInitScript(() => {
      window.Worker = function () {
        throw new Error('no workers here');
      };
    });
    await page.goto(RUST);
    await button(page).click();
    await expect(stage(page)).toContainText('Close it and open it again');
    await usable(page);
  });
});

test('a start without a connection, and the user never opened the preview: the sheet says what to do, and the app goes on', async ({ page, context }) => {
  await page.goto(RUST);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await button(page).click();
  await expect(page.getByRole('alert')).toContainText('try again when you are online');
  await usable(page, [/^TypeError: Load failed$/, /\/c\/preview-\w+\.js\.$/]); // WebKit on Linux counts the failed download itself as an error of the page
  await context.setOffline(false);
  await button(page).click();
  await expect(page.getByTestId('pv-item')).toBeVisible();
});
