import { describe, test, expect } from 'bun:test';
import { pendingFrom, stamp, originOf, stepsOf, isAppHash, backTarget, recipeParent, backLabel, installNavlog } from '../src/navlog.js';

// A fake window with hash history: entries with their own state, like a browser tab.
function fakeWin(start = '#/', { queued = false } = {}) {
  const listeners = {};
  const queue = [];
  const entries = [{ hash: start, state: null }];
  let i = 0;
  const fireNow = (t, e = {}) => (listeners[t] || []).forEach((f) => f(e));
  // A browser fires hashchange as a later task; queued mode keeps it until flush().
  const fire = (t, e = {}) => (queued && t === 'hashchange' ? queue.push(() => fireNow(t, e)) : fireNow(t, e));
  const win = {
    entries,
    listeners,
    get index() {
      return i;
    },
    addEventListener: (t, f) => (listeners[t] = [...(listeners[t] || []), f]),
    removeEventListener: (t, f) => (listeners[t] = (listeners[t] || []).filter((x) => x !== f)),
    location: {
      get hash() {
        return entries[i].hash;
      },
      set hash(h) {
        if (h === entries[i].hash) return;
        entries.splice(i + 1);
        entries.push({ hash: h, state: null });
        i++;
        fire('hashchange');
      },
      replace(h) {
        const changed = h !== entries[i].hash;
        entries[i] = { hash: h, state: null };
        if (changed) fire('hashchange');
      },
    },
    history: {
      get state() {
        return entries[i].state;
      },
      replaceState(s) {
        entries[i] = { ...entries[i], state: s };
      },
      back() {
        win.history.go(-1);
      },
      go(n) {
        if (i + n < 0) return (win.left = true);
        i += n;
        fire('popstate');
        fire('hashchange');
      },
      get length() {
        return entries.length;
      },
    },
    // A tap on an in-app link: the click event, then the browser changes the hash.
    tap(href, opts = {}) {
      const a = { href, hash: href.startsWith('#') ? href : '', target: opts.target || '', closest: (sel) => (sel.includes('a[href^="#/"]') && href.startsWith('#/') ? a : null) };
      const e = { target: opts.noTarget ? null : { closest: (sel) => a.closest(sel) }, defaultPrevented: !!opts.prevented, button: opts.button || 0, metaKey: !!opts.meta, ctrlKey: !!opts.ctrl, shiftKey: !!opts.shift, altKey: !!opts.alt };
      fire('click', e);
      if (!e.defaultPrevented) win.location.hash = href;
    },
    flush() {
      while (queue.length) queue.shift()();
    },
    reload() {
      // A reload keeps each entry and its state; the pending mark of the page is gone.
    },
  };
  return win;
}

describe('pure rules', () => {
  test('isAppHash', () => {
    expect(isAppHash('#/journal')).toBe(true);
    expect(isAppHash('#/')).toBe(true);
    expect(isAppHash('#journal')).toBe(false);
    expect(isAppHash('https://x/#/')).toBe(false);
    expect(isAppHash(null)).toBe(false);
    expect(isAppHash(3)).toBe(false);
  });
  test('pendingFrom: a push marks the screen the user leaves; a replace keeps the origin of the entry', () => {
    expect(pendingFrom('#/journal', '#/r')).toEqual({ from: '#/journal', to: '#/r', steps: 1 });
    expect(pendingFrom('nope', '#/r')).toBe(null);
    expect(pendingFrom('#/journal', 'https://x/')).toBe(null);
    expect(pendingFrom('#/x', '#/y', true, { navlog: { from: '#/journal?f=a' } })).toEqual({ from: '#/journal?f=a', to: '#/y', steps: 1 });
    expect(pendingFrom('#/x', '#/y', true, null)).toBe(null);
    expect(pendingFrom('#/x', '#/y', true, { navlog: { from: 'bad' } })).toBe(null);
  });
  test('stamp: writes the origin, keeps other state, never on an entry that has one, never to itself', () => {
    const p = (to) => ({ from: '#/journal', to });
    expect(stamp(p('#/recipe/AA0000'), null, '#/recipe/AA0000')).toEqual({ navlog: { from: '#/journal' } });
    expect(stamp(p('#/recipe/AA0000'), { k: 1 }, '#/recipe/AA0000')).toEqual({ k: 1, navlog: { from: '#/journal' } });
    expect(stamp(p('#/r'), 'odd', '#/r')).toEqual({ navlog: { from: '#/journal' } });
    expect(stamp(p('#/r'), { navlog: { from: '#/' } }, '#/r')).toBe(null);
    expect(stamp(p('#/journal'), null, '#/journal')).toBe(null);
    expect(stamp(p('#/r'), null, '#/other')).toBe(null);
    expect(stamp(null, null, '#/r')).toBe(null);
    expect(stamp({ from: '', to: '#/r' }, null, '#/r')).toBe(null);
  });
  test('originOf', () => {
    expect(originOf({ navlog: { from: '#/journal?f=x' } })).toBe('#/journal?f=x');
    expect(originOf({ navlog: {} })).toBe(null);
    expect(originOf({ navlog: null })).toBe(null);
    expect(originOf(null)).toBe(null);
    expect(originOf('x')).toBe(null);
  });
  test('backTarget: history for an app entry, else replace with the parent', () => {
    expect(backTarget({ navlog: { from: '#/journal?f=a' } }, '#/')).toEqual({ href: '#/journal?f=a', history: true, steps: 1 });
    expect(backTarget({ navlog: { from: '#/profile', steps: 3 } }, '#/')).toEqual({ href: '#/profile', history: true, steps: 3 });
    expect(backTarget(null, '#/journal')).toEqual({ href: '#/journal', history: false });
  });
  test('recipeParent: the bin of the entry, the journal, or the camera', () => {
    const p = (q) => new URLSearchParams(q);
    const journal = [{ id: 'c1', folderId: 'f1' }, { id: 'c2', folderId: null }, { id: 'c3', folderId: 'gone' }];
    const folders = [{ id: 'f1', name: 'sunset' }];
    expect(recipeParent(p('j=c1'), journal, folders)).toBe('#/journal?f=f1');
    expect(recipeParent(p('j=c2'), journal, folders)).toBe('#/journal');
    expect(recipeParent(p('j=c3'), journal, folders)).toBe('#/journal');
    expect(recipeParent(p('j=zz'), journal, folders)).toBe('#/journal');
    expect(recipeParent(p(''), journal, folders)).toBe('#/');
    expect(recipeParent(null)).toBe('#/');
    expect(recipeParent(p('j=a b'), [{ id: 'a b', folderId: 'x y' }], [{ id: 'x y' }])).toBe('#/journal?f=x%20y');
  });
  test('backLabel names the screen', () => {
    const folders = [{ id: 'f1', name: 'sunset' }];
    expect(backLabel('#/')).toBe('Back to camera');
    expect(backLabel('')).toBe('Back to camera');
    expect(backLabel('#/journal')).toBe('Back to journal');
    expect(backLabel('#/journal?f=f1', folders)).toBe('Back to sunset');
    expect(backLabel('#/journal?f=zz', folders)).toBe('Back to bin');
    expect(backLabel('#/journal/colors')).toBe('Back to my colors');
    expect(backLabel('#/shelf')).toBe('Back to shelf');
    expect(backLabel('#/shelf/yarn')).toBe('Back to yarn shelf');
    expect(backLabel('#/color/k1')).toBe('Back to your color');
    expect(backLabel('#/recipe/AA0000')).toBe('Back to recipe card');
    expect(backLabel('#/profile')).toBe('Back to profile');
    expect(backLabel('#/guide/how')).toBe('Back to guide');
    expect(backLabel('#/yarn/y1')).toBe('Back to yarn');
    expect(backLabel('#/add')).toBe('Back');
  });
});

describe('browser wiring with a fake history', () => {
  test('bin, then color: the back link and the back gesture both land on the bin', () => {
    const w = fakeWin('#/journal?f=f1');
    const nav = installNavlog(w);
    w.tap('#/recipe/AA0000?j=c1');
    expect(w.history.state).toEqual({ navlog: { from: '#/journal?f=f1' } });
    nav.back({ preventDefault() {} }, '#/journal');
    expect(w.location.hash).toBe('#/journal?f=f1');
    expect(w.history.length).toBe(2); // went back, no new entry
    w.tap('#/recipe/AA0000?j=c1');
    w.history.back(); // the gesture
    expect(w.location.hash).toBe('#/journal?f=f1');
    nav.stop();
  });
  test('opened from a bookmark: the back link replaces with the parent, and the gesture then leaves the app', () => {
    const w = fakeWin('#/color/k1');
    const nav = installNavlog(w);
    let prevented = false;
    nav.back({ preventDefault: () => (prevented = true) }, '#/journal/colors');
    expect(prevented).toBe(true);
    expect(w.location.hash).toBe('#/journal/colors');
    expect(w.history.length).toBe(1);
    w.history.back();
    expect(w.left).toBe(true);
    nav.stop();
  });
  test('the record survives a reload (it lives in the entry state)', () => {
    const w = fakeWin('#/journal?f=f1');
    const nav = installNavlog(w);
    w.tap('#/recipe/AA0000?j=c1');
    nav.stop();
    w.reload();
    const nav2 = installNavlog(w);
    nav2.back(null, '#/');
    expect(w.location.hash).toBe('#/journal?f=f1');
    nav2.stop();
  });
  test('fast taps: each entry has the origin that was on screen when the user tapped', () => {
    const w = fakeWin('#/journal');
    const nav = installNavlog(w);
    w.tap('#/journal?f=f1');
    w.tap('#/recipe/AA0000?j=c1');
    expect(w.entries.map((e) => e.state && e.state.navlog.from)).toEqual([null, '#/journal', '#/journal?f=f1']);
    nav.stop();
  });
  test('two changes in one task: the first mark does not land on the second entry', () => {
    const w = fakeWin('#/journal', { queued: true });
    const nav = installNavlog(w);
    // The click marks; the code then changes the hash again before the first hashchange runs.
    w.tap('#/journal/colors');
    w.location.hash = '#/recipe/AA0000';
    w.flush();
    expect(w.entries.map((e) => e.state)).toEqual([null, null, null]);
    // In queued mode a single tap still marks its own entry.
    w.tap('#/shelf');
    w.flush();
    expect(w.history.state).toEqual({ navlog: { from: '#/recipe/AA0000' } });
    nav.stop();
  });
  test('back and forward do not mark an entry again; a traversal has no pending mark', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    w.tap('#/journal');
    w.history.back();
    expect(w.entries[0].state).toBe(null);
    nav.stop();
  });
  test('a prevented click, a modifier click, a middle click, a new tab and an outside link make no mark', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    w.tap('#/journal', { prevented: true });
    expect(w.location.hash).toBe('#/');
    for (const o of [{ meta: true }, { ctrl: true }, { shift: true }, { alt: true }, { button: 1 }, { target: '_blank' }]) {
      w.tap('#/journal', o);
      expect(w.history.state).toBe(null);
      w.history.back();
    }
    // An outside link: no mark, so a later hash change from code without go() is not marked.
    w.tap('https://example.com/');
    w.location.hash = '#/shelf';
    expect(w.history.state).toBe(null);
    nav.stop();
  });
  test('go(): a push is marked, a replace keeps the origin of the entry it replaces', () => {
    const w = fakeWin('#/journal');
    const nav = installNavlog(w);
    nav.go('#/recipe/AA0000');
    expect(w.history.state).toEqual({ navlog: { from: '#/journal' } });
    nav.go('#/recipe/BB0000', true);
    expect(w.location.hash).toBe('#/recipe/BB0000');
    expect(w.history.state).toEqual({ navlog: { from: '#/journal' } });
    expect(w.history.length).toBe(2);
    nav.stop();
  });
  test('the Guide: the back link goes past the jumps to the screen that opened it; the gesture steps through them', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    w.tap('#/profile');
    w.tap('#/guide');
    expect(w.history.state).toEqual({ navlog: { from: '#/profile' } });
    w.tap('#/guide/words');
    w.tap('#/guide/how-mix');
    expect(w.history.state).toEqual({ navlog: { from: '#/profile', steps: 3 } });
    w.history.back(); // the gesture
    expect(w.location.hash).toBe('#/guide/words');
    expect(w.history.state).toEqual({ navlog: { from: '#/profile', steps: 2 } });
    nav.back(null, '#/');
    expect(w.location.hash).toBe('#/profile');
    expect(w.index).toBe(1);
    nav.back(null, '#/');
    expect(w.location.hash).toBe('#/');
    expect(w.index).toBe(0);
    nav.stop();
  });
  test('the Guide from a bookmark: a jump makes no mark, so the back link takes the parent', () => {
    const w = fakeWin('#/guide');
    const nav = installNavlog(w);
    w.tap('#/guide/words');
    expect(w.history.state).toBe(null);
    nav.back(null, '#/');
    expect(w.location.hash).toBe('#/');
    nav.stop();
  });
  test('a link from the Guide to another screen starts at one step again; a similar name is not the Guide', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    w.tap('#/guide');
    w.tap('#/guide/words');
    w.tap('#/shelf');
    expect(w.history.state).toEqual({ navlog: { from: '#/guide/words' } });
    expect(pendingFrom('#/guidebook', '#/guide', false, { navlog: { from: '#/x', steps: 4 } })).toEqual({ from: '#/guidebook', to: '#/guide', steps: 1 });
    nav.stop();
  });
  test('stepsOf: 1 for each entry with no count or a bad count', () => {
    expect(stepsOf({ navlog: { from: '#/', steps: 2 } })).toBe(2);
    for (const steps of [undefined, 0, -1, 1.5, '3', null]) expect(stepsOf({ navlog: { from: '#/', steps } })).toBe(1);
    expect(stepsOf(null)).toBe(1);
    expect(stepsOf({ navlog: { steps: 5 } })).toBe(1);
  });
  test('go() with a replace inside the Guide keeps the count', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    w.tap('#/guide');
    w.tap('#/guide/words');
    nav.go('#/guide/how-mix', true);
    expect(w.history.state).toEqual({ navlog: { from: '#/', steps: 2 } });
    nav.stop();
  });
  test('done(): back in history when the list opened the form, else it takes the place of the form', () => {
    const w = fakeWin('#/shelf/yarn');
    const nav = installNavlog(w);
    w.tap('#/yarn/new');
    nav.done('#/shelf/yarn');
    expect(w.location.hash).toBe('#/shelf/yarn');
    expect(w.index).toBe(0);
    // Opened from another screen: the list replaces the form and keeps the origin of the form.
    w.tap('#/recipe/AA0000');
    w.tap('#/yarn/new');
    nav.done('#/shelf/yarn');
    expect(w.location.hash).toBe('#/shelf/yarn');
    expect(w.entries.map((e) => e.hash)).toEqual(['#/shelf/yarn', '#/recipe/AA0000', '#/shelf/yarn']);
    expect(w.history.state).toEqual({ navlog: { from: '#/recipe/AA0000' } });
    nav.stop();
    // A bookmark on the form: the list takes its place, and the gesture leaves the app.
    const b = fakeWin('#/yarn/new');
    const nav2 = installNavlog(b);
    nav2.done('#/shelf/yarn');
    expect(b.entries.map((e) => e.hash)).toEqual(['#/shelf/yarn']);
    nav2.stop();
  });
  test('moved(): true only for a move in history (back link, gesture, forward), never for a link or go()', () => {
    const w = fakeWin('#/journal');
    const nav = installNavlog(w);
    expect(nav.moved()).toBe(false);
    w.tap('#/recipe/AA0000');
    expect(nav.moved()).toBe(false);
    nav.back(null, '#/');
    expect([w.location.hash, nav.moved()]).toEqual(['#/journal', true]);
    w.history.go(1);
    expect(nav.moved()).toBe(true);
    w.history.back(); // the gesture
    expect(nav.moved()).toBe(true);
    w.tap('#/shelf');
    expect(nav.moved()).toBe(false);
    w.history.back();
    nav.go('#/profile');
    expect(nav.moved()).toBe(false);
    nav.go('#/shelf', true);
    expect(nav.moved()).toBe(false);
    nav.stop();
  });
  test('moved(): a link that the user did not follow does not count for the next move', () => {
    const w = fakeWin('#/journal');
    const nav = installNavlog(w);
    w.tap('#/shelf');
    w.tap('#/shelf'); // the link to this screen: the address does not change
    w.history.back();
    expect([w.location.hash, nav.moved()]).toEqual(['#/journal', true]);
    nav.stop();
  });
  test('moved(): a back link with no history is a way back too', () => {
    const w = fakeWin('#/color/k1');
    const nav = installNavlog(w);
    nav.back(null, '#/journal/colors');
    expect([w.location.hash, nav.moved()]).toEqual(['#/journal/colors', true]);
    nav.stop();
  });
  test('done(): the list keeps their place; with top it is a new visit', () => {
    const w = fakeWin('#/shelf/yarn');
    const nav = installNavlog(w);
    w.tap('#/yarn/y1');
    nav.done('#/shelf/yarn');
    expect([w.index, nav.moved()]).toEqual([0, true]);
    w.tap('#/yarn/new');
    nav.done('#/shelf/yarn', { top: true });
    expect([w.index, nav.moved()]).toEqual([0, false]);
    w.tap('#/yarn/y1');
    nav.done('#/shelf/yarn', { top: false });
    expect(nav.moved()).toBe(true);
    nav.stop();
    const b = fakeWin('#/yarn/new');
    const nav2 = installNavlog(b);
    nav2.done('#/shelf/yarn', { top: true });
    expect([b.location.hash, nav2.moved()]).toEqual(['#/shelf/yarn', false]);
    nav2.stop();
  });
  test('a click with no target element makes no mark and does not throw', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    expect(() => w.tap('#/journal', { noTarget: true })).not.toThrow();
    expect(w.history.state).toBe(null);
    nav.stop();
  });
  test('stop removes both listeners', () => {
    const w = fakeWin('#/');
    const nav = installNavlog(w);
    expect(w.listeners.click).toHaveLength(1);
    expect(w.listeners.hashchange).toHaveLength(1);
    nav.stop();
    expect(w.listeners.click).toHaveLength(0);
    expect(w.listeners.hashchange).toHaveLength(0);
    w.tap('#/journal');
    expect(w.history.state).toBe(null);
  });
});
