// Faults of the photo store (IndexedDB) for the tests, in the real browser. fault(page, name) sets one, fault(page, null) ends it.
//   closed   the connection closes, as iOS does with an app in the background. The next transaction throws.
//   abort1   the browser aborts the next write, one time
//   blob     the browser does not store a Blob ("BlobURLs are not yet supported")
//   full     no more room
//   denied   the store cannot be opened (storage is off, some private windows)
//   hang     the store gives no answer
export const breakPhotos = (page) =>
  page.addInitScript(() => {
    const idb = (window.idbTest = { fault: null, dbs: [] });
    const { open } = IDBFactory.prototype;
    IDBFactory.prototype.open = function (...a) {
      if (idb.fault === 'denied') throw new DOMException('The operation is insecure.', 'SecurityError');
      if (idb.fault === 'hang') return new EventTarget();
      const r = open.apply(this, a);
      r.addEventListener('success', () => {
        idb.dbs.push(r.result);
        if (['denied', 'hang'].includes(idb.fault)) r.result.close(); // the fault came while it opened
      });
      return r;
    };
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (v, k) {
      if (idb.fault === 'full') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      if (idb.fault === 'blob' && v.blob) throw new DOMException('BlobURLs are not yet supported', 'DataCloneError');
      const r = put.call(this, v, k);
      if (idb.fault === 'abort1') {
        idb.fault = null;
        this.transaction.abort();
      }
      return r;
    };
  });

// A fault of the connection also takes the open connection away, so the app meets it at the next use.
export const fault = (page, name) =>
  page.evaluate((f) => {
    window.idbTest.fault = f;
    if (['closed', 'denied', 'hang'].includes(f)) window.idbTest.dbs.splice(0).forEach((d) => d.close());
  }, name);
