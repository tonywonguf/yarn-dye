// A small IndexedDB for the tests of src/media.js, with the faults of a real one.
//   idb.next = [fault, ...]   the fault of each next job: 'closed', 'abort', 'abort-null', 'blob', 'full', 'silent', or null
//   idb.openFault             'throws', 'error' or 'silent' for each open
//   idb.opens, idb.closed     the number of connections made and closed
const err = (name) => new DOMException(name, name);
export function fakeIdb() {
  const files = new Map();
  const idb = { files, next: [], openFault: null, opens: 0, closed: 0, dbs: [], stores: [] };
  const later = (fn) => setTimeout(fn, 0);
  idb.open = (name, version) => {
    idb.opens += 1;
    idb.name = `${name} ${version}`;
    if (idb.openFault === 'throws') throw err('SecurityError');
    const r = {};
    if (idb.openFault === 'error') r.error = err('UnknownError');
    if (idb.openFault !== 'silent')
      later(() => {
        if (r.error) return r.onerror();
        r.result = connection();
        if (!idb.stores.length) r.onupgradeneeded();
        r.onsuccess();
      });
    return r;
  };
  function connection() {
    let open = true;
    const db = {
      createObjectStore: (n) => idb.stores.push(n),
      close() {
        if (open) idb.closed += 1;
        open = false;
      },
      transaction(store, mode) {
        const fault = idb.next.shift() || null;
        if (fault === 'closed') open = false;
        if (!open) throw err('InvalidStateError');
        if (!idb.stores.includes(store)) throw err('NotFoundError');
        const tx = { mode, error: null };
        const job = (run) => {
          const req = {};
          if (fault === 'silent') return req;
          later(() => {
            if (fault === 'abort') tx.error = err('AbortError');
            if (fault === 'abort-req') req.error = err('UnknownError');
            if (fault === 'full') tx.error = err('QuotaExceededError');
            if (fault && fault !== 'blob') return tx.onabort();
            req.result = run();
            tx.oncomplete();
          });
          return req;
        };
        tx.objectStore = () => ({
          get: (k) => job(() => files.get(k)),
          getKey: (k) => job(() => (files.has(k) ? k : undefined)),
          getAllKeys: () => job(() => [...files.keys()]),
          delete: (k) => job(() => void files.delete(k)),
          put(v, k) {
            if (mode !== 'readwrite') throw err('ReadOnlyError');
            if (fault === 'blob' && v.blob) throw err('DataCloneError');
            return job(() => (files.set(k, v), k));
          },
        });
        return tx;
      },
    };
    idb.dbs.push(db);
    return db;
  }
  return idb;
}
