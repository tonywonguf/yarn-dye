// Run every persona (or the ones named on the command line) and write one JSON per persona.
// Usage: node e2e/personas/run.mjs [--out DIR] [--base URL] [--cpu 4] [persona-id ...]
// Without --base it builds nothing: it serves dist on a free port (build first: bun run personas does).
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Journey, METRICS_INIT } from "./lib.mjs";
import { PERSONAS } from "./personas.mjs";

const argv = process.argv.slice(2);
const opt = (k, d) =>
  argv.includes(k) ? argv.splice(argv.indexOf(k), 2)[1] : d;
const out = opt(
  "--out",
  `/tmp/personas/${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`,
);
let base = opt("--base", process.env.BASE_URL || "");
const cpu = Number(opt("--cpu", "4"));
const dir = opt("--dir", "dist");
const only = argv.filter((a) => !a.startsWith("-"));
mkdirSync(join(out, "video"), { recursive: true });

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
};
let server;
if (!base) {
  const root = dir.startsWith("/") ? dir.replace(/\/?$/, "/") : new URL(`../../${dir}/`, import.meta.url).pathname;
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    let f = join(root, p);
    if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory())
      f = join(root, "index.html");
    res.writeHead(200, {
      "content-type": TYPES[extname(f)] || "application/octet-stream",
      "cache-control": "no-cache",
    });
    res.end(await readFile(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://localhost:${server.address().port}`;
}

const fixtures = new URL("../fixtures/", import.meta.url).pathname;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${fixtures}warm-scene.y4m`,
  ],
});
const results = [];
for (const persona of PERSONAS.filter(
  (p) => !only.length || only.includes(p.id),
)) {
  const ctx = await browser.newContext({
    ...persona.device,
    baseURL: base,
    permissions: ["camera"],
    recordVideo: { dir: join(out, "video"), size: { width: 390, height: 700 } },
    reducedMotion: persona.reducedMotion ? "reduce" : "no-preference",
  });
  await ctx.addInitScript(METRICS_INIT);
  if (persona.init) await ctx.addInitScript(persona.init);
  await ctx.tracing.start({ screenshots: true, snapshots: false });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  if (persona.network)
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: persona.network.latency,
      downloadThroughput: persona.network.download,
      uploadThroughput: persona.network.upload,
    });
  const j = new Journey(page, persona, out);
  try {
    await persona.run(j);
  } catch {}
  const r = await j.result();
  r.cpu = cpu;
  await ctx.tracing.stop({ path: join(out, `${persona.id}-trace.zip`) }).catch(() => {});
  await page.close();
  r.video = await page.video()?.path();
  await ctx.close();
  writeFileSync(join(out, `${persona.id}.json`), JSON.stringify(r, null, 2));
  results.push(r);
  console.log(
    `${r.ok ? "ok  " : "FAIL"} ${persona.id}${r.failed ? ` at "${r.failed.step}": ${r.failed.error}` : ""}`,
  );
}
await browser.close();
server?.close();
console.log(`out: ${out}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
