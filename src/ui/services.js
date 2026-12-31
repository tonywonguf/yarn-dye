// The stores and services of the app. The big ones load with their first use.
import { createKeeper, roomText } from '../keep.js';
import { createStore, saveFailed } from '../store.js';
import { holdWhen, track } from '../update.js';

export const store = createStore();
// The photo store (IndexedDB) loads with its first use; calls before that wait for it.
let mediaP = null;
const realMedia = () =>
  (mediaP ||= import('../media.js').then(
    (m) => m.createMedia(m.idbAdapter()),
    (e) => {
      mediaP = null; // the next use tries again
      throw e;
    },
  ));
export const media = {
  putPhoto: (b) => track(realMedia().then((m) => m.putPhoto(b))),
  putCrop: (...a) => track(realMedia().then((m) => m.putCrop(...a))),
  putBatchPhoto: (b) => track(realMedia().then((m) => m.putBatchPhoto(b))),
  putBatchCrop: (...a) => track(realMedia().then((m) => m.putBatchCrop(...a))),
  get: (k) => realMedia().then((m) => m.get(k)),
  put: (k, b) => track(realMedia().then((m) => m.put(k, b))),
  keys: () => realMedia().then((m) => m.keys()),
  gc: (...a) => realMedia().then((m) => m.gc(...a)),
  usage: () => realMedia().then((m) => m.usage()),
  onChange(fn) {
    let off = null;
    let gone = false;
    realMedia().then((m) => gone || (off = m.onChange(fn)), () => {});
    return () => {
      gone = true;
      off && off();
    };
  },
};
// Sign-in, sync transport and photo backup load only when used (signed out, they never load).
export const acc = () => import('../account.js');
const cap = () => import('../capture.js');
export const ops = () => import('./ops.js');
let backupApiP = null;
const backupMod = () => import('../backup-client.js');
export const backupApi = {
  list: () => backupMod().then((m) => (backupApiP ||= m.httpApi()).list()),
  left: (photos) => backupMod().then((m) => m.leftBehind((backupApiP ||= m.httpApi()), photos)),
  wipe: (runs) => backupMod().then((m) => m.wipeAll((backupApiP ||= m.httpApi()), runs)),
};
export const runBackup = (api, ...rest) => backupMod().then((m) => m.runBackup((backupApiP ||= m.httpApi()), ...rest));
// A photo that is not stored: the error log gets the cause and the free space (never more than 1 second later).
async function logPhoto(what, e, tries) {
  const free = navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(() => null) : null;
  saveFailed(what, e, `try ${tries}`, roomText(await Promise.race([free, new Promise((r) => setTimeout(r, 1000))])));
}
// The photos of new colors, batches and yarn. What the phone does not store waits here in memory (src/keep.js).
export const photos = createKeeper({ media, capture: cap, log: logPhoto });
// A new version of the app waits for them: they are nowhere else.
holdWhen(photos.any);

export const idle = (f) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));
// The parts that a save, a sync and the export need. An update can take their files away while this page is open.
export const loadServices = () => [realMedia, cap, ops, acc, backupMod].forEach((f) => f().catch(() => {}));
