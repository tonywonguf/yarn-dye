// One recorded walkthrough of every screen and gesture on an iPhone 15 profile (touch through
// the DevTools protocol, fake camera). The video is for a frame review, not for a person.
// Usage: node e2e/personas/walkthrough.mjs --base URL --out DIR
import { chromium, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const opt = (k, d) =>
  process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d;
const base = opt("--base", "http://localhost:4173/");
const out = opt("--out", "/tmp/walkthrough");
mkdirSync(out, { recursive: true });
const fixtures = new URL("../fixtures/", import.meta.url).pathname;
const iphone = devices["iPhone 15"];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${fixtures}warm-scene.y4m`,
  ],
});
const ctx = await browser.newContext({
  viewport: iphone.viewport,
  screen: iphone.screen,
  userAgent: iphone.userAgent,
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  permissions: ["camera"],
  recordVideo: {
    dir: out,
    size: { width: iphone.viewport.width, height: iphone.viewport.height },
  },
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const send = (type, pts) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
const wait = (ms) => page.waitForTimeout(ms);
const line = (a, b, n) =>
  Array.from({ length: n }, (_, i) => ({
    x: a.x + ((b.x - a.x) * (i + 1)) / n,
    y: a.y + ((b.y - a.y) * (i + 1)) / n,
  }));
async function hold(at, ms, pts = [], step = 16) {
  await send("touchStart", [at]);
  await wait(ms);
  for (const p of pts) {
    await send("touchMove", [p]);
    await wait(step);
  }
  await send("touchEnd", []);
}
const center = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const marks = [];
const mark = (name) => marks.push({ name, t: Date.now() });
const t0 = Date.now();

// 1 Camera: idle panel, open the camera, shutter, drag the ring, card, result, recipe, save.
mark("camera idle");
await page.goto(base + "#/");
await wait(1200);
mark("open camera");
await page.getByRole("button", { name: "Open camera" }).tap();
await wait(1500);
mark("shutter");
await page.getByTestId("shutter").tap();
await wait(800);
const tl = await page.locator(".finder .tap-layer").boundingBox();
const s = Math.min(tl.width / 640, tl.height / 480);
const pp = (x, y) => ({
  x: tl.x + (tl.width - 640 * s) / 2 + x * s,
  y: tl.y + (tl.height - 480 * s) / 2 + y * s,
});
mark("tap yarn");
await page.touchscreen.tap(pp(320, 90).x, pp(320, 90).y);
await wait(800);
mark("drag ring");
await hold(pp(320, 90), 60, line(pp(320, 90), pp(470, 240), 30), 20);
await wait(800);
mark("result sheet scroll");
await page.mouse.wheel(0, 500);
await wait(800);
mark("full recipe");
await page
  .getByRole("link", { name: /Get the recipe/ })
  .tap()
  .catch(() => {});
await wait(1200);
await page
  .getByRole("button", { name: "Save to journal" })
  .tap()
  .catch(() => {});
await wait(1200);

// 2 Journal: seeded colors and bins, long-press drag to a bin, Undo, hold for the sheet, new bin.
await page.evaluate(() => {
  const journal = JSON.parse(localStorage.getItem("yd.v1.journal") || "[]");
  const more = Array.from({ length: 6 }, (_, i) => ({
    id: "w" + i,
    hex: ["#FF6F61", "#2E6DB4", "#7BC47F", "#E8A33D"][i % 4],
    name: "Color " + i,
    mix: "M 1",
    conf: null,
    settings: null,
    folderId: null,
    note: "",
    savedAt: new Date(Date.UTC(2026, 11, 1) - i * 1000).toISOString(),
  }));
  localStorage.setItem("yd.v1.journal", JSON.stringify([...journal, ...more]));
  localStorage.setItem(
    "yd.v1.folders",
    JSON.stringify([
      { id: "f0", name: "Blues", parent: null },
      { id: "f1", name: "Gifts", parent: null },
    ]),
  );
});
mark("journal");
await page.goto(base + "#/journal");
await page.reload();
await wait(1200);
const card = page.locator("[data-entry-id]").first();
const bin = page.locator('[data-bin-id="f0"]');
mark("drag to bin");
const a = await center(card);
const b = await center(bin);
await hold(a, 450, line(a, b, 24), 20);
await wait(900);
mark("undo");
await page
  .getByRole("button", { name: "Undo" })
  .tap()
  .catch(() => {});
await wait(900);
mark("hold for sheet");
await hold(await center(page.locator("[data-entry-id]").first()), 700);
await wait(900);
mark("new bin");
const nb = page
  .locator("dialog[open]")
  .getByRole("textbox", { name: /new bin name/i });
if (await nb.count()) {
  await nb.tap();
  await nb.type("Gifts 2", { delay: 60 });
  await nb.press("Enter");
}
await wait(1200);
mark("fling journal");
await hold(
  { x: 200, y: 600 },
  10,
  line({ x: 200, y: 600 }, { x: 200, y: 150 }, 6),
  8,
);
await wait(1200);

// 3 Shelf: swipe a dye row away, Undo, role menu, yarn tab, flick a yarn row.
mark("shelf");
await page.locator('a[href="#/shelf"]').first().tap();
await wait(1200);
const row = page.getByTestId("swipe-row").first();
const rb = await row.boundingBox();
mark("swipe dye");
await hold(
  { x: rb.x + rb.width - 30, y: rb.y + rb.height / 2 },
  30,
  line(
    { x: rb.x + rb.width - 30, y: rb.y + rb.height / 2 },
    { x: rb.x + 10, y: rb.y + rb.height / 2 },
    16,
  ),
  16,
);
await wait(900);
mark("undo dye");
await page
  .getByRole("button", { name: "Undo" })
  .tap()
  .catch(() => {});
await wait(900);
mark("scroll shelf");
await page.mouse.wheel(0, 900);
await wait(900);
await page.mouse.wheel(0, -900);
await wait(600);
mark("yarn tab");
await page.getByRole("link", { name: /yarn/ }).first().tap();
await wait(1200);
const yr = page.getByTestId("swipe-row").first();
if (await yr.count()) {
  const yb = await yr.boundingBox();
  mark("flick yarn");
  await hold(
    { x: yb.x + yb.width - 30, y: yb.y + yb.height / 2 },
    10,
    line(
      { x: yb.x + yb.width - 30, y: yb.y + yb.height / 2 },
      { x: yb.x + yb.width - 160, y: yb.y + yb.height / 2 },
      4,
    ),
    8,
  );
  await wait(900);
}
mark("add dye");
await page.goto(base + "#/add");
await wait(1200);

// 4 Profile: the avatar opens the picker, a quick pick folds it.
mark("profile");
await page.goto(base + "#/profile");
await wait(1200);
mark("picker open");
await page.getByTestId("avatar-toggle").tap();
await wait(900);
mark("quick pick");
await page
  .locator("#yp-fold button")
  .filter({ hasNotText: /photo/ })
  .nth(2)
  .tap()
  .catch(() => {});
await wait(1200);

// 5 A help sheet: open, drag down to close.
mark("help sheet");
await page.goto(base + "#/recipe/B5532E");
await wait(900);
await page.getByRole("button", { name: "What is depth of shade?" }).tap();
await wait(900);
mark("drag sheet down");
const head = page.locator("dialog[open] .sheet-head");
if (await head.count()) {
  const h = await center(head);
  await hold(h, 20, line(h, { x: h.x, y: h.y + 300 }, 12), 12);
}
await wait(1200);
mark("end");

const video = await page.video().path();
await ctx.close();
await browser.close();
console.log(
  JSON.stringify({
    video,
    marks: marks.map((m) => ({
      name: m.name,
      s: Math.round((m.t - t0) / 100) / 10,
    })),
  }),
);
