// The account on this phone: sign-in and sign-out, and the sync of the lists while the user is signed in.
import { useEffect, useRef, useState } from 'preact/hooks';
import { installErrorLog } from '../errlog.js';
import { createSyncScheduler } from '../sync-scheduler.js';
import { cleanUpload, uploadMode, sinceFor, boundedBody, changedBody, parts, shadowDiff, afterSync } from '../upload.js';
import { acc, idle, media, store } from './services.js';

// Page errors and failed saves go to our own log (/api/errors): no names, photos or emails.
const reportErr = installErrorLog(process.env.BUILD_ID);

// onDefaults: new defaults came from the other phone.
export function useAccount({ data, cur, setToast, setUi, routeRef, readRoute, onDefaults, backup }) {
  const [acct, setAcctState] = useState(() => store.loadAccount());
  const [syncState, setSyncState] = useState({ busy: false, last: cur.current.meta.last, error: false });
  // True after a sync completed in this session. Until then the photo backup removes nothing.
  const synced = useRef(false);
  const setAcct = (a) => {
    setAcctState(a);
    store.saveAccount(a);
  };
  // The session ended on the server.
  function signedOut() {
    setAcct(null);
    synced.current = false;
    setSyncState({ busy: false, last: 0, error: false });
    setToast({ text: 'You are signed out. New colors stay on this phone.', action: { label: 'Sign in', run: () => signIn() }, ms: 8000 });
  }

  // Sync (only when signed in and sync is on): send the items, merge the answer, keep the newest copy of each.
  async function syncNow() {
    if (!store.loadAccount() || !cur.current.profile.syncOn) return true;
    setSyncState((x) => ({ ...x, busy: true }));
    try {
      const full = data.body();
      const sent = data.changed();
      // Bounded upload (src/upload.js): shadow until 500 compared syncs with 0 differences.
      const acctId = (store.loadAccount() || {}).id || '';
      const up = cleanUpload(store.loadUi().upload);
      const since = sinceFor(up, acctId);
      const mode = uploadMode(up);
      const start = Date.now();
      const { pushPull } = await acc();
      let res = null;
      let refused = 0;
      for (const part of parts(mode === 'bounded' && synced.current ? boundedBody(full, since, sent) : full)) {
        res = await pushPull(part); // each answer has every item of the account
        if (res.signedOut) {
          signedOut();
          return true;
        }
        refused += res.refused || 0;
      }
      const before = cur.current.settings;
      const { healed } = data.applyAnswer(res, sent);
      // New defaults from the other phone: never on a recipe card that is open.
      if (cur.current.settings !== before && routeRef.current.name !== 'recipe') onDefaults();
      if (healed) later();
      else if (refused) reportErr('error', { message: `sync: the server refused ${refused} items` });
      setSyncState({ busy: false, last: cur.current.meta.last, error: false });
      const compared = mode === 'shadow' && since > 0;
      const diff = compared ? shadowDiff(full, since, res, sent) : 0;
      if (diff) reportErr('error', { message: `shadow: the bounded upload would leave out ${diff} items that the server does not have` });
      const nextUp = afterSync(up, acctId, start, diff, compared);
      if (mode === 'shadow' && uploadMode(nextUp) === 'bounded') reportErr('error', { message: `shadow: ${nextUp.n} syncs with 0 differences, bounded upload on` });
      setUi({ ...store.loadUi(), upload: nextUp });
      if (!synced.current && cur.current.profile.syncOn) {
        synced.current = true;
        if (!cur.current.profile.backupOff) backup.later(); // removals wait for this first sync
      }
      return true;
    } catch (e) {
      setSyncState((x) => ({ ...x, busy: false, error: e.status ? 'busy' : 'offline' }));
      return false;
    }
  }
  // Sync runs by itself (src/sync-scheduler.js): after a local change, on focus and coming into view,
  // every 30 s while visible, with backoff after errors. Applying a pulled result does not call later().
  const sched = useRef(null);
  if (!sched.current)
    sched.current = createSyncScheduler({
      run: () => syncNow(),
      enabled: () => !!store.loadAccount() && cur.current.profile.syncOn,
      visible: () => document.visibilityState === 'visible',
    });
  function later() {
    if (!cur.current.profile.syncOn) synced.current = false; // the next sync starts the backup again
    sched.current.change();
  }

  // After the sign-in redirect (/?signedin=1), on start when this phone is signed in, and when back online.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const clean = (hash) => history.replaceState(null, '', '/' + hash);
    if (q.has('autherror')) {
      clean('#/profile');
      readRoute();
      // unable_to_create_user: the server has no room for this account (server/allow.js).
      const refused = q.get('error') === 'unable_to_create_user';
      setToast({ text: refused ? 'This Google account cannot sign in here. The app still works on this phone without an account.' : 'Sign-in did not finish. Try again.', fail: true });
    }
    if (q.has('signedin') || store.loadAccount()) {
      const fresh = q.has('signedin');
      if (fresh) {
        clean('#/profile');
        readRoute();
      }
      acc()
        .then((a) => a.getSession())
        .then((u) => {
          if (!u && !store.loadAccount()) return setToast({ text: 'Sign-in did not finish. Try again.', fail: true });
          if (!u) return signedOut();
          setAcct({ signedIn: true, ...u });
          data.newOwner();
          if (fresh) setToast({ text: `Signed in as ${u.name || u.email}. Syncing your shelf and journal.` });
          sched.current.wake();
          backup.check();
        })
        .catch(() => sched.current.wake()); // no clear answer: the user stays signed in, and the sync tries again
    }
    const wake = () => {
      data.absorb();
      sched.current.wake();
    };
    const vis = () => (document.visibilityState === 'visible' ? wake() : sched.current.hide());
    // A second tab wrote: show its changes here.
    const other = (e) => e.key === 'yd.v1.rev' && data.absorb();
    // Leaving the page: a change that is not sent yet goes out with a keepalive request.
    const leave = () => {
      if (!sched.current.pending() || !store.loadAccount() || !cur.current.profile.syncOn) return;
      const body = changedBody(data.body(), data.changed());
      acc().then((a) => a.flush(body)).catch(() => {});
    };
    addEventListener('online', wake);
    addEventListener('focus', wake);
    addEventListener('pagehide', leave);
    addEventListener('storage', other);
    document.addEventListener('visibilitychange', vis);
    // Photos and crops that no saved color uses any more (undo is over once the app restarts).
    idle(() => media.gc(cur.current.journal, cur.current.yarn.filter((y) => y.photo).map((y) => y.id), cur.current.batches).catch(() => {}));
    return () => {
      removeEventListener('online', wake);
      removeEventListener('focus', wake);
      removeEventListener('pagehide', leave);
      removeEventListener('storage', other);
      document.removeEventListener('visibilitychange', vis);
      sched.current.stop();
    };
  }, []);

  async function signOut() {
    await syncNow();
    await acc().then((a) => a.signOut()).catch(() => {});
    setAcct(null);
    synced.current = false;
    backup.reset();
    setToast({ text: 'Signed out. Your shelf and journal stay on this phone.' });
  }
  async function deleteData() {
    const r = await acc().then((a) => a.deleteAccount()).catch(() => 'error');
    if (r === 'ok') {
      setAcct(null);
      data.forget();
      synced.current = false;
      backup.reset();
      setToast({ text: 'Account and synced data deleted. This phone keeps its copy.' });
    }
    return r;
  }
  const signIn = () => acc().then((a) => a.signIn()).catch(() => setToast({ text: 'Could not reach sign-in. Are you online?', fail: true }));
  return { acct, syncState, syncNow, later, synced: () => synced.current, signIn, signOut, deleteData };
}
