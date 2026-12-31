// Counterexamples that TLC found in the TLA+ model of sync (tla/YarnDyeSync.tla, tla/README.md).
// Each test replays one TLC trace on the real code: stamp, toItems, mergeItems and applyItems of
// src/sync.js on the phone, and syncUser of server/sync.js on a D1 database in memory.
// The bugs were real until Stamp() now gives each change a time after the version
// that the phone saw, and the bounded upload also sends the items that changed since the last sync.
import { expect, test, describe, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { stamp, toItems, mergeItems, applyItems } from "../src/sync.js";
import { boundedBody } from "../src/upload.js";
import { syncUser } from "../server/sync.js";

// Minimal D1 API over bun:sqlite, with the real migrations (same as test/server-sync.test.js).
function d1() {
  const db = new Database(":memory:");
  db.exec("pragma foreign_keys = on");
  for (const f of [
    "0001_auth.sql",
    "0002_sync.sql",
    "0003_sync_folders.sql",
    "0004_sync_yarn.sql",
    "0006_sync_kinds.sql",
  ])
    db.exec(
      readFileSync(new URL("../migrations/" + f, import.meta.url), "utf8"),
    );
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => db.query(sql).run(...args),
    all: async () => ({ results: db.query(sql).all(...args) }),
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => db.transaction(() => list.forEach((s) => s.run()))(),
  };
}

const T = 1_800_000_000_000; // real time at the start of each trace
const jar = (id, role) => ({ id, name: id, hex: "#00A3B4", role });
let db;
beforeEach(() => {
  db = d1();
  db.raw
    .query(
      `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values ('u1', 'u1', 'u1@x', 1, 0, 0)`,
    )
    .run();
});

// One phone, as syncNow in src/ui/use-account.js does it for the shelf: a local change is stamped with
// the phone clock (real time + offset). A sync sends the body, and the answer is merged into the
// copy that the phone holds when the answer comes back (c2), not into the copy that it sent.
function phone(offset = 0) {
  const p = { list: [], meta: {}, from: 0, changed: new Set() };
  p.offset = offset; // a test can change it: an NTP step of the phone clock
  p.clock = (real) => real + p.offset;
  p.edit = (next, real) => {
    const old = p.meta;
    p.meta = stamp(p.list, next, p.meta, p.clock(real));
    for (const id in p.meta) if (p.meta[id] !== old[id]) p.changed.add('shelf/' + id);
    p.list = next;
  };
  // Sends the full body (or the bounded body after `since`) and returns the answer of the server.
  p.send = async (real, bounded = false) => {
    const full = toItems(p.list, p.meta);
    const body = bounded ? boundedBody({ shelf: full }, p.from, p.changed).shelf : full;
    const start = p.clock(real);
    const r = await syncUser(db, "u1", { shelf: body }, real);
    expect(r.status).toBe(200);
    return { answer: r.body.shelf, start };
  };
  p.get = ({ answer, start }) => {
    const m = applyItems(mergeItems(toItems(p.list, p.meta), answer), p.list);
    p.list = m.list;
    p.meta = m.meta;
    p.from = start;
  };
  p.sync = async (real, bounded = false) => p.get(await p.send(real, bounded));
  return p;
}
const serverRow = () =>
  db.raw
    .query(
      `select t, deleted, data from sync_item where user_id = 'u1' and id = 'a'`,
    )
    .get();

describe("TLC counterexamples (tla/README.md)", () => {
  // TLC trace asbuilt-samems: edit, sync starts, a second edit in the same ms, the answer comes back.
  // The second edit has the same change time as the first. The server copy wins a full tie, so the
  // phone drops its newest edit, and the edit never reaches the server.
  test(
    "bug 1: an edit in the same ms as the last change time stays on the phone",
    async () => {
      const a = phone();
      a.edit([jar("a", "cyan")], T);
      const inFlight = await a.send(T);
      a.edit([jar("a", "black")], T); // same ms, while the sync is in flight
      a.get(inFlight);
      await a.sync(T + 1);
      expect(a.list[0].role).toBe("black");
      expect(JSON.parse(serverRow().data).role).toBe("black");
    },
  );

  // TLC trace asbuilt-skew: phone B has a clock 60 s ahead. B adds the jar. A syncs, sees it, and
  // changes it 30 s later. A stamps its edit with its own clock, which is lower than the stamp of B.
  // The server answers 200, keeps the older copy of B, and A takes that copy: the edit of A is lost.
  test(
    "bug 2: a phone with a slow clock loses an edit that the server acknowledged",
    async () => {
      const a = phone(0);
      const b = phone(60_000);
      b.edit([jar("a", "cyan")], T);
      await b.sync(T);
      await a.sync(T + 10_000);
      a.edit([jar("a", "black")], T + 30_000);
      await a.sync(T + 30_000);
      expect(JSON.parse(serverRow().data).role).toBe("black");
      expect(a.list[0].role).toBe("black");
    },
  );

  // The same trace with a delete: the delete of A has a lower stamp than the copy of B,
  // so the jar comes back on A after the next sync.
  test(
    "bug 2b: a delete from a phone with a slow clock is undone",
    async () => {
      const a = phone(0);
      const b = phone(60_000);
      b.edit([jar("a", "cyan")], T);
      await b.sync(T);
      await a.sync(T + 10_000);
      a.edit([], T + 30_000);
      await a.sync(T + 30_000);
      expect(serverRow().deleted).toBe(1);
      expect(a.list).toEqual([]);
    },
  );

  // TLC trace bounded: a phone clock is 60 s ahead when a sync starts, so the start time (from) is
  // T + 60 s. While the sync is in flight, NTP sets the clock right, and the user adds a jar with t = T + 1 s.
  // In bounded mode the next sync sends only items with t >= from, so the jar is not sent. It
  // reaches the server only after the app starts again (the first sync of an app start is full).
  // Today the shadow mode counts this as a difference, so the bounded upload is not in use yet.
  test('bug 3: the bounded upload leaves out an edit made after a clock step back', async () => {
    const a = phone(60_000);
    await a.sync(T); // the first sync of the app start: full
    const inFlight = await a.send(T + 500, true);
    a.offset = 0; // NTP step back
    a.edit([jar('a', 'cyan')], T + 1000);
    a.get(inFlight);
    await a.sync(T + 2000, true);
    expect(serverRow()).not.toBeNull();
  });
});
