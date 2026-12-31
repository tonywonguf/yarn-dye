import { test, expect } from '@playwright/test';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Hand-drawn icons: every icon is a boiled
// currentColor SVG, no button uses a font glyph as its icon, and every icon-only button
// has a name and a 44 px target. SHOTS_DIR=/path keeps a screenshot of each screen.
const shots = process.env.SHOTS_DIR;
const shot = async (page, name) =>
  shots &&
  page.screenshot({
    path: `${shots}/${test.info().project.name}-icons-${name}.png`,
  });

async function checkIcons(page) {
  const r = await page.evaluate(() => {
    const vis = (el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const icons = [...document.querySelectorAll('svg.ic')].filter(vis);
    const bad = icons.filter((s) => s.getAttribute('aria-hidden') !== 'true' || !getComputedStyle(s).filter.includes('#boil') || s.getAttribute('stroke') === null);
    const glyph = [...document.querySelectorAll('button, a')].filter(vis).filter((b) => /^[+−?×✕]$/.test(b.textContent.trim()) || /^\+ /.test(b.textContent.trim()));
    // icon-only controls: an svg.ic and no visible text
    const only = [...document.querySelectorAll('button, a')].filter(vis).filter((b) => b.querySelector('svg.ic') && !b.textContent.trim());
    const small = only
      .map((b) => {
        const r = b.getBoundingClientRect();
        const a = getComputedStyle(b, '::after');
        const grow = a.content !== 'none' && a.position === 'absolute' ? -parseFloat(a.top) || 0 : 0;
        return {
          name: b.getAttribute('aria-label') || '',
          w: r.width + 2 * grow,
          h: r.height + 2 * grow,
        };
      })
      .filter((x) => !x.name || x.w < 44 || x.h < 44);
    const colors = icons.map((s) => getComputedStyle(s).color);
    return {
      n: icons.length,
      bad: bad.length,
      glyph: glyph.map((b) => b.textContent.trim()),
      small,
      colors,
    };
  });
  expect(r.n).toBeGreaterThan(0);
  expect(r.bad).toBe(0);
  expect(r.glyph).toEqual([]);
  expect(r.small).toEqual([]);
  return r;
}

test('icons on every screen: boiled, labelled, 44 px, no glyph icons', async ({ page }) => {
  await page.goto('/#/');
  const nav = page.locator('nav.nav');
  await expect(nav.locator('svg.ic')).toHaveCount(3);
  await checkIcons(page);
  await shot(page, 'camera');

  await page.goto('/#/recipe/FA1212');
  const save = page.getByRole('button', { name: 'Save to journal' });
  await expect(save.locator('svg.ic')).toHaveCount(1);
  expect(await save.locator('svg.ic path').last().getAttribute('fill')).toBe(null);
  await save.click();
  const saved = page.getByRole('button', { name: 'Saved, tap to unsave' });
  expect(await saved.locator('svg.ic path').last().getAttribute('fill')).toBe('currentColor');
  await checkIcons(page);
  await shot(page, 'recipe');

  await page.goto('/#/journal');
  await expect(page.getByRole('button', { name: 'new bin', exact: true }).locator('svg.ic')).toHaveCount(1);
  await checkIcons(page);
  await shot(page, 'journal');

  await page.goto('/#/shelf');
  await expect(page.getByTestId('jar-row').first()).toBeVisible();
  const r = await checkIcons(page);
  // the primary button icon takes the paper color of its label (currentColor)
  const addColor = await page
    .getByRole('link', { name: 'add dye', exact: true })
    .locator('svg.ic')
    .evaluate((s) => getComputedStyle(s).color);
  const paper = await page.evaluate(() => getComputedStyle(document.querySelector('.btn.primary')).color);
  expect(addColor).toBe(paper);
  expect(r.colors.length).toBeGreaterThan(3);
  await shot(page, 'shelf');

  await page.goto('/#/yarn/new');
  await expect(page.getByRole('button', { name: 'One skein more' }).locator('svg.ic')).toHaveCount(1);
  await checkIcons(page);
  const start = Number(await page.locator('#yskeins').inputValue());
  await page.getByRole('button', { name: 'One skein more' }).click();
  await expect(page.locator('#yskeins')).toHaveValue(String(start + 1));
  await page.getByRole('button', { name: 'One skein less' }).click();
  await expect(page.locator('#yskeins')).toHaveValue(String(start));

  await page.goto('/#/profile');
  await checkIcons(page);
  const info = page.locator('.info-btn').first();
  await expect(info.locator('svg.ic')).toHaveCount(1);
  await info.click();
  await expect(page.locator('dialog[open] .sheet-x svg.ic')).toHaveCount(1);
  await checkIcons(page);
  await shot(page, 'profile-explain');
});
