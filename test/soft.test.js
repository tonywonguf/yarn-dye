// Lists that make room softly (src/soft.js, FEEL.md F10), with a small page that is made by hand.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { BACKUP_MS, FADE_IN_MS, FADE_OUT_MS, OPEN_FROM, MOVE_MS, moveAt } from '../src/fold.js';
import { DROP, partsOf, watchSoft } from '../src/soft.js';
import { springValue } from '../src/spring.js';

const shift = (e) => (e.style.transform || '').match(/-?[\d.]+(?=px)/g)?.map(Number) || [];
// An element at a place of the page. Its box is that place, less the scroll, plus the transform of it and what holds it.
function el(name, top = 0, kids = [], { left = 0, width = 100, height = 20, soft = false, tag = 'div' } = {}) {
  const e = { name, top, left, width, height, soft, tag, style: {}, children: [], parentElement: null, isScreen: false };
  e.matches = (sel) => (sel === '[data-soft]' ? e.soft : sel === 'select' ? e.tag === 'select' : sel === 'main.screen' && e.isScreen);
  Object.defineProperty(e, 'nextElementSibling', { get: () => (e.parentElement ? e.parentElement.children[e.parentElement.children.indexOf(e) + 1] || null : null) });
  Object.defineProperty(e, 'isConnected', { get: () => (e.parentElement ? e.parentElement.children.includes(e) && e.parentElement.isConnected : e.isScreen) });
  e.contains = (x) => {
    for (let n = x; n; n = n.parentElement) if (n === e) return true;
    return false;
  };
  e.closest = (sel) => {
    for (let n = e; n; n = n.parentElement) if (n.tag !== 'div' && sel.includes('main ' + n.tag)) return n;
    return null;
  };
  const all = () => e.children.flatMap((c) => [c, ...c.all()]);
  e.all = all;
  e.querySelectorAll = () => all().filter((c) => c.soft);
  e.getBoundingClientRect = () => {
    reads.push(e.name);
    let [x, y] = [e.left, e.top - page.scrollY];
    for (let n = e; n; n = n.parentElement) {
      const s = shift(n);
      if (s.length) (y += s.at(-1)), (x += s.length > 1 ? s[0] : 0);
    }
    return { left: x, top: y, width: e.width, height: e.height, bottom: y + e.height };
  };
  e.put = (...list) => {
    e.children.forEach((c) => (c.parentElement = null));
    list.forEach((c) => (c.parentElement = e));
    e.children = list;
    return e;
  };
  return e.put(...kids);
}
let page, reads, frames, timers, reduce, eyes;
const saved = {};
beforeEach(() => {
  [reads, frames, timers, eyes, reduce] = [[], [], [], [], false];
  for (const k of ['requestAnimationFrame', 'matchMedia', 'setTimeout', 'clearTimeout']) saved[k] = globalThis[k];
  globalThis.requestAnimationFrame = (f) => frames.push(f);
  globalThis.matchMedia = () => ({ matches: reduce });
  globalThis.setTimeout = (f, ms) => timers.push({ f, ms, on: true });
  globalThis.clearTimeout = (n) => timers[n - 1] && (timers[n - 1].on = false);
  const on = {};
  page = {
    scrollY: 0,
    innerHeight: 600,
    location: { hash: '#/a' },
    scrolled: [],
    scrollBy(o) {
      page.scrolled.push(o);
      page.scrollY += o.top;
    },
    document: { querySelector: (s) => (s === 'main.screen' ? page.screen : null) },
    addEventListener: (t, f, capture) => capture === true && (on[t] ||= new Set()).add(f),
    removeEventListener: (t, f, capture) => capture === true && on[t].delete(f),
    MutationObserver: class {
      constructor(f) {
        this.on = [];
        this.f = f;
        eyes.push(this);
      }
      observe(e, o) {
        this.on.push([e.name, o]);
      }
      disconnect() {
        this.on = [];
      }
    },
    send: (type, target = page.screen) => [...(on[type] || [])].forEach((f) => f({ type, target })),
    listeners: () => Object.values(on).reduce((n, s) => n + s.size, 0),
    // The page changed: the observer hears it when it looks.
    changed: () => eyes.forEach((o) => o.on.length && o.f()),
  };
});
afterEach(() => Object.assign(globalThis, saved));
let now = 1000;
const frame = (ms = 16) => {
  now += ms;
  const list = frames;
  frames = [];
  list.forEach((f) => f(now));
};

// A screen with a list of three rows in a card, and a card under it.
function scene() {
  const rows = [100, 140, 180].map((t, i) => el('row' + i, t));
  const list = el('list', 100, rows, { soft: true, height: 120 });
  const add = el('add', 230, [], { tag: 'button' });
  const card = el('card', 80, [el('title', 80), list, add], { height: 180 });
  const foot = el('foot', 300, [], { height: 60 });
  const head = el('head', 0, [], { tag: 'button' });
  page.screen = el('screen', 0, [head, card, foot]);
  page.screen.isScreen = true;
  const drop = () => {
    // The second row goes: the third one, the button and the foot go up by 40.
    list.put(rows[0], rows[2]);
    rows[2].top -= 40;
    add.top -= 40;
    foot.top -= 40;
  };
  return { rows, list, add, card, foot, head, drop };
}
const names = (set) => [...set].map((e) => e.name);
const moved = (...list) => list.map((e) => e.style.transform || '');

describe('partsOf', () => {
  test('each part of the screen, what is in the list, and what is after it in all that holds it', () => {
    const s = scene();
    expect(names(partsOf(page.screen, [s.list]))).toEqual(['head', 'card', 'foot', 'row0', 'row1', 'row2', 'add']);
    expect(names(partsOf(page.screen, [page.screen]))).toEqual(['head', 'card', 'foot']);
    expect(names(partsOf(page.screen, []))).toEqual(['head', 'card', 'foot']);
  });
});

describe('watchSoft', () => {
  test('a row goes at their tap: what is under it starts at its old place and moves on the soft spring', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[1]);
    expect(eyes[0].on).toEqual([['list', { childList: true, subtree: true }]]);
    s.drop();
    page.changed();
    expect(moved(s.rows[0], s.rows[2], s.add, s.foot, s.head, s.card)).toEqual(['', 'translateY(40px)', 'translateY(40px)', 'translateY(40px)', '', '']);
    frame(); // the held frame
    frame(16);
    expect(s.foot.style.transform).toBe(`translateY(${40 * (1 - springValue(16))}px)`);
    for (let i = 0; i < MOVE_MS / 16 + 2; i++) frame();
    expect(moved(s.rows[2], s.add, s.foot)).toEqual(['', '', '']);
    expect(page.scrolled).toEqual([]);
  });
  test('a card that the user drops in a bin leaves its list as after a tap', () => {
    const s = scene();
    const end = watchSoft(page);
    page.send(DROP, s.rows[1]);
    s.drop();
    page.changed();
    expect(moved(s.rows[2], s.foot)).toEqual(['translateY(40px)', 'translateY(40px)']);
    end();
    const before = reads.length;
    page.send(DROP, s.rows[0]);
    expect(reads.length).toBe(before);
  });
  test('a choice in a list of the phone is as a tap, and the list stays at its place; a field that the user leaves is not', () => {
    const s = scene();
    const select = el('select', 60, [], { tag: 'select' });
    s.card.put(select, ...s.card.children);
    watchSoft(page);
    page.send('change', s.add);
    expect(eyes[0].on).toEqual([]);
    page.send('click', s.rows[1]);
    page.send('change', s.add); // the tap before it still counts
    expect(eyes[0].on.length).toBe(1);
    page.send('input', select);
    page.send('change', select);
    s.drop();
    page.changed();
    expect(moved(s.foot)).toEqual(['translateY(40px)']);
    // Something comes in over it: the page scrolls by that much.
    page.send('change', select);
    s.list.put(el('new', 40), ...s.list.children);
    select.top += 25;
    page.changed();
    expect(page.scrolled).toEqual([{ top: 25, behavior: 'instant' }]);
  });
  test('one look at the tap and one after the change, then nothing more', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[1]);
    const first = reads.length;
    expect(first).toBe(7);
    s.drop();
    page.changed();
    const both = reads.length;
    expect(both).toBeLessThanOrEqual(first + 8);
    expect(eyes[0].on).toEqual([]);
    s.foot.top += 90;
    page.changed();
    expect(reads.length).toBe(both);
  });
  test('a new row fades in while the rows under it make room', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.head);
    const fresh = el('fresh', 220);
    s.list.put(...s.rows, fresh);
    s.add.top += 40;
    s.foot.top += 40;
    page.changed();
    expect(fresh.style).toEqual({ transition: 'none', opacity: OPEN_FROM });
    expect(moved(s.add, s.foot)).toEqual(['translateY(-40px)', 'translateY(-40px)']);
    frame();
    // It waits until the rows that make room have gone most of their way: their text is not over its text.
    expect(moveAt(FADE_OUT_MS)).toBeGreaterThan(0.65);
    expect(fresh.style).toEqual({ transition: `opacity ${FADE_IN_MS}ms var(--ease-out) ${FADE_OUT_MS}ms`, opacity: '' });
    expect(timers.at(-1).ms).toBeGreaterThan(FADE_IN_MS + FADE_OUT_MS); // after the fade
    timers.at(-1).f();
    expect(fresh.style.transition).toBe('');
  });
  test('a new row at the end, with nothing that makes room, fades in at once', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.head);
    const fresh = el('fresh', 400);
    s.list.put(...s.rows, fresh);
    page.changed();
    frame();
    expect(fresh.style.transition).toBe(`opacity ${FADE_IN_MS}ms var(--ease-out) 0ms`);
    expect(timers.at(-1).ms).toBe(FADE_IN_MS + BACKUP_MS);
  });
  // The new row is at 200 to 300 from the left and at 220 to 240 from the top. The part that makes room was at this place.
  for (const [where, left, top, waits] of [
    ['right over it', 200, 200, 0],
    ['1 px into it from the top', 200, 201, FADE_OUT_MS],
    ['right under it', 200, 240, 0],
    ['1 px into it from the bottom', 200, 239, FADE_OUT_MS],
    ['on its left', 100, 220, 0],
    ['1 px into it from the left', 101, 220, FADE_OUT_MS],
    ['on its right', 300, 220, 0],
    ['1 px into it from the right', 299, 220, FADE_OUT_MS],
  ])
    test(`a new row, and what makes room was ${where}: ${waits ? 'it waits' : 'it fades in at once'}`, () => {
      const row = el('row', top, [], { left });
      const list = el('list', 100, [row], { soft: true });
      page.screen = el('screen', 0, [list]);
      page.screen.isScreen = true;
      watchSoft(page);
      page.send('click', row);
      const fresh = el('fresh', 220, [], { left: 200 });
      list.put(fresh, row);
      row.top += 60;
      page.changed();
      frame();
      expect(fresh.style.transition).toBe(`opacity ${FADE_IN_MS}ms var(--ease-out) ${waits}ms`);
    });
  test('a card that goes to another column moves to the side too; a part with another width does not', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[1]);
    s.drop();
    s.rows[2].left = 120;
    s.foot.left = 30;
    s.foot.width = 60;
    page.changed();
    expect(moved(s.rows[2], s.foot)).toEqual(['translate(-120px, 40px)', 'translateY(40px)']);
    // Both ways go together: a straight line to the new place.
    frame();
    frame();
    const [x, y] = moved(s.rows[2])[0].match(/-?[\d.]+(?=px)/g).map(Number);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(40);
    expect(x).toBeCloseTo(-3 * y, 6);
  });
  test('content that comes in over the control: the page scrolls, so the control stays under their finger', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.add);
    const fresh = el('fresh', 100);
    s.list.put(fresh, ...s.rows);
    [...s.rows, s.add, s.foot].forEach((e) => (e.top += 40));
    page.changed();
    expect(page.scrolled).toEqual([{ top: 40, behavior: 'instant' }]);
    expect(s.add.getBoundingClientRect().top).toBe(230);
    // What is over the new row goes up softly, and what is under it does not move.
    expect(moved(s.head, s.card, s.rows[0], s.add, s.foot)).toEqual(['translateY(40px)', 'translateY(40px)', 'translateY(-40px)', 'translateY(-40px)', '']);
    expect(s.rows[0].getBoundingClientRect().top).toBe(100);
  });
  test('a new row right over the control counts, one under it does not, and one without a box does not', () => {
    const go = (fresh) => {
      const s = scene();
      eyes = [];
      page.scrolled = [];
      watchSoft(page);
      page.send('click', s.add);
      s.list.put(...s.rows, fresh);
      s.add.top += 40;
      page.changed();
      return page.scrolled.length;
    };
    expect([go(el('fresh', 220)), go(el('fresh', 270)), go(el('fresh', 300)), go(el('fresh', 220, [], { width: 0, height: 0 }))]).toEqual([1, 0, 0, 0]);
  });
  test('the page cannot scroll that far: the control moves softly for the rest', () => {
    const s = scene();
    watchSoft(page);
    page.scrollBy = (o) => (page.scrollY += Math.min(o.top, 10));
    page.send('click', s.add);
    s.list.put(el('fresh', 100), ...s.rows);
    [...s.rows, s.add, s.foot].forEach((e) => (e.top += 40));
    page.changed();
    expect(s.add.getBoundingClientRect().top).toBe(230);
    expect(moved(s.foot)).toEqual(['translateY(-30px)']);
  });
  test('a row over the control goes: the control stays too. A change under it does not scroll', () => {
    const s = scene();
    watchSoft(page);
    page.scrollY = 50;
    page.send('click', s.add);
    s.drop();
    page.changed();
    expect(page.scrolled).toEqual([{ top: -40, behavior: 'instant' }]);
    const t = scene();
    page.scrolled = [];
    page.send('click', t.head);
    t.drop();
    page.changed();
    expect(page.scrolled).toEqual([]);
    // Control goes to another place, and nothing came or went over it (a row that the user moves down).
    const u = scene();
    page.send('click', u.add);
    u.add.top += 40;
    page.changed();
    expect(page.scrolled).toEqual([]);
  });
  test('a second tap while it moves starts from what the user sees', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[1]);
    s.drop();
    page.changed();
    frame();
    frame(34);
    const seen = s.foot.getBoundingClientRect().top;
    expect(seen).toBeGreaterThan(265);
    page.send('click', s.rows[0]);
    s.list.put(s.rows[2]);
    [s.rows[2], s.add, s.foot].forEach((e) => (e.top -= 40));
    page.changed();
    expect(s.foot.getBoundingClientRect().top).toBeCloseTo(seen, 6);
    for (let i = 0; i < 40; i++) frame();
    expect(s.foot.getBoundingClientRect().top).toBe(220);
  });
  test('a second tap that changes nothing lets the move go on', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[1]);
    s.drop();
    page.changed();
    frame();
    frame();
    page.send('click', s.foot);
    const at = s.foot.style.transform;
    frame();
    expect(s.foot.style.transform).not.toBe(at);
  });
  for (const type of ['pointerdown', 'keydown', 'input', 'scroll', 'resize'])
    test(`${type} after the tap: the change is not for that tap`, () => {
      const s = scene();
      watchSoft(page);
      page.send('click', s.rows[1]);
      page.send(type);
      expect(eyes[0].on).toEqual([]);
      s.drop();
      page.changed();
      expect(moved(s.foot)).toEqual(['']);
    });
  test('a change without a tap, or more than a second after it, is not soft', () => {
    const s = scene();
    watchSoft(page);
    s.drop();
    page.changed();
    expect(reads).toEqual([]);
    page.send('click', s.foot);
    expect(timers.at(-1)).toMatchObject({ ms: 1000, on: true });
    timers.at(-1).f();
    expect(eyes[0].on).toEqual([]);
    page.send('click', s.foot);
    page.send('click', s.foot);
    expect(timers.map((t) => t.on)).toEqual([false, false, true]); // a new tap takes the place of the old one
  });
  test('reduced motion, no list, and another screen: nothing', () => {
    const s = scene();
    watchSoft(page);
    reduce = true;
    page.send('click', s.rows[1]);
    expect(reads).toEqual([]);
    reduce = false;
    s.list.soft = false;
    page.send('click', s.rows[1]);
    expect(reads).toEqual([]);
    s.list.soft = true;
    page.send('click', s.rows[1]);
    page.location.hash = '#/b';
    s.drop();
    page.changed();
    expect(moved(s.foot)).toEqual(['']);
    page.send('click', s.rows[0]);
    page.screen.isScreen = false;
    page.changed();
    expect(moved(s.foot)).toEqual(['']);
    page.screen = null;
    page.send('click', s.foot);
    expect(eyes[0].on).toEqual([]);
  });
  test('the screen itself can be a list', () => {
    const s = scene();
    s.list.soft = false;
    page.screen.soft = true;
    watchSoft(page);
    page.send('click', s.add);
    expect(eyes[0].on.map((x) => x[0])).toEqual(['screen']);
    page.screen.put(s.head, s.card);
    page.changed();
    expect(moved(s.card)).toEqual(['']);
  });
  test('a list that shows other things (more than 6 new or lost rows) does not move', () => {
    const go = (n, lose = 0) => {
      const s = scene();
      const extra = Array.from({ length: lose }, (_, i) => el('x' + i, 200));
      s.list.put(...s.rows, ...extra);
      watchSoft(page);
      page.send('click', s.add);
      s.list.put(...s.rows, ...Array.from({ length: n }, (_, i) => el('n' + i, 220)));
      s.foot.top += 160;
      page.changed();
      const out = moved(s.foot)[0];
      eyes = [];
      return out;
    };
    expect([go(6), go(7), go(0, 6), go(0, 7)]).toEqual(['translateY(-160px)', '', 'translateY(-160px)', '']);
  });
  test('the last row goes, and its card shows what an empty card shows: one part each, and what is under it moves', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.rows[0]);
    const empty = el('empty', 100);
    s.card.put(empty); // the list is gone, with its rows and the button
    s.foot.top -= 60;
    page.changed();
    expect(moved(s.foot)).toEqual(['translateY(60px)']);
  });
  test('a card goes with its list of 8 rows: that is one part, and what is under it moves', () => {
    const list = el('list', 100, Array.from({ length: 8 }, (_, i) => el('row' + i, 100 + 20 * i)), { soft: true, height: 160 });
    const card = el('card', 80, [list], { height: 180 });
    const foot = el('foot', 260);
    const bin = el('bin', 0, [card, foot], { soft: true, height: 280 });
    page.screen = el('screen', 0, [bin]);
    page.screen.isScreen = true;
    watchSoft(page);
    page.send('click', card);
    bin.put(foot);
    foot.top = 80;
    page.changed();
    expect(moved(foot)).toEqual(['translateY(180px)']);
  });
  test('the screen itself goes: nothing moves', () => {
    const s = scene();
    watchSoft(page);
    page.send('click', s.add);
    page.screen.isScreen = false;
    s.foot.top += 60;
    page.changed();
    expect(moved(s.foot)).toEqual(['']);
  });
  test('what is far from what the user sees, or has no box, does not move', () => {
    const s = scene();
    s.rows[2].width = 0;
    s.rows[2].height = 0;
    s.card.height = 0; // a wrapper with parts that float: it has a place
    s.foot.top = 1200;
    s.head.top = -700;
    s.add.top = 1199;
    watchSoft(page);
    page.send('click', s.rows[1]);
    s.drop();
    s.head.top -= 40;
    page.changed();
    expect(moved(s.rows[2], s.foot, s.head, s.add)).toEqual(['', '', '', 'translateY(40px)']);
  });
  test('the function that it gives ends it', () => {
    const s = scene();
    const end = watchSoft(page);
    expect(page.listeners()).toBe(8);
    page.send('click', s.rows[1]);
    end();
    expect([page.listeners(), eyes[0].on]).toEqual([0, []]);
  });
});
