// Accessibility check of every screen with axe-core (not a repo dependency: pass its path),
// at 100% and at 200% zoom (browser zoom halves the CSS viewport: 195 x 422). Prints violations per screen and exits 1 if there are any.
// Usage: node scripts/a11y.mjs --axe /path/to/axe.min.js [--base http://localhost:4173/]
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const opt = (k, d) =>
  process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d;
const axe = readFileSync(opt("--axe", ""), "utf8");
const base = opt("--base", "http://localhost:4173/");
const SCREENS = [
  "",
  "shelf",
  "yarn",
  "add",
  "journal",
  "profile",
  "recipe?hex=7BC47F",
];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
let total = 0;
const rows = [];
for (const zoom of [1, 2]) {
  const ctx = await browser.newContext({
    viewport: zoom === 2 ? { width: 195, height: 422 } : { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  for (const s of SCREENS) {
    await page.goto(base + "#/" + s);
    await page.waitForTimeout(700);
    await page.addScriptTag({ content: axe });
    const r = await page.evaluate(async (z) => {
      const res = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: [
            "wcag2a",
            "wcag2aa",
            "wcag21aa",
            "wcag22aa",
            "best-practice",
          ],
        },
      });
      // At 200% text the page must not scroll sideways.
      const over = document.documentElement.scrollWidth > innerWidth + 1;
      return {
        v: res.violations.map(
          (x) =>
            `${x.id} (${x.nodes.length}): ${x.nodes
              .slice(0, 2)
              .map((n) => n.target.join(" "))
              .join(" | ")}`,
        ),
        over: z === 2 && over,
      };
    }, zoom);
    total += r.v.length + (r.over ? 1 : 0);
    rows.push(
      `${zoom * 100}% ${s || "camera"}: ${r.v.length} violations${r.over ? ", sideways scroll" : ""}${r.v.length ? "\n   " + r.v.join("\n   ") : ""}`,
    );
  }
  await ctx.close();
}
console.log(rows.join("\n"));
console.log("total", total);
await browser.close();
process.exit(total ? 1 : 0);
