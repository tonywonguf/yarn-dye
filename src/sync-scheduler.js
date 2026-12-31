// When to sync, so it happens by itself: soon after a local change, when the app comes back
// into view or gets focus, every POLL_MS while it is visible, and with backoff after an error.
// One sync runs at a time; a request during a run queues at most one more run.
// A pulled result that is applied does not call change(), so a pull never starts a push.

export const PUSH_DELAY = 1500; // ms after a local change (several quick changes make one push)
export const POLL_MS = 30000; // ms between pulls while the page is visible
export const BACKOFF = [5000, 15000, 60000, 120000]; // ms before each retry after an error; the last repeats

export function createSyncScheduler({
  run,
  enabled,
  visible,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  now = () => Date.now(),
}) {
  let timer = null;
  let due = Infinity;
  let running = false;
  let queued = false;
  let dirty = false; // a local change that is not sent yet
  let errors = 0;
  let stopped = false;

  function schedule(ms) {
    if (stopped || !enabled()) return;
    const at = now() + ms;
    if (timer !== null && due <= at) return; // an earlier run is already planned
    if (timer !== null) clearTimer(timer);
    due = at;
    timer = setTimer(fire, ms);
  }
  function cancel() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    due = Infinity;
  }
  function fire() {
    timer = null;
    due = Infinity;
    start();
  }
  async function start() {
    if (stopped || !enabled()) return;
    if (running) {
      queued = true;
      return;
    }
    cancel();
    running = true;
    const sent = dirty;
    dirty = false;
    let ok = false;
    try {
      ok = (await run()) !== false;
    } catch {
      ok = false;
    }
    running = false;
    if (!ok) {
      dirty = dirty || sent;
      errors += 1;
      queued = false;
      schedule(BACKOFF[Math.min(errors, BACKOFF.length) - 1]);
      return;
    }
    errors = 0;
    if (queued) {
      queued = false;
      return start();
    }
    if (dirty) schedule(PUSH_DELAY);
    else if (visible()) schedule(POLL_MS);
  }

  return {
    // A local change: push soon. Several quick changes make one push.
    change() {
      dirty = true;
      if (running) queued = true;
      else if (!errors || timer === null) schedule(PUSH_DELAY);
    },
    // Came into view, got focus, came online, signed in: pull now (unless in a backoff wait).
    wake() {
      if (!visible()) return;
      if (errors && timer !== null) return;
      start();
    },
    // Went out of view: send what is not sent yet, then stop polling.
    hide() {
      if (dirty) return start();
      cancel();
    },
    // For the pagehide beacon: is there a change that is not sent yet?
    pending: () => dirty,
    stop() {
      stopped = true;
      cancel();
    },
    state: () => ({ running, queued, dirty, errors, due }),
  };
}
