import { describe, test, expect } from 'bun:test';
import { screenChange, transition, wantsHeadingFocus } from '../src/vt.js';
import { parseRoute, titleFor, changeKind, isTab, TAB_ROUTES, ROUTES, ownsView } from '../src/route.js';
import { createAnnouncer, announce, resetAnnouncer, LIVE_DELAY } from '../src/live.js';

describe('transition', () => {
  const fakeDoc = (over = {}) => {
    const calls = [];
    return {
      calls,
      visibilityState: 'visible',
      startViewTransition(cb) {
        calls.push('vt');
        const p = Promise.resolve().then(cb);
        return { finished: p };
      },
      ...over,
    };
  };
  test('uses startViewTransition when it exists', async () => {
    const doc = fakeDoc();
    let ran = 0;
    await transition(() => ran++, { doc });
    expect(doc.calls).toEqual(['vt']);
    expect(ran).toBe(1);
  });
  test('reduced motion: runs the update without a transition', async () => {
    const doc = fakeDoc();
    let ran = 0;
    await transition(() => ran++, { doc, reduce: true });
    expect(doc.calls).toEqual([]);
    expect(ran).toBe(1);
  });
  test('no API: runs the update directly (fallback)', async () => {
    let ran = 0;
    await transition(() => ran++, { doc: { visibilityState: 'visible' } });
    expect(ran).toBe(1);
    await transition(() => ran++, { doc: null });
    expect(ran).toBe(2);
  });
  test('hidden page: no transition', async () => {
    const doc = fakeDoc({ visibilityState: 'hidden' });
    let ran = 0;
    await transition(() => ran++, { doc });
    expect(doc.calls).toEqual([]);
    expect(ran).toBe(1);
  });
  test('screenChange: after the new address and the end of its transition', async () => {
    const win = new EventTarget();
    const seen = [];
    let end;
    const doc = { visibilityState: 'visible', startViewTransition: (update) => (update(), { finished: new Promise((r) => (end = r)) }) };
    const waits = screenChange(win).then(() => seen.push('open'));
    await Bun.sleep(5);
    expect(seen).toEqual([]);
    win.addEventListener('hashchange', () => transition(() => seen.push('screen'), { doc }));
    win.dispatchEvent(new Event('hashchange'));
    await Bun.sleep(5);
    expect(seen).toEqual(['screen']);
    end();
    await waits;
    expect(seen).toEqual(['screen', 'open']);
  });
  test('screenChange without a new address: it ends after one second', async () => {
    const t0 = performance.now();
    await screenChange(new EventTarget());
    expect(performance.now() - t0).toBeGreaterThan(900);
  });
  test('a skipped transition leaves no unhandled rejection (ready, updateCallbackDone)', async () => {
    const seen = [];
    const on = (e) => seen.push(String(e && e.message));
    process.on('unhandledRejection', on);
    const skip = () => Promise.reject(new Error('Transition was skipped'));
    const doc = fakeDoc({ startViewTransition: (u) => (u(), { finished: skip(), ready: skip(), updateCallbackDone: skip() }) });
    await expect(transition(() => {}, { doc })).resolves.toBeUndefined();
    await new Promise((r) => setTimeout(r, 20));
    process.off('unhandledRejection', on);
    expect(seen).toEqual([]);
  });
  test('a failed transition does not reject', async () => {
    const doc = fakeDoc({ startViewTransition: () => ({ finished: Promise.reject(new Error('skipped')) }) });
    await expect(transition(() => {}, { doc })).resolves.toBeUndefined();
  });
  test('the fallback waits for an async update', async () => {
    let done = false;
    await transition(() => new Promise((r) => setTimeout(() => ((done = true), r()), 5)), { doc: null });
    expect(done).toBe(true);
  });
});

describe('wantsHeadingFocus', () => {
  const body = { tag: 'body' };
  const el = (inNav) => ({ closest: (s) => (s === '.nav' && inNav ? {} : null) });
  test('nothing focused or body: yes', () => {
    expect(wantsHeadingFocus(null, body)).toBe(true);
    expect(wantsHeadingFocus(body, body)).toBe(true);
  });
  test('a nav link: yes', () => expect(wantsHeadingFocus(el(true), body)).toBe(true));
  test('a field or a button in the screen: no', () => expect(wantsHeadingFocus(el(false), body)).toBe(false));
  test('an element without closest: no', () => expect(wantsHeadingFocus({}, body)).toBe(false));
});

describe('parseRoute', () => {
  test('empty hash is the camera', () => {
    const r = parseRoute('');
    expect(r.name).toBe('camera');
    expect(r.arg).toBe('');
    expect(parseRoute('#/').name).toBe('camera');
    expect(parseRoute(undefined).name).toBe('camera');
  });
  test('name, arg and params', () => {
    const r = parseRoute('#/recipe/FF6F61?j=abc');
    expect(r.name).toBe('recipe');
    expect(r.arg).toBe('FF6F61');
    expect(r.params.get('j')).toBe('abc');
  });
  test('works without the slash', () => expect(parseRoute('#journal').name).toBe('journal'));
});

describe('titleFor', () => {
  const t = (h) => titleFor(parseRoute(h), 'yarn-dye');
  test('every screen has its own title', () => {
    const all = ['#/', '#/recipe/FF6F61', '#/journal', '#/shelf', '#/shelf/yarn', '#/yarn/new', '#/yarn/y1', '#/add', '#/profile', '#/journal/colors', '#/color/k-1', '#/guide'].map(t);
    expect(new Set(all).size).toBe(all.length);
  });
  test('exact titles', () => {
    expect(t('#/')).toBe('yarn-dye · yarn color to dye recipe');
    expect(t('#/shelf')).toBe('dye shelf · yarn-dye');
    expect(t('#/shelf/yarn')).toBe('yarn shelf · yarn-dye');
    expect(t('#/yarn/new')).toBe('add yarn · yarn-dye');
    expect(t('#/yarn/y1')).toBe('edit yarn · yarn-dye');
    expect(t('#/recipe/AA0000')).toBe('recipe card · yarn-dye');
    expect(t('#/journal')).toBe('journal · yarn-dye');
    expect(t('#/add')).toBe('add a dye · yarn-dye');
    expect(t('#/profile')).toBe('your profile · yarn-dye');
    expect(t('#/journal/colors')).toBe('my colors · yarn-dye');
    expect(t('#/journal/x')).toBe('journal · yarn-dye');
    expect(t('#/color/k-1-abc')).toBe('your color · yarn-dye');
    expect(t('#/nowhere')).toBe('yarn-dye · yarn color to dye recipe');
    expect(t('#/guide')).toBe('guide · yarn-dye');
    expect(t('#/guide/bin')).toBe('guide · yarn-dye');
  });
});

describe('live region', () => {
  const fakeTimers = () => {
    const q = new Map();
    let id = 0;
    return {
      timer: (fn, ms) => (q.set(++id, { fn, ms }), id),
      clear: (i) => q.delete(i),
      q,
      flush() {
        for (const [i, { fn }] of [...q]) (q.delete(i), fn());
      },
    };
  };
  test('says the message after the delay, once', () => {
    const node = { textContent: 'old' };
    const ft = fakeTimers();
    const say = createAnnouncer(node, ft);
    expect(say('Type a number above 0')).toBe(true);
    expect(node.textContent).toBe('');
    expect([...ft.q.values()][0].ms).toBe(LIVE_DELAY);
    ft.flush();
    expect(node.textContent).toBe('Type a number above 0');
  });
  test('quick changes: only the last is said', () => {
    const node = { textContent: '' };
    const ft = fakeTimers();
    const say = createAnnouncer(node, ft);
    say('a');
    say('b');
    expect(ft.q.size).toBe(1);
    ft.flush();
    expect(node.textContent).toBe('b');
  });
  test('empty message is ignored', () => {
    const node = { textContent: 'keep' };
    const ft = fakeTimers();
    expect(createAnnouncer(node, ft)('')).toBe(false);
    expect(node.textContent).toBe('keep');
    expect(ft.q.size).toBe(0);
  });
  test('the same text twice is cleared first, so it is read again', () => {
    const node = { textContent: '' };
    const ft = fakeTimers();
    const say = createAnnouncer(node, ft);
    say('x');
    ft.flush();
    say('x');
    expect(node.textContent).toBe('');
    ft.flush();
    expect(node.textContent).toBe('x');
  });
  test('default delay is 500 ms', () => expect(LIVE_DELAY).toBe(500));
  test('announce uses #live from the document, and fails softly without it', async () => {
    resetAnnouncer();
    expect(announce('hi', { getElementById: () => null })).toBe(false);
    const node = { textContent: '' };
    const doc = { getElementById: (id) => (id === 'live' ? node : null) };
    expect(announce('hi', doc)).toBe(true);
    await new Promise((r) => setTimeout(r, LIVE_DELAY + 30));
    expect(node.textContent).toBe('hi');
    resetAnnouncer();
    expect(announce('x', null)).toBe(false);
  });
});

describe('changeKind (FEEL.md T1 to T3)', () => {
  const r = (h) => parseRoute(h);
  test('tab to tab is instant', () => {
    for (const a of ['#/', '#/journal', '#/shelf']) for (const b of ['#/', '#/journal', '#/shelf']) expect(changeKind(r(a), r(b))).toBe('instant');
  });
  test('the dye and yarn shelf are one tab', () => {
    expect(changeKind(r('#/shelf'), r('#/shelf/yarn'))).toBe('instant');
    expect(changeKind(r('#/shelf/yarn'), r('#/journal'))).toBe('instant');
  });
  test('a push or a pop keeps the fade', () => {
    expect(changeKind(r('#/shelf'), r('#/add'))).toBe('fade');
    expect(changeKind(r('#/shelf/yarn'), r('#/yarn/new'))).toBe('fade');
    expect(changeKind(r('#/recipe/FF6F61'), r('#/'))).toBe('fade');
    expect(changeKind(r('#/'), r('#/recipe/FF6F61'))).toBe('fade');
    expect(changeKind(r('#/'), r('#/profile'))).toBe('fade');
    expect(changeKind(r('#/profile'), r('#/'))).toBe('fade');
  });
  test('a tap in the nav is instant, also from a pushed screen', () => {
    expect(changeKind(r('#/recipe/FF6F61'), r('#/shelf'), { fromNav: true })).toBe('instant');
    expect(changeKind(r('#/yarn/new'), r('#/shelf/yarn'), { fromNav: true })).toBe('instant');
  });
  test('a change that the browser already animated is instant (edge swipe)', () => {
    expect(changeKind(r('#/recipe/FF6F61'), r('#/'), { uaTransition: true })).toBe('instant');
  });
  test('a jump inside the Guide is instant; into or out of it is a push or a pop', () => {
    expect(changeKind(r('#/guide'), r('#/guide/bin'))).toBe('instant');
    expect(changeKind(r('#/guide/bin'), r('#/guide/how-mix'))).toBe('instant');
    expect(changeKind(r('#/'), r('#/guide'))).toBe('fade');
    expect(changeKind(r('#/profile'), r('#/guide/words'))).toBe('fade');
    expect(changeKind(r('#/guide/bin'), r('#/journal'))).toBe('fade');
    expect(changeKind(r('#/guide/bin'), r('#/profile'))).toBe('fade');
    expect(changeKind(null, r('#/guide'))).toBe('fade');
  });
  test('only the Guide owns its scroll and focus', () => {
    expect(ownsView(r('#/guide'))).toBe(true);
    expect(ownsView(r('#/guide/colorway'))).toBe(true);
    for (const h of ['#/', '#/journal', '#/profile', '#/guidex', '#/recipe/guide']) expect(ownsView(r(h))).toBe(false);
    expect(ownsView(null)).toBe(false);
    expect(ownsView(undefined)).toBe(false);
  });
  test('the list of screens', () => {
    expect(ROUTES).toEqual(['camera', 'recipe', 'journal', 'color', 'shelf', 'yarn', 'add', 'profile', 'guide']);
  });
  test('explicit false flags change nothing', () => {
    expect(changeKind(r('#/'), r('#/add'), { fromNav: false, uaTransition: false })).toBe('fade');
  });
  test('isTab', () => {
    expect(TAB_ROUTES).toEqual(['camera', 'journal', 'shelf']);
    expect(isTab(r('#/'))).toBe(true);
    expect(isTab(r('#/recipe/x'))).toBe(false);
    expect(isTab(null)).toBe(false);
    expect(isTab(undefined)).toBe(false);
  });
});
