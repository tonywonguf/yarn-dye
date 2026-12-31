// Back keeps their place (src/place.js).
import { describe, test, expect } from 'bun:test';
import { createPlaces, holdPlace } from '../src/place.js';

describe('places', () => {
  const at = (...steps) => {
    const p = createPlaces();
    p.enter('#/journal', false);
    steps.forEach((f) => f(p));
    return p;
  };
  test('back gives the scroll place and the view state', () => {
    const p = at((x) => x.set('n', 120), (x) => x.set('q', 'barn'), (x) => x.leave(4000), (x) => x.enter('#/recipe/AABBCC', false));
    expect([p.get('n', 40), p.get('q', '')]).toEqual([40, '']);
    expect(p.enter('#/journal', true)).toBe(4000);
    expect([p.at, p.want, p.get('n', 40), p.get('q', '')]).toEqual(['#/journal', 4000, 120, 'barn']);
  });
  test('a new visit starts at the top with an empty search', () => {
    const p = at((x) => x.set('q', 'barn'), (x) => x.leave(4000), (x) => x.enter('#/shelf', false));
    expect(p.enter('#/journal', false)).toBe(0);
    expect([p.want, p.get('q', '')]).toEqual([0, '']);
    p.enter('#/shelf', true);
    expect(p.enter('#/journal', true)).toBe(0); // the old place is gone
  });
  test('the same address again keeps the state (two quick changes end where they began)', () => {
    const p = at((x) => x.set('n', 80), (x) => x.leave(700));
    expect(p.enter('#/journal', false)).toBe(700);
    expect(p.get('n', 40)).toBe(80);
  });
  test('back to an address that the user did not see gives the top', () => {
    expect(at().enter('#/color/x', true)).toBe(0);
  });
  test('leave writes to the screen that shows, not to the new address', () => {
    const p = at((x) => x.leave(300), (x) => x.enter('#/a', false), (x) => x.leave(9));
    expect(p.enter('#/journal', true)).toBe(300);
    expect(p.enter('#/a', true)).toBe(9);
  });
  test('a value that is empty or 0 comes back as it was', () => {
    const p = at((x) => x.set('q', ''), (x) => x.set('n', 0));
    expect([p.get('q', 'x'), p.get('n', 5)]).toEqual(['', 0]);
  });
  test('it remembers a fixed number of addresses and drops the oldest', () => {
    const p = createPlaces(3);
    for (const a of ['#/1', '#/2', '#/3', '#/4']) {
      p.enter(a, false);
      p.leave(10);
    }
    expect(['#/1', '#/2', '#/3', '#/4'].map((a) => p.enter(a, true))).toEqual([0, 10, 10, 10]);
  });
  test('the default holds 40 addresses', () => {
    const p = createPlaces();
    for (let i = 0; i <= 40; i++) {
      p.enter('#/' + i, false);
      p.leave(5);
    }
    expect([p.enter('#/0', true), p.enter('#/1', true)]).toEqual([0, 5]);
  });
});

// A window whose page grows: it can scroll to `max()` at most.
function fakeWin(max) {
  const on = {};
  const frames = [];
  return {
    scrollY: 0,
    calls: 0,
    on,
    frames,
    scrollTo(x, y) {
      this.calls++;
      this.scrollY = Math.min(y, max());
    },
    requestAnimationFrame: (f) => frames.push(f),
    frame() {
      const f = frames.shift();
      if (f) f();
      return !!f;
    },
    addEventListener: (t, f) => (on[t] = f),
    removeEventListener: (t, f) => on[t] === f && delete on[t],
  };
}

describe('holdPlace', () => {
  test('a page that is high enough: one scroll, then it ends and listens to nothing', () => {
    const w = fakeWin(() => 9000);
    holdPlace(w, 4000);
    expect([w.scrollY, w.calls]).toEqual([4000, 1]);
    while (w.frame());
    expect(w.calls).toBe(1);
    expect(Object.keys(w.on)).toEqual([]);
  });
  test('a page that grows: it goes on until the place is there', () => {
    let h = 1000;
    const w = fakeWin(() => h);
    holdPlace(w, 2500);
    expect(w.scrollY).toBe(1000);
    h = 2000;
    w.frame();
    expect(w.scrollY).toBe(2000);
    h = 3000;
    w.frame();
    expect(w.scrollY).toBe(2500);
    while (w.frame());
    expect(w.calls).toBe(3);
  });
  test('a page that stays short: it ends after the given frames', () => {
    const w = fakeWin(() => 100);
    holdPlace(w, 500, 4);
    let n = 0;
    while (w.frame()) n++;
    expect([w.calls, n]).toEqual([4, 4]);
  });
  test('the default is 30 frames', () => {
    const w = fakeWin(() => 100);
    holdPlace(w, 500);
    while (w.frame());
    expect(w.calls).toBe(30);
  });
  test('1 px off is there, 2 px off is not', () => {
    const near = fakeWin(() => 499);
    holdPlace(near, 500);
    while (near.frame());
    expect(near.calls).toBe(1);
    const far = fakeWin(() => 498);
    holdPlace(far, 500, 3);
    while (far.frame());
    expect(far.calls).toBe(3);
  });
  for (const t of ['pointerdown', 'wheel', 'keydown'])
    test(`${t} ends it: the user scrolls now`, () => {
      const w = fakeWin(() => 100);
      holdPlace(w, 500);
      w.on[t]();
      while (w.frame());
      expect(w.calls).toBe(1);
      expect(Object.keys(w.on)).toEqual([]);
    });
  test('the given function ends it', () => {
    const w = fakeWin(() => 100);
    holdPlace(w, 500)();
    while (w.frame());
    expect(w.calls).toBe(1);
  });
});

describe('dump and load: the places over the load of a new version', () => {
  const old = () => {
    const p = createPlaces();
    p.enter('#/journal', false);
    p.set('q', 'barn');
    p.set('cards', { a: 120 });
    p.leave(900);
    p.enter('#/shelf', false);
    p.leave(300);
    return p;
  };
  test('the open screen gets its scroll place, and Back gives the other one', () => {
    const p = createPlaces();
    expect(p.load(old().dump(), '#/shelf')).toBe(true);
    expect([p.at, p.want]).toEqual(['#/shelf', 300]);
    expect(p.enter('#/journal', true)).toBe(900);
    expect([p.get('q', ''), p.get('cards', null)]).toEqual(['barn', { a: 120 }]);
  });
  test('another address, or no text: nothing changes', () => {
    const p = createPlaces();
    for (const [text, at] of [[old().dump(), '#/journal'], [null, '#/shelf'], ['{', '#/shelf'], ['5', undefined]]) expect(p.load(text, at)).toBe(false);
    expect([p.at, p.enter('#/shelf', true)]).toEqual(['', 0]);
  });
  test('a damaged place is left out', () => {
    const p = createPlaces();
    const all = [['#/shelf', { y: 'x', view: {} }], ['#/journal', { y: 5 }], [7, { y: 1, view: {} }], ['#/a', null], ['#/b', { y: 40, view: {} }]];
    expect(p.load(JSON.stringify({ at: '#/shelf', all }), '#/shelf')).toBe(true);
    expect(p.want).toBe(0);
    expect(p.enter('#/b', true)).toBe(40);
  });
  test('a text without a list', () => expect(createPlaces().load('{"at":"#/a"}', '#/a')).toBe(false));
});
