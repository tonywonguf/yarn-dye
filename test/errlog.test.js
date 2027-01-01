import { expect, test, describe } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import {
  scrub,
  routeName,
  uaFamily,
  makeReport,
  makeReporter,
  PAGE_MAX,
  GAP_MS,
  STACK_MAX,
  MESSAGE_MAX,
} from "../src/errlog.js";
import {
  cleanReport,
  clientKey,
  logError,
  CLIENT_MAX,
  WINDOW_MS,
  KEEP_MS,
  GLOBAL_MAX,
  DAY_MS,
} from "../server/errors.js";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

describe("error log, client", () => {
  test("scrub removes emails and URL queries and cuts to the limit", () => {
    expect(
      scrub("fail for ana@example.com at https://x.dev/a?token=1#h", 200),
    ).toBe("fail for [email] at https://x.dev/a");
    expect(scrub("abcdef", 3)).toBe("abc");
    expect(scrub(undefined, 5)).toBe("");
  });
  test("route name only, never parameters", () => {
    expect(routeName("#/journal?f=bin1")).toBe("journal");
    expect(routeName("#/recipe?hex=FF0000")).toBe("recipe");
    expect(routeName("#/")).toBe("camera");
    expect(routeName("")).toBe("camera");
    expect(routeName("#/Bad")).toBe("camera");
  });
  test("browser family", () => {
    expect(uaFamily(IPHONE)).toBe("Safari mobile");
    expect(uaFamily(ANDROID)).toBe("Chrome mobile");
    expect(
      uaFamily("Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/133.0"),
    ).toBe("Firefox");
    expect(
      uaFamily(
        "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0",
      ),
    ).toBe("Edge");
    expect(uaFamily("Mozilla/5.0 (iPhone) CriOS/131.0 Mobile")).toBe(
      "Chrome mobile",
    );
    expect(uaFamily("curl/8")).toBe("Other");
  });
  test("report has only the allowed fields, trimmed", () => {
    const err = new Error("x".repeat(500));
    err.stack = "y".repeat(5000);
    const r = makeReport("error", err, {
      hash: "#/shelf",
      version: "v1",
      ua: IPHONE,
    });
    expect(Object.keys(r).sort()).toEqual([
      "kind",
      "message",
      "route",
      "stack",
      "ua",
      "version",
    ]);
    expect(r.message.length).toBe(MESSAGE_MAX);
    expect(r.stack.length).toBe(STACK_MAX);
    expect(r).toMatchObject({
      kind: "error",
      route: "shelf",
      version: "v1",
      ua: "Safari mobile",
    });
    expect(makeReport("weird", "boom", { hash: "" }).kind).toBe("error");
    expect(makeReport("rejection", "boom", { hash: "" }).message).toBe("boom");
    expect(makeReport("save", { reason: "quota" }, { hash: "" })).toMatchObject(
      { kind: "save", message: "quota", stack: "" },
    );
    expect(makeReport("error", {}, { hash: "" }).message).toBe("unknown");
  });
  test("reporter: same message once, a gap between reports, a cap per page", () => {
    let t = 0;
    const sent = [];
    const report = makeReporter({
      send: (b) => sent.push(JSON.parse(b)),
      now: () => t,
      env: () => ({ hash: "#/", version: "v", ua: IPHONE }),
    });
    expect(report("error", new Error("a"))).toBe(true);
    t += GAP_MS - 1;
    expect(report("error", new Error("b"))).toBe(false);
    t += 1;
    expect(report("error", new Error("a"))).toBe(false);
    expect(report("error", new Error("b"))).toBe(true);
    for (let i = 0; i < 10; i++) {
      t += GAP_MS;
      report("error", new Error("m" + i));
    }
    expect(sent.length).toBe(PAGE_MAX);
    expect(sent[0].message).toBe("a");
  });
  test("reporter: a failing send does not throw", () => {
    const report = makeReporter({
      send: () => {
        throw new Error("offline");
      },
      now: () => 0,
      env: () => ({}),
    });
    expect(report("error", new Error("a"))).toBe(true);
  });
});

function d1() {
  const db = new Database(":memory:");
  db.exec(
    readFileSync(
      new URL("../migrations/0005_errors.sql", import.meta.url),
      "utf8",
    ),
  );
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => db.query(sql).run(...args),
    all: async () => ({ results: db.query(sql).all(...args) }),
  });
  return { raw: db, prepare: (sql) => stmt(sql) };
}
const good = {
  kind: "error",
  message: "boom",
  stack: "at x",
  route: "journal",
  version: "2026-12-19T10:00",
  ua: "Safari mobile",
};

describe("error log, server", () => {
  test("cleanReport keeps only known fields and rejects junk", () => {
    expect(
      cleanReport({ ...good, name: "Ana", email: "m@x.io", photo: "data:" }),
    ).toEqual(good);
    expect(cleanReport(null)).toBe(null);
    expect(cleanReport([])).toBe(null);
    expect(cleanReport({ ...good, kind: "spam" })).toBe(null);
    expect(cleanReport({ ...good, message: "  " })).toBe(null);
    expect(cleanReport({ ...good, message: 5 })).toBe(null);
    expect(cleanReport({ ...good, route: "/journal?f=1" }).route).toBe("");
    expect(cleanReport({ ...good, ua: "Mozilla/5.0 full string" }).ua).toBe(
      "Other",
    );
    expect(cleanReport({ ...good, stack: 7 }).stack).toBe("");
    for (const v of [undefined, null, 5])
      expect(cleanReport({ ...good, route: v, ua: v })).toMatchObject({
        route: "",
        ua: "Other",
      });
    expect(
      cleanReport({ ...good, version: "v".repeat(50) }).version.length,
    ).toBe(20);
    expect(cleanReport({ ...good, message: "for a@b.com" }).message).toBe(
      "for [email]",
    );
    expect(cleanReport({ ...good, stack: "s".repeat(9000) }).stack.length).toBe(
      STACK_MAX,
    );
  });
  test("client key changes by day and address, and does not hold the address", async () => {
    const a = await clientKey("1.2.3.4", 0, "s");
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(a).not.toContain("1.2.3.4");
    expect(await clientKey("1.2.3.4", 1000, "s")).toBe(a);
    expect(await clientKey("1.2.3.4", DAY_MS - 1, "s")).toBe(a);
    expect(await clientKey("1.2.3.4", DAY_MS, "s")).not.toBe(a);
    expect(await clientKey("1.2.3.5", 0, "s")).not.toBe(a);
    expect(await clientKey("1.2.3.4", 0, "t")).not.toBe(a);
    expect(await clientKey("1.2.3.4", 0)).toBe(await clientKey("1.2.3.4", 0, ""));
    expect(await clientKey(null, 0)).toMatch(/^[0-9a-f]{24}$/);
    expect(await clientKey(null, 0)).toBe(await clientKey("", 0));
  });
  test("the user agent cannot change the client key", async () => {
    // clientKey takes no user agent: one address gets one key, whatever browser it claims.
    expect(clientKey.length).toBeLessThanOrEqual(3);
    const keys = new Set();
    for (const ua of [IPHONE, ANDROID, "x", ""]) keys.add(await clientKey("9.9.9.9", 5, "s", ua));
    expect(keys.size).toBe(1);
  });
  test("global cap: at most GLOBAL_MAX reports a day for all clients", async () => {
    const db = d1();
    const t0 = 1_800_000_000_001;
    expect(GLOBAL_MAX).toBe(500);
    expect(DAY_MS).toBe(86_400_000);
    // Each client sends fewer than CLIENT_MAX, so only the global cap can stop them.
    for (let i = 0; i < GLOBAL_MAX; i++)
      expect((await logError(db, good, `k${i}`, t0 + i)).status).toBe(204);
    const r = await logError(db, good, "fresh", t0 + GLOBAL_MAX);
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "slow down" });
    expect(db.raw.query("select count(*) as n from error_log").get().n).toBe(GLOBAL_MAX);
    // The first report leaves the 24 hours window exactly at t0 + DAY_MS: one slot opens.
    expect((await logError(db, good, "fresh", t0 + DAY_MS - 1)).status).toBe(429);
    expect((await logError(db, good, "fresh", t0 + DAY_MS)).status).toBe(204);
    expect((await logError(db, good, "fresh2", t0 + DAY_MS + 1)).status).toBe(204);
    expect((await logError(db, good, "fresh3", t0 + DAY_MS + 1)).status).toBe(429);
  });
  test("stores reports and rate-limits each client", async () => {
    const db = d1();
    const t0 = 1_800_000_000_001;
    for (let i = 0; i < CLIENT_MAX; i++)
      expect((await logError(db, good, "c1", t0 + i)).status).toBe(204);
    expect((await logError(db, good, "c1", t0 + CLIENT_MAX)).status).toBe(429);
    expect((await logError(db, good, "c2", t0 + CLIENT_MAX)).status).toBe(204);
    expect(
      (await logError(db, good, "c1", t0 + WINDOW_MS + CLIENT_MAX)).status,
    ).toBe(204);
    const row = db.raw
      .query("select * from error_log where client = ? limit 1")
      .get("c2");
    expect(row).toMatchObject({
      kind: "error",
      message: "boom",
      stack: "at x",
      route: "journal",
      ua: "Safari mobile",
      client: "c2",
    });
  });
  test("each report drops the old rows", async () => {
    const db = d1();
    const old = 1_000_000_000_000;
    await logError(db, good, "c1", old + 1);
    const now = old + KEEP_MS + 50 * 1000 + 7;
    await logError(db, good, "c2", now);
    expect(
      db.raw
        .query("select client from error_log")
        .all()
        .map((r) => r.client),
    ).toEqual(["c2"]);
    await logError(db, good, "c3", now + 1);
    expect(db.raw.query("select count(*) as n from error_log").get().n).toBe(2);
  });
});
