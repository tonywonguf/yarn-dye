import { describe, expect, test } from "bun:test";
import {
  BACKOFF,
  POLL_MS,
  PUSH_DELAY,
  createSyncScheduler,
} from "../src/sync-scheduler.js";

// A fake clock: timers run only when the test moves the time forward.
function clock() {
  let t = 0;
  let id = 0;
  const timers = new Map();
  return {
    now: () => t,
    setTimer(fn, ms) {
      timers.set(++id, { fn, at: t + ms });
      return id;
    },
    clearTimer(i) {
      timers.delete(i);
    },
    pending: () =>
      [...timers.values()].map((x) => x.at - t).sort((a, b) => a - b),
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
        await flush();
      }
      t = end;
      await flush();
    },
  };
}
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup({
  results = [],
  visible = true,
  enabled = true,
  hold = false,
} = {}) {
  const c = clock();
  const env = { visible, enabled, calls: 0, release: [] };
  const run = () => {
    env.calls += 1;
    const r = results.length ? results.shift() : true;
    if (r instanceof Error) return Promise.reject(r);
    if (hold) return new Promise((res) => env.release.push(() => res(r)));
    return Promise.resolve(r);
  };
  const s = createSyncScheduler({
    run,
    enabled: () => env.enabled,
    visible: () => env.visible,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
    now: c.now,
  });
  return { c, env, s };
}

describe("sync scheduler", () => {
  test("the numbers: push after 1.5 s, poll every 30 s, backoff 5 s, 15 s, 60 s, then 2 min", () => {
    expect(PUSH_DELAY).toBe(1500);
    expect(POLL_MS).toBe(30000);
    expect(BACKOFF).toEqual([5000, 15000, 60000, 120000]);
  });

  test("focus or visibility (wake) pulls at once, then polls every 30 s while visible", async () => {
    const { c, env, s } = setup();
    s.wake();
    await flush();
    expect(env.calls).toBe(1);
    expect(c.pending()).toEqual([POLL_MS]);
    await c.advance(POLL_MS - 1);
    expect(env.calls).toBe(1);
    await c.advance(1);
    expect(env.calls).toBe(2);
    await c.advance(POLL_MS * 3);
    expect(env.calls).toBe(5);
  });

  test("wake does nothing while hidden or with sync off", async () => {
    const a = setup({ visible: false });
    a.s.wake();
    await flush();
    expect(a.env.calls).toBe(0);
    const b = setup({ enabled: false });
    b.s.wake();
    b.s.change();
    await b.c.advance(POLL_MS * 2);
    expect(b.env.calls).toBe(0);
    expect(b.c.pending()).toEqual([]);
  });

  test("hidden: polling stops; a successful sync while hidden plans no poll", async () => {
    const { c, env, s } = setup();
    s.wake();
    await flush();
    env.visible = false;
    s.hide();
    expect(c.pending()).toEqual([]);
    await c.advance(POLL_MS * 4);
    expect(env.calls).toBe(1);
    // A change while hidden is still pushed, and after it no poll is planned.
    s.change();
    await c.advance(PUSH_DELAY);
    expect(env.calls).toBe(2);
    expect(c.pending()).toEqual([]);
  });

  test("hide sends a change that is not sent yet at once", async () => {
    const { env, s } = setup();
    s.change();
    expect(s.pending()).toBe(true);
    env.visible = false;
    await s.hide();
    expect(env.calls).toBe(1);
    expect(s.pending()).toBe(false);
  });

  test("several quick changes make one push after 1.5 s; a change does not delay an earlier run", async () => {
    const { c, env, s } = setup();
    s.change();
    await c.advance(1000);
    s.change();
    await c.advance(499);
    expect(env.calls).toBe(0);
    await c.advance(1);
    expect(env.calls).toBe(1);
    expect(s.pending()).toBe(false);
    // A poll is planned in 30 s; a change moves the next run nearer, never further.
    expect(c.pending()).toEqual([POLL_MS]);
    s.change();
    expect(c.pending()).toEqual([PUSH_DELAY]);
  });

  test("backoff after errors: 5 s, 15 s, 60 s, 2 min, 2 min; a success resets it", async () => {
    const boom = new Error("offline");
    const { c, env, s } = setup({
      results: [false, boom, false, false, false, true, false],
    });
    s.wake();
    await flush();
    const waits = [];
    for (let i = 0; i < 5; i++) {
      waits.push(c.pending()[0]);
      await c.advance(c.pending()[0]);
    }
    expect(waits).toEqual([5000, 15000, 60000, 120000, 120000]);
    expect(env.calls).toBe(6);
    expect(s.state().errors).toBe(0);
    expect(c.pending()).toEqual([POLL_MS]);
    await c.advance(POLL_MS);
    expect(s.state().errors).toBe(1);
    expect(c.pending()).toEqual([5000]);
  });

  test("during a backoff wait, focus and changes do not hammer the server", async () => {
    const { c, env, s } = setup({ results: [false, false] });
    s.wake();
    await flush();
    expect(c.pending()).toEqual([5000]);
    s.wake();
    s.change();
    await flush();
    expect(env.calls).toBe(1);
    expect(c.pending()).toEqual([5000]);
    await c.advance(5000);
    expect(env.calls).toBe(2);
    expect(c.pending()).toEqual([15000]);
  });

  test("a failed push keeps the change marked as not sent", async () => {
    const { c, s } = setup({ results: [false, true] });
    s.change();
    await c.advance(PUSH_DELAY);
    expect(s.pending()).toBe(true);
    await c.advance(5000);
    expect(s.pending()).toBe(false);
  });

  test("coalescing: one run in flight, at most one queued, however many requests come", async () => {
    const { c, env, s } = setup({ hold: true });
    s.wake();
    await flush();
    expect(env.calls).toBe(1);
    s.wake();
    s.wake();
    s.change();
    s.change();
    await c.advance(POLL_MS * 2);
    expect(env.calls).toBe(1);
    expect(s.state().queued).toBe(true);
    env.release.shift()();
    await flush();
    expect(env.calls).toBe(2); // the queued run, with the change
    expect(s.state().queued).toBe(false);
    env.release.shift()();
    await flush();
    expect(env.calls).toBe(2);
    expect(s.state().running).toBe(false);
    expect(c.pending()).toEqual([POLL_MS]);
  });

  test("a change during a run that then fails is not lost", async () => {
    const { c, env, s } = setup({ hold: true, results: [false, true] });
    s.wake();
    await flush();
    s.change();
    env.release.shift()();
    await flush();
    expect(s.pending()).toBe(true);
    expect(s.state().queued).toBe(false);
    expect(c.pending()).toEqual([5000]);
  });

  test("no loop: a pull that applies data does not start a push; only change() does", async () => {
    // The run applies a pulled result; the app does not call change() for that, so after it
    // only the 30 s poll is planned, not a push.
    const { c, env, s } = setup();
    s.wake();
    await flush();
    expect(s.pending()).toBe(false);
    expect(c.pending()).toEqual([POLL_MS]);
    await c.advance(PUSH_DELAY * 4);
    expect(env.calls).toBe(1);
  });

  test("stop cancels the timer and ignores later requests", async () => {
    const { c, env, s } = setup();
    s.wake();
    await flush();
    s.stop();
    expect(c.pending()).toEqual([]);
    s.wake();
    s.change();
    await c.advance(POLL_MS * 2);
    expect(env.calls).toBe(1);
  });

  test("sync turned off while a timer waits: the timer fires but nothing runs", async () => {
    const { c, env, s } = setup();
    s.change();
    env.enabled = false;
    await c.advance(PUSH_DELAY);
    expect(env.calls).toBe(0);
  });

  test("uses the real timers by default", () => {
    const s = createSyncScheduler({
      run: () => true,
      enabled: () => true,
      visible: () => true,
    });
    s.change();
    expect(s.state().due).toBeGreaterThan(Date.now());
    s.stop();
  });

  test('mutation gaps: fresh state, sync off plans no timer, wake while a poll waits, wake during a run', async () => {
    const a = setup();
    expect(a.s.pending()).toBe(false);
    const off = setup({ enabled: false });
    off.s.change();
    expect(off.c.pending()).toEqual([]);
    // A poll waits 30 s; focus pulls at once anyway (no error, so no backoff wait).
    a.s.wake();
    await flush();
    expect(a.c.pending()).toEqual([POLL_MS]);
    a.s.wake();
    await flush();
    expect(a.env.calls).toBe(2);
    // Only a wake during a run queues one more run.
    const h = setup({ hold: true });
    h.s.wake();
    await flush();
    h.s.wake();
    expect(h.s.state().queued).toBe(true);
    h.env.release.shift()();
    await flush();
    expect(h.env.calls).toBe(2);
  });
});
