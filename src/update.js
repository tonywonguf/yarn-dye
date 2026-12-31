// A new version of the app. The service worker puts it in the cache behind the page, and the
// page of the old version stays until something loads it again. The page does that itself, but only at a safe moment:
// the user opened the app or came back to it just now, did not touch the screen yet, and nothing of theirs is only in memory.

const FRESH_MS = 5000; // later than this, a new page under their eyes is a surprise
const WAITS = 30; // a part that did not load waits 3 s for the checks that run, and then the message comes
const AGAIN_MS = 60000; // the same version is not loaded two times in this time, so no fault can make a loop
const PHOTO_MS = 3600000; // a photo of the camera screen stops the update for this time on the other screens

// The screens that keep nothing of theirs only in memory. The recipe card and the forms are not here, and a new screen
// is not here until somebody examined it.
const CALM = ['camera', 'journal', 'color', 'shelf', 'profile', 'guide'];
export const calm = (route) => CALM.includes(route.name);

// The version in the text of an index.html: '' for a build from before this change, null when it is not our page
// (the sign-in page of a hotel network, an error page).
export function versionOf(html) {
  if (!/<div id="app">/.test(html)) return null;
  return (/<meta name="version" content="(\w+)">/.exec(html) || ['', ''])[1];
}

// Jobs that a new page would cut: a photo that goes into the store, an export, an import.
const jobs = new Set();
export function track(job) {
  jobs.add(job);
  const end = () => jobs.delete(job);
  job.then(end, end);
  return job;
}
// Parts that keep something only in memory say so here: the camera, the yarn form.
const holds = new Set();
export function holdWhen(fn) {
  holds.add(fn);
  return () => holds.delete(fn);
}
// The photo of the camera screen is only in memory. It is safe while the screen shows it, and for a time after that.
export const photoHeld = ({ canvas, open, left }, now = Date.now()) => !!canvas && (open || now - left < PHOTO_MS);
export const held = () => jobs.size > 0 || [...holds].some((fn) => fn());

// A field that stops the update: the user is in it, or it has text that is not saved. A field with `data-saved` saves by
// itself (src/ui/text-fields.jsx). The text of a closed sheet is not theirs any more: the sheet starts again when it opens.
export const unsaved = (f, active) => f === active || (f.value !== '' && !f.closest('dialog, [data-saved]'));
// The file chooser of the phone. The page can be in front again before the file comes, so it holds until the browser says
// that it closed. An older browser says nothing when the user cancels. Then a touch of the page shows it, because no touch
// comes to a page under an open chooser. SAME_MS: a double tap on the button is not such a touch.
const SAME_MS = 1000;
export function createChooser(now = () => Date.now()) {
  let at = null;
  return {
    open: () => (at = now()),
    close: () => (at = null),
    touch: () => at !== null && now() - at > SAME_MS && (at = null),
    on: () => at !== null,
  };
}

// version: of this page. next(): the version that a reload gives, or null. ask(): a promise for one check with the
// server. busy(): something of theirs would go away. tried: { get, set } keeps { v, at } over the reload. set gives false
// when the browser does not keep it.
// In WebKit, a page that goes away while a check runs stops all later checks, also those of the browser. So the page
// does not load again while a check runs, and it does not ask when it goes away.
export function createUpdater({ version, next, ask, load, busy, tried, now = () => Date.now(), pause = () => new Promise((r) => setTimeout(r, 100)) }) {
  let since = -Infinity; // the last time that the app opened or came to the front
  let hand = false; // the user touched the screen since then
  let checks = 0; // the checks that run
  let left = -Infinity; // the last time that the page loaded again. It goes away then. After a minute, that load failed.
  const gone = () => now() - left < AGAIN_MS;
  const free = () => !gone() && checks === 0 && !hand && now() - since <= FRESH_MS && !busy();
  // Loads the version v, when it is another one.
  function take(v) {
    if (v === null || v === version) return false;
    const last = tried.get();
    if (last && last.v === v && now() - last.at < AGAIN_MS) return false;
    if (!tried.set({ v, at: now() })) return false; // no guard against a loop, so no reload
    left = now();
    load();
    return true;
  }
  async function look() {
    if (!free()) return false;
    const v = await next();
    return free() && take(v);
  }
  // One check with the server. An error is no problem: offline, for example.
  async function check(job) {
    if (gone()) return false;
    checks++;
    try {
      await job();
    } catch {}
    checks--;
    return look();
  }
  return {
    // The app opened, or it is in front again. The version in the cache comes first, because it is there at once.
    async front() {
      since = now();
      hand = false;
      return (await look()) || check(ask);
    },
    // The user used the screen.
    touch() {
      hand = true;
    },
    // A new service worker took over.
    look,
    check,
    // A part of the app did not load. When there is another version, the files of this one can be gone, so the page
    // loads that version. newest(): the version that is there now, or null. holds(): something of theirs would go away.
    async mend(newest, holds) {
      const can = () => !gone() && checks === 0 && !holds();
      for (let i = 0; i < WAITS && checks > 0; i++) await pause();
      if (!can()) return false;
      const v = await newest();
      return can() && take(v);
    },
  };
}
