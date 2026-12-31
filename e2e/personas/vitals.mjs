// Web vitals on a Moto G Power profile: Slow 4G (150 ms RTT, 1.6 Mbit/s down), 4x CPU.
// Cold load: LCP, CLS, bytes of script before LCP. Then taps on every tab (INP) and a
// scroll and sheet (dropped frames by requestAnimationFrame gaps). Writes one JSON.
// Usage: node e2e/personas/vitals.mjs --dir DIST --out FILE [--runs 3]
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { brotliCompressSync } from "node:zlib";
import { readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
import { METRICS_INIT } from "./lib.mjs";

const opt = (k, d) =>
  process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d;
const dir = opt("--dir", "dist");
const root = dir.startsWith("/")
  ? dir
  : new URL(`../../${dir}/`, import.meta.url).pathname;
const out = opt("--out", "/tmp/vitals.json");
const runs = Number(opt("--runs", "3"));
const TYPES = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let f = join(root, p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(root, "index.html");
  // Brotli for text, as Cloudflare Pages serves it.
  const text = [".js", ".css", ".html", ".json", ".svg", ".webmanifest"].includes(extname(f));
  const body = readFileSync(f);
  res.writeHead(200, {
    "content-type": TYPES[extname(f)] || "application/octet-stream",
    ...(text ? { "content-encoding": "br" } : {}),
  });
  res.end(text ? brotliCompressSync(body) : body);
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const p75 = (a) =>
  a.length
    ? [...a].sort((x, y) => x - y)[
        Math.min(a.length - 1, Math.ceil(a.length * 0.75) - 1)
      ]
    : 0;
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function one() {
  const ctx = await browser.newContext({
    viewport: { width: 412, height: 823 },
    deviceScaleFactor: 1.75,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  await ctx.addInitScript(METRICS_INIT);
  // Where each unexpected layout shift came from (element, old and new box), for the JSON.
  await ctx.addInitScript(() => {
    window.__shifts = [];
    try {
      new PerformanceObserver((l) =>
        l.getEntries().forEach((e) => {
          if (e.hadRecentInput) return;
          window.__shifts.push({
            value: Math.round(e.value * 10000) / 10000,
            at: Math.round(e.startTime),
            hash: location.hash,
            sources: e.sources.map((x) => `${x.node ? x.node.nodeName + "." + (x.node.className || "") : "?"} y ${Math.round(x.previousRect.y)}->${Math.round(x.currentRect.y)} h ${Math.round(x.previousRect.height)}->${Math.round(x.currentRect.height)}`),
          });
        }),
      ).observe({ type: "layout-shift", buffered: true });
    } catch {}
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let jsBytes = 0;
  const sizes = new Map();
  cdp.on("Network.responseReceived", (e) =>
    sizes.set(e.requestId, e.response.url),
  );
  cdp.on("Network.loadingFinished", (e) => {
    const u = sizes.get(e.requestId) || "";
    if (u.endsWith(".js")) jsBytes += e.encodedDataLength;
  });
  await page.goto(base + "#/", { waitUntil: "load" });
  // Script bytes on the wire up to the load event (idle prefetch of other screens comes later).
  const firstJs = jsBytes;
  await page.waitForTimeout(1500);
  const load = await page.evaluate(() => ({
    lcp: window.__pm.lcp,
    cls: window.__pm.cls,
  }));
  // Interactions: tabs and controls a person uses first.
  const taps = [
    () => page.locator('a[href="#/shelf"]').first().tap(),
    () => page.getByRole("link", { name: /yarn/ }).first().tap(),
    () => page.getByRole("link", { name: /dyes/ }).first().tap(),
    () => page.locator('a[href="#/journal"]').first().tap(),
    () => page.getByTestId("shutter").tap(),
    () => page.locator("#hexin").fill("#7BC47F"),
    () => page.locator("#hexin").press("Enter"),
    () => page.locator('a[href="#/shelf"]').first().tap(),
    () => page.locator('a[href="#/"]').first().tap(),
  ];
  for (const t of taps) {
    await t().catch(() => {});
    await page.waitForTimeout(400);
  }
  // Dropped frames while the shelf scrolls (a fling) and a sheet opens.
  await page.locator('a[href="#/shelf"]').first().tap();
  await page.waitForTimeout(800);
  const frames = await page.evaluate(async () => {
    const gaps = [];
    let last = performance.now();
    let run = true;
    const tick = (t) => {
      gaps.push(t - last);
      last = t;
      if (run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    for (let i = 0; i < 20; i++) {
      scrollBy(0, i < 10 ? 60 : -60);
      await new Promise((r) => requestAnimationFrame(r));
    }
    document.querySelector(".info-btn, [aria-label^='What']")?.click();
    await new Promise((r) => setTimeout(r, 600));
    run = false;
    const frame = 1000 / 60;
    return {
      frames: gaps.length,
      dropped: gaps
        .slice(1)
        .reduce((a, g) => a + Math.max(0, Math.round(g / frame) - 1), 0),
    };
  });
  const inp = await page.evaluate(() =>
    [...window.__pm.ev.values()].map((x) => Math.round(x.d)),
  );
  const cls = await page.evaluate(() => window.__pm.cls);
  const shifts = await page.evaluate(() => window.__shifts);
  await ctx.close();
  return {
    lcp: load.lcp,
    cls: Math.round(cls * 1000) / 1000,
    shifts,
    firstJsBytes: firstJs,
    inp,
    inpP75: p75(inp),
    inpMax: Math.max(0, ...inp),
    ...frames,
  };
}

const all = [];
for (let i = 0; i < runs; i++) all.push(await one());
const sum = {
  dir: root,
  runs,
  lcpMedian: med(all.map((r) => r.lcp)),
  clsMax: Math.max(...all.map((r) => r.cls)),
  firstJsBytes: med(all.map((r) => r.firstJsBytes)),
  inpP75: p75(all.flatMap((r) => r.inp)),
  inpMax: Math.max(...all.map((r) => r.inpMax)),
  droppedMedian: med(all.map((r) => r.dropped)),
  all,
};
writeFileSync(out, JSON.stringify(sum, null, 2));
console.log(JSON.stringify({ ...sum, all: undefined }));
await browser.close();
server.close();
