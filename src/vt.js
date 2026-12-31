// Screen changes as a same-document view transition (modern web guides: same-document-transitions).
// Without the API, with reduced motion or on a hidden page, the update runs at once.
let running = Promise.resolve();
export const transition = (update, how) => (running = start(update, how));
function start(update, { doc = globalThis.document, reduce = false } = {}) {
  if (reduce || !doc || typeof doc.startViewTransition !== 'function' || doc.visibilityState === 'hidden') {
    return Promise.resolve().then(update);
  }
  const t = doc.startViewTransition(update);
  // A skipped or failed transition still ran the update (or threw it); the screen is right either way.
  // A skip also rejects ready and updateCallbackDone ("Transition was skipped"). Without a handler, that
  // rejection reached the error log on each quick second screen change.
  if (t.ready && t.ready.catch) t.ready.catch(() => {});
  if (t.updateCallbackDone && t.updateCallbackDone.catch) t.updateCallbackDone.catch(() => {});
  return t.finished.catch(() => {});
}

// The end of a screen change that go() started just now: the new address (or none in 1 second), then its transition.
export async function screenChange(win = globalThis) {
  await new Promise((done) => {
    win.addEventListener('hashchange', done, { once: true });
    setTimeout(done, 1000);
  });
  await running;
}

// View transitions do not move focus. After a change from the nav (or from nowhere),
// focus goes to the new screen heading. Focus in a form or a sheet stays where it is.
export function wantsHeadingFocus(active, body) {
  if (!active || active === body) return true;
  return !!(active.closest && active.closest('.nav'));
}
