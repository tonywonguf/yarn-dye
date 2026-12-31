// Typed text that is not saved yet. Safari sends no blur event when a focused
// field goes away, and iOS can close the app in the background, so "save on blur" alone loses text.

// One field. input(text): save `wait` ms after the last key (0: only on flush). flush(): save now, when something
// was typed. `save` is a property, because the target of the save can change between two renders.
export function createDraft(save, { wait = 800, later = (f, ms) => setTimeout(f, ms), cancel = (id) => clearTimeout(id) } = {}) {
  let text = null;
  let timer = null;
  const d = {
    save,
    input(t) {
      text = t;
      cancel(timer);
      if (wait) timer = later(d.flush, wait);
    },
    flush() {
      cancel(timer);
      if (text === null) return;
      const t = text;
      text = null;
      d.save(t);
    },
  };
  return d;
}

// Unsaved forms of this tab: id -> { fields, extra }. The fields also go to sessionStorage, so they survive a
// reload of the tab. `extra` (a new photo) stays in memory only.
export function createDrafts(key, storage = () => sessionStorage) {
  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  let all = null;
  const read = () => {
    if (all) return all;
    all = new Map();
    try {
      const o = JSON.parse(storage().getItem(key));
      if (isObject(o)) for (const id of Object.keys(o)) if (isObject(o[id])) all.set(id, { fields: o[id], extra: undefined });
    } catch {
      /* blocked or damaged: memory only */
    }
    return all;
  };
  const write = () => {
    try {
      if (all.size) storage().setItem(key, JSON.stringify(Object.fromEntries([...all].map(([id, x]) => [id, x.fields]))));
      else storage().removeItem(key);
    } catch {
      /* blocked or full: memory only */
    }
  };
  return {
    get: (id) => read().get(id) || null,
    set(id, fields, extra) {
      read().set(id, { fields, extra });
      write();
    },
    clear(id) {
      if (read().delete(id)) write();
    },
    some: (fn) => [...read().values()].some(fn),
  };
}
