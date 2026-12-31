import { test, expect } from '@playwright/test';
import { tapImage, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// One back path, and the history record of the app (src/navlog.js).
const ent = (id, name, hex, folderId = null) => ({
  id, name, hex, folderId, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, hasThumb: false, hasCard: false,
});
const J = [ent('c1', 'rust', '#B5532E', 'f-sun'), ent('c2', 'walnut', '#4A3B33')];
const F = [{ id: 'f-sun', name: 'sunset', parent: null }];

test.beforeEach(async ({ page }) => {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(s.J));
    localStorage.setItem('yd.v1.folders', JSON.stringify(s.F));
  }, { J, F });
});
const len = (page) => page.evaluate(() => history.length);
const back = (page) => page.locator('[data-testid="screen-header"] .hdr-lead a');

test('from a bin: the back link and the back gesture both land on the bin', async ({ page }) => {
  await page.goto('/#/journal?f=f-sun');
  await page.getByTestId('journal-card').filter({ hasText: 'rust' }).click();
  await expect(page).toHaveURL(/#\/recipe\//);
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to sunset');
  const n = await len(page);
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal\?f=f-sun$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('sunset');
  expect(await len(page)).toBe(n); // back in history, no new entry
  await page.getByTestId('journal-card').filter({ hasText: 'rust' }).click();
  await expect(page).toHaveURL(/#\/recipe\//);
  await page.goBack();
  await expect(page).toHaveURL(/#\/journal\?f=f-sun$/);
});

test('from the journal: the back link says journal, not camera', async ({ page }) => {
  await page.goto('/#/journal');
  await page.getByTestId('journal-card').filter({ hasText: 'walnut' }).click();
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to journal');
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal$/);
});

test('opened from a bookmark: the back link goes to the parent, and the gesture then leaves the app', async ({ page }) => {
  await page.goto('about:blank');
  await page.goto('/#/recipe/B5532E?j=c1');
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to sunset');
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal\?f=f-sun$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('the record survives a reload', async ({ page }) => {
  await page.goto('/#/journal?f=f-sun');
  await page.getByTestId('journal-card').filter({ hasText: 'rust' }).click();
  await expect(page).toHaveURL(/#\/recipe\//);
  await page.reload();
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to sunset');
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal\?f=f-sun$/);
});

test('fast taps: the screen and the record agree', async ({ page }) => {
  await page.goto('/#/journal');
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
  // Two link taps in one task: two hash changes, two view transitions that overlap.
  await page.evaluate(() => {
    document.querySelector('a[href="#/journal/colors"]').click();
    location.hash = '#/recipe/4A3B33?j=c2';
  });
  await expect(page).toHaveURL(/#\/recipe\/4A3B33/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('recipe card');
  const states = await page.evaluate(() => history.state);
  expect(states).toBe(null); // set by code without go(): no mark, so the back link uses the parent
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal$/);
});

test('the profile back link: from the journal it returns to the journal', async ({ page }) => {
  await page.goto('/#/journal');
  await page.getByTestId('me-btn').click();
  await expect(page).toHaveURL(/#\/profile/);
  await back(page).click();
  await expect(page).toHaveURL(/#\/journal$/);
});

test('a new screen moves the focus to its title for VoiceOver, with no focus box', async ({ page }) => {
  await page.goto('/#/journal');
  await page.locator('nav.nav a[href="#/shelf"]').click();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('my dye shelf');
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS('outline-style', 'none');
});

// The Guide and the saves that code makes also follow the one back path.
const start = async (page, hash) => {
  await page.goto('about:blank');
  await page.goto('/' + hash);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

test('the Guide from the profile: back, back, camera, with no loop', async ({ page }) => {
  await start(page, '#/');
  await page.getByTestId('me-btn').click();
  await page.getByRole('link', { name: /Guide/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('guide');
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to profile');
  await back(page).click();
  await expect(page).toHaveURL(/#\/profile$/);
  await expect(back(page)).toHaveAttribute('aria-label', 'Back to camera');
  await back(page).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

// The Guide link is on the profile, not in the camera header.
test('the Guide from the profile: the back link skips the jumps, the gesture steps through them', async ({ page }) => {
  await start(page, '#/profile');
  await page.locator('a.guide-link').click();
  await page.locator('.g-jump').getByRole('link', { name: 'how to' }).click();
  await expect(page).toHaveURL(/#\/guide\/how/);
  await page.locator('.g-jump').getByRole('link', { name: 'words' }).click();
  await expect(page).toHaveURL(/#\/guide\/words/);
  // The mark comes with the hashchange, a few ms after the address. A robot can go back before that, a finger cannot.
  await expect.poll(() => page.evaluate(() => history.state && history.state.navlog.steps)).toBe(3);
  await page.goBack();
  await expect(page).toHaveURL(/#\/guide\/how/);
  await page.goForward();
  await expect(page).toHaveURL(/#\/guide\/words/);
  await back(page).click();
  await expect(page).toHaveURL(/#\/profile$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('the Guide opened from a bookmark: back goes to the camera, and the gesture leaves the app', async ({ page }) => {
  await start(page, '#/guide');
  await back(page).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

// The camera of the pick has no Guide link any more.
test('yarn ball color from a photo: the save returns to the profile', async ({ page }) => {
  await start(page, '#/');
  await page.getByTestId('me-btn').click();
  await page.getByTestId('color-row').click();
  await page.getByRole('button', { name: /pick it from a photo/ }).click();
  await expect(page).toHaveURL(/pick=avatar/);
  await page.getByTestId('file').setInputFiles('e2e/fixtures/warm-scene.png');
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, 470, 240);
  await page.getByRole('button', { name: 'Use for my yarn ball' }).click();
  await expect(page).toHaveURL(/#\/profile$/);
  await back(page).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page).not.toHaveURL(/pick=avatar/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('a new yarn: the save returns to the yarn shelf, and the gesture does not open the form again', async ({ page }) => {
  await start(page, '#/shelf/yarn');
  await page.getByText('add yarn', { exact: true }).first().click();
  await page.fill('#ybrand', 'Malabrigo');
  await page.fill('#yname', 'Rios');
  await page.getByRole('button', { name: 'Add to yarn shelf' }).click();
  await expect(page).toHaveURL(/#\/shelf\/yarn$/);
  await expect(page.locator('main')).toContainText('Malabrigo');
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});
