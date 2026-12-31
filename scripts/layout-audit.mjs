// Prints the shared header parts of every screen at phone and desktop size.
// Usage: node scripts/layout-audit.mjs [baseURL] [shotsDir]   (needs a running --serve server)
import { chromium } from '@playwright/test';
import { SCREENS, measure, seedLayout } from '../e2e/layout-measure.mjs';

const base = process.argv[2] || 'http://localhost:4173';
const shots = process.argv[3];
const sizes = [
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'desktop', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const f = (b, k) => (b ? b[k] : '-');
for (const s of sizes) {
  console.log(`\n${s.name} ${s.viewport.width}x${s.viewport.height}`);
  console.log('screen | inset | left | avatar x,y | title top | baseline | font | sub top | chips top | content top | nav top');
  for (const sc of SCREENS) {
    const ctx = await browser.newContext({ ...s, baseURL: base });
    const page = await ctx.newPage();
    await seedLayout(page);
    await page.goto('/' + sc.hash);
    await page.waitForSelector('main.screen:not([aria-busy]) > .hdr, main.screen:not([aria-busy]) > .top');
    await page.waitForTimeout(400);
    const m = await page.evaluate(measure);
    console.log([sc.name, m.inset, m.left, m.avatar ? `${m.avatar.x},${m.avatar.y}` : 'none', f(m.title, 'y'), m.baseline, m.titleFont, f(m.sub, 'y'), f(m.chips, 'y'), f(m.content, 'y'), f(m.nav, 'y')].join(' | '));
    if (shots) await page.screenshot({ path: `${shots}/${s.name}-${sc.name.replace(/ /g, '-')}.png` });
    await ctx.close();
  }
}
await browser.close();
