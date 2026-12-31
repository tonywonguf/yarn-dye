// Error log: page errors, unhandled rejections and failed saves go to /api/errors.
// A report holds only the message, the first 2 KB of the stack, the route name, the app version
// and the browser family. No photos, no names, no emails, no colors, no ids.

export const STACK_MAX = 2048;
export const MESSAGE_MAX = 300;
// Per page load: at most this many reports, and the same message only once.
export const PAGE_MAX = 5;
// At least this long between two reports from one page.
export const GAP_MS = 2000;

const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi;
const QUERY = /(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g;

// Remove emails and the query or hash of each URL (they can hold names or tokens).
export function scrub(text, max) {
  return String(text ?? "")
    .replace(EMAIL, "[email]")
    .replace(QUERY, "$1")
    .slice(0, max);
}

// Only the route name ("journal", "recipe"), never its parameters.
export function routeName(hash) {
  const m = /^#\/([a-z-]*)/.exec(String(hash || ""));
  return m ? m[1] || "camera" : "camera";
}

export function uaFamily(ua) {
  const s = String(ua || "");
  const mobile = /Mobile|Android|iPhone|iPad/.test(s);
  const name = /Edg\//.test(s)
    ? "Edge"
    : /Firefox\//.test(s)
      ? "Firefox"
      : /CriOS|Chrome\//.test(s)
        ? "Chrome"
        : /Safari\//.test(s)
          ? "Safari"
          : "Other";
  return `${name}${mobile ? " mobile" : ""}`;
}

export function makeReport(kind, err, { hash, version, ua }) {
  const e = err && typeof err === "object" ? err : { message: String(err) };
  return {
    kind: ["error", "rejection", "save"].includes(kind) ? kind : "error",
    message: scrub(e.message || e.reason || "unknown", MESSAGE_MAX),
    stack: scrub(e.stack || "", STACK_MAX),
    route: routeName(hash),
    version: String(version || "").slice(0, 20),
    ua: uaFamily(ua),
  };
}

// The reporter keeps its own limits so a loop of errors cannot flood the server.
export function makeReporter({ send, now = () => Date.now(), env }) {
  const seen = new Set();
  let count = 0;
  let last = -Infinity;
  return function report(kind, err) {
    const r = makeReport(kind, err, env());
    const key = r.kind + "|" + r.message;
    if (count >= PAGE_MAX || seen.has(key) || now() - last < GAP_MS)
      return false;
    seen.add(key);
    count += 1;
    last = now();
    try {
      send(JSON.stringify(r));
    } catch {
      // The log must never break the page.
    }
    return true;
  };
}

// Browser wiring. w is the window (a fake one in tests).
export function installErrorLog(version, w = globalThis) {
  const nav = w.navigator;
  const send = (body) => {
    const blob = new Blob([body], { type: "application/json" });
    if (!(nav.sendBeacon && nav.sendBeacon("/api/errors", blob)))
      w.fetch("/api/errors", {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
        keepalive: true,
      }).catch(() => {});
  };
  const report = makeReporter({
    send,
    env: () => ({ hash: w.location.hash, version, ua: nav.userAgent }),
  });
  w.addEventListener("error", (e) =>
    report("error", e.error || { message: e.message }),
  );
  w.addEventListener("unhandledrejection", (e) => report("rejection", e.reason));
  w.addEventListener("yd:save-failed", (e) =>
    report("save", {
      message:
        "save failed: " + String((e.detail && e.detail.what) || "unknown"),
    }),
  );
  return report;
}
