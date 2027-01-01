// The photo backup: it runs after a sync and after a new photo, and only while sync is on. The user can turn it off, and the user can delete the server copies.
import { useRef, useState } from 'preact/hooks';
import { wipeText } from '../profile.js';
import { backupApi, media, runBackup, store } from './services.js';

const NONE = { available: false, busy: false, last: 0 }; // busy: a run is on its way. wiping: the server copies go away now.
const AWAY = 'Could not reach the backup. Try again when online.';

// canRemove: false until a sync completed in this session. Until then the backup removes nothing.
export function useBackup({ cur, setProfile, setToast, syncNow, canRemove }) {
  const [backup, setBackup] = useState(NONE);
  const backupTimer = useRef(0);
  const runs = useRef(new Set()); // the runs that are on their way
  // Without sync the server does not have the colors of this phone, and the next phone would remove their photos.
  const off = () => cur.current.profile.backupOff || !cur.current.profile.syncOn;
  // Photo backup: on by default when signed in, until the user turns it off. Hidden when the server has none.
  async function check() {
    const r = await backupApi.list().catch(() => null);
    setBackup((b) => ({ ...b, available: !!r, bytes: r ? r.bytes || 0 : b.bytes, limit: r ? r.limit || 0 : b.limit }));
    if (r) now();
  }
  async function now() {
    if (!store.loadAccount() || off()) return;
    setBackup((b) => ({ ...b, busy: true }));
    const stop = () => !!off();
    // Before a removal: the lists after a new sync, so the photos of the other phone stay.
    const fresh = async () => (cur.current.profile.syncOn && (await syncNow()) && store.loadAccount() ? cur.current : null);
    const run = runBackup(backupApi, media, cur.current.journal, { canRemove: canRemove(), batches: cur.current.batches, stop, fresh }).catch(() => ({ ok: false }));
    runs.current.add(run);
    const r = await run;
    runs.current.delete(run);
    setBackup((b) => ({
      ...b,
      busy: runs.current.size > 0,
      available: r.reason !== 'unavailable',
      last: r.ok ? Date.now() : b.last,
      failed: r.ok ? r.failed : b.failed,
      bytes: r.ok ? r.bytes : b.bytes,
      limit: r.ok ? r.limit : b.limit,
    }));
    return r;
  }
  function later() {
    clearTimeout(backupTimer.current);
    backupTimer.current = setTimeout(now, 4000);
  }
  async function setOn(on) {
    if (on) {
      setProfile({ ...cur.current.profile, backupOff: false });
      const r = await now();
      if (cur.current.profile.backupOff) return; // the user turned it off again during the run
      const done = r && r.ok && !r.failed;
      setToast({ text: `Photo backup is on. ${done ? 'Your photos now also live in your private backup.' : !cur.current.profile.syncOn ? 'It starts when sync is on.' : 'Some photos are not in it yet. The app tries again later.'}` });
    } else {
      // Off sends nothing more and deletes nothing: the backup can have photos that no phone has now.
      setProfile({ ...cur.current.profile, backupOff: true });
      setToast({ text: 'Photo backup is off. The photos that are in it stay there.' });
    }
  }
  // The question before the delete, or '' when there is nothing to delete.
  async function askWipe() {
    const r = await backupApi.left(media).catch(() => null);
    if (r && r.files) return wipeText(r.only);
    setToast(r ? { text: 'There are no photos in your private backup.' } : { text: AWAY, fail: true });
    return '';
  }
  // The server copies go away. The answer: '', or what went wrong.
  async function wipe() {
    setProfile({ ...cur.current.profile, backupOff: true }); // or a run during or after the delete sends them again
    setBackup((b) => ({ ...b, wiping: true }));
    const ok = await backupApi.wipe([...runs.current]).catch(() => false);
    setBackup((b) => ({ ...b, wiping: false, bytes: ok ? 0 : b.bytes }));
    if (!ok) return AWAY;
    setToast({ text: 'The photos in your private backup are deleted.' });
    return '';
  }
  return { state: backup, check, later, setOn, askWipe, wipe, reset: () => setBackup(NONE) };
}
