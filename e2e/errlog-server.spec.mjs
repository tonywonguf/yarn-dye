// Error log server limits on the real Pages Function (wrangler pages dev + local D1, scripts/dev-auth.sh).
// A sender cannot get a new rate-limit key by changing the user agent.
import { test, expect } from "@playwright/test";

const ORIGIN = "http://localhost:8788";
const report = (i) => ({
  kind: "error",
  message: `e2e cap ${i}`,
  stack: "",
  route: "journal",
  version: "e2e",
  ua: "Chrome mobile",
});

test("a new user agent on each report does not get past the per-client limit", async ({
  playwright,
}) => {
  // One fresh address for this run, so earlier runs on the same local D1 do not count.
  const ip = `10.${Date.now() % 250}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const codes = [];
  for (let i = 0; i < 22; i++) {
    const ctx = await playwright.request.newContext({
      baseURL: ORIGIN,
      extraHTTPHeaders: {
        origin: ORIGIN,
        "cf-connecting-ip": ip,
        "user-agent": `agent-${i}-${Math.random()}`,
      },
    });
    const r = await ctx.post("/api/errors", { data: report(i) });
    codes.push(r.status());
    await ctx.dispose();
  }
  expect(codes.slice(0, 20).every((c) => c === 204)).toBe(true);
  expect(codes.slice(20)).toEqual([429, 429]);
});

test("a report from a foreign origin is refused", async ({ playwright }) => {
  const ctx = await playwright.request.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: { origin: "https://evil.example" },
  });
  const r = await ctx.post("/api/errors", { data: report(0) });
  expect(r.status()).toBe(403);
  await ctx.dispose();
});
