// One polite live region for the whole page (modern web guides: accessible-error-announcement).
// A message is said once, about 500 ms after the last change, so typing does not spam the reader.
export const LIVE_DELAY = 500;

export function createAnnouncer(node, { delay = LIVE_DELAY, timer = setTimeout, clear = clearTimeout } = {}) {
  let t = 0;
  return (msg) => {
    if (!msg) return false;
    clear(t);
    // Empty first, so the same text twice is read twice.
    node.textContent = '';
    t = timer(() => {
      node.textContent = msg;
    }, delay);
    return true;
  };
}

let shared = null;
// The region is #live in index.html; it exists from page load, as screen readers need.
export function announce(msg, doc = globalThis.document) {
  if (!shared) {
    const n = doc && doc.getElementById('live');
    if (!n) return false;
    shared = createAnnouncer(n);
  }
  return shared(msg);
}
export function resetAnnouncer() {
  shared = null;
}
