// Component tests for the keyboard-aware sheet and the shared text field.
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { keyboardState, expectedKeyboard, watchKeyboard, clearKeyboard, lockScroll, ZOOM_EPS, KB_SHIFT, KB_REAL, KB_KEY, SEEN_MIN, IPHONE_SEEN, TEXT_FIELD } from '../src/viewport.js';
import { fieldName, textProps } from '../src/textfield.js';
import { TextInput, TextArea } from '../src/ui/text-fields.jsx';

const events = () => {
  const ls = {};
  return { ls, addEventListener: (k, f) => (ls[k] ||= new Set()).add(f), removeEventListener: (k, f) => ls[k] && ls[k].delete(f), fire: (k, e) => [...(ls[k] || [])].forEach((f) => f(e)) };
};
const fakeVV = (o) => Object.assign(events(), { height: 800, offsetTop: 0, scale: 1 }, o);
function fakeEl(top = 500) {
  const props = {};
  const cls = new Set();
  return Object.assign(events(), { props, cls, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) }, style: { setProperty: (k, v) => (props[k] = v), removeProperty: (k) => delete props[k] }, getBoundingClientRect: () => ({ top }) });
}
// A phone of 390 x 844 px with 800 px for the page. `kept`: what it kept from the last keyboard.
function fakeWin(vv, { kept = null, ...o } = {}) {
  const box = kept ? { [KB_KEY]: JSON.stringify(kept) } : {};
  return { innerHeight: 800, innerWidth: 390, screen: { height: 844 }, navigator: {}, visualViewport: vv, box, writes: 0, localStorage: { getItem: (k) => box[k] ?? null, setItem(k, v) { box[k] = v; } }, ...o };
}
const field = { target: { matches: (q) => q === TEXT_FIELD } };
const button = { target: { matches: () => false } };

describe('keyboardState', () => {
  test('no keyboard: nothing', () => expect(keyboardState(800, { height: 800, offsetTop: 0, scale: 1 })).toEqual([0, 0]));
  test('a keyboard of 336 px', () => expect(keyboardState(800, { height: 464, offsetTop: 0, scale: 1 })).toEqual([336, 0]));
  test('the visible part moved down', () => expect(keyboardState(800, { height: 464, offsetTop: 100.4, scale: 1 })).toEqual([336, 100]));
  test('rounds to whole pixels', () => expect(keyboardState(800, { height: 463.6, offsetTop: 0, scale: 1 })).toEqual([336, 0]));
  test('missing offsetTop and scale count as 0 and 1', () => expect(keyboardState(800, { height: 500 })).toEqual([300, 0]));
  test('a visible part that is higher than the page is not a keyboard', () => expect(keyboardState(800, { height: 830 })).toEqual([0, 0]));
  test('pinch zoom: nothing', () => {
    expect(keyboardState(800, { height: 400, offsetTop: 50, scale: 2 })).toEqual([0, 0]);
    expect(keyboardState(800, { height: 400, offsetTop: 0, scale: 1 + ZOOM_EPS / 2 })).toEqual([400, 0]);
    expect(keyboardState(800, { height: 400, offsetTop: 0, scale: 1 - ZOOM_EPS * 2 })).toEqual([0, 0]);
  });
  test('a phone on its side, with almost nothing over the keyboard: nothing', () => {
    expect(keyboardState(340, { height: 48, offsetTop: 90, scale: 1 })).toEqual([0, 0]);
    expect(keyboardState(500, { height: SEEN_MIN })).toEqual([500 - SEEN_MIN, 0]);
    expect(keyboardState(500, { height: SEEN_MIN - 1 })).toEqual([0, 0]);
  });
  test('bad input: nothing', () => {
    expect(keyboardState(800, null)).toEqual([0, 0]);
    expect(keyboardState(0, { height: 400 })).toEqual([0, 0]);
    expect(keyboardState(800, { height: 0 })).toEqual([0, 0]);
  });
});

describe('expectedKeyboard', () => {
  const iphone = { navigator: { standalone: false } };
  test('no size kept: a guess on an iPhone in portrait, and 0 on another phone', () => {
    expect(expectedKeyboard(fakeWin(fakeVV(), iphone))).toBe(Math.round(800 - 844 * IPHONE_SEEN)); // 403
    expect(expectedKeyboard(fakeWin(fakeVV()))).toBe(0);
    expect(expectedKeyboard(fakeWin(fakeVV(), { ...iphone, innerWidth: 844, innerHeight: 340 }))).toBe(0); // landscape
    expect(expectedKeyboard(fakeWin(fakeVV(), { ...iphone, innerWidth: 820, innerHeight: 1180, screen: { height: 1180 } }))).toBe(0); // iPad
    expect(expectedKeyboard(fakeWin(fakeVV(), { ...iphone, innerWidth: 500 }))).toBe(0);
    expect(expectedKeyboard(fakeWin(fakeVV(), { ...iphone, innerWidth: 499 }))).toBeGreaterThan(0);
  });
  test('the size of the last time, for each width and each mode', () => {
    const kept = { 'tab 390': 464, 'app 390': 500, 'tab 844': 200 };
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept }))).toBe(336);
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept, ...iphone }))).toBe(336); // not the guess
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept, navigator: { standalone: true } }))).toBe(300);
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept, innerWidth: 844, innerHeight: 340 }))).toBe(140);
  });
  test('it keeps the height of the visible part, so a page that is higher (a small Safari bar) still fits', () => {
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept: { 'tab 390': 464 }, innerHeight: 850 }))).toBe(386);
  });
  test('less than a keyboard: 0. A storage that is broken or closed: as with no size', () => {
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept: { 'tab 390': 800 - KB_REAL } }))).toBe(KB_REAL);
    expect(expectedKeyboard(fakeWin(fakeVV(), { kept: { 'tab 390': 801 - KB_REAL } }))).toBe(0);
    for (const getItem of [() => '{', () => 'null', () => { throw new Error('closed'); }]) expect(expectedKeyboard(fakeWin(fakeVV(), { localStorage: { getItem } }))).toBe(0);
    expect(expectedKeyboard(fakeWin(fakeVV(), { localStorage: undefined }))).toBe(0);
  });
});

describe('watchKeyboard', () => {
  // The room after each step, and each move: [room at the move, top].
  function watch(vv, { win = {}, top, ...opt } = {}) {
    const el = fakeEl(top);
    const w = fakeWin(vv, win);
    const moves = [];
    const stop = watchKeyboard(w, el, { onShift: (e, t) => moves.push([e === el && el.props['--kb'], t]), ...opt });
    const to = (o, k = 'resize') => (Object.assign(vv, o), vv.fire(k), el.props['--kb']);
    return { el, w, moves, stop, to };
  }
  const kept = { 'tab 390': 464 };

  test('a sheet with its field in focus has the room from the start, and the keyboard moves nothing', () => {
    const { el, moves, to } = watch(fakeVV(), { win: { kept }, typing: true });
    expect(el.props['--kb']).toBe('336px');
    expect(to({ height: 464 })).toBe('336px');
    expect(moves).toEqual([]);
  });
  test('no keyboard comes: nothing moves', () => {
    const { el, moves, to } = watch(fakeVV(), { win: { kept }, typing: true });
    el.fire('focusin', field);
    expect(to({ height: 800 })).toBe('336px');
    expect(to({ height: 750 })).toBe('336px'); // only the bar of a hardware keyboard
    expect(moves).toEqual([]);
  });
  test('a smaller keyboard moves nothing, a higher one moves the sheet one time by the difference', () => {
    const { moves, to } = watch(fakeVV(), { win: { kept }, typing: true });
    expect(to({ height: 520 })).toBe('336px');
    expect(to({ height: 414 })).toBe('386px'); // emoji
    expect(to({ height: 464 })).toBe('386px');
    expect(moves).toEqual([['386px', 500]]);
  });
  test('Done in a name sheet: the keyboard goes and nothing moves, also when it comes back', () => {
    const { el, moves, to } = watch(fakeVV(), { win: { kept }, typing: true });
    to({ height: 464 });
    expect(to({ height: 800 })).toBe('336px');
    el.fire('focusin', field);
    expect(to({ height: 464 })).toBe('336px');
    expect(moves).toEqual([]);
  });
  test('the keyboard goes in another sheet: the sheet goes to the bottom', () => {
    const { el, moves, to } = watch(fakeVV(), { win: { kept } });
    el.fire('focusin', field);
    expect(moves.splice(0).length).toBe(1);
    to({ height: 464 });
    expect(to({ height: 800 - KB_SHIFT })).toBe('336px');
    expect(moves).toEqual([]);
    expect(to({ height: 801 - KB_SHIFT })).toBe(`${KB_SHIFT - 1}px`);
    expect(to({ height: 800 })).toBeUndefined();
    expect(moves.map((m) => m[0])).toEqual([`${KB_SHIFT - 1}px`, undefined]);
    el.fire('focusin', field); // the user taps the field again
    expect(el.props['--kb']).toBe('336px');
    expect(moves.length).toBe(3);
  });
  test('a sheet with no field in focus: no room, and a tap on a field makes it', () => {
    const { el, moves, to } = watch(fakeVV(), { win: { kept } });
    expect(el.props['--kb']).toBeUndefined();
    el.fire('focusin', button);
    expect(el.props['--kb']).toBeUndefined();
    el.fire('focusin', field);
    expect(el.props['--kb']).toBe('336px');
    to({ height: 464 });
    el.fire('focusin', field); // the next field
    expect(moves).toEqual([['336px', 500]]);
  });
  test('a tap on a field: it takes the focus with no scroll, on a phone with a keyboard', () => {
    const tap = (el, o = {}) => {
      const log = [];
      el.fire('mousedown', { target: { matches: (q) => q === TEXT_FIELD, focus: (x) => log.push(x), ...o }, preventDefault: () => log.push('kept back') });
      return log;
    };
    const { el, to } = watch(fakeVV(), { win: { kept } });
    expect(tap(el)).toEqual(['kept back', { preventScroll: true }]);
    expect(tap(el, { matches: () => false })).toEqual([]); // a button
    to({ height: 801 - KB_SHIFT });
    expect(tap(el).length).toBe(2);
    to({ height: 800 - KB_SHIFT });
    expect(tap(el)).toEqual([]); // the keyboard is there: the next field, or the place of the caret
    el.fire('focusin', field);
    expect(el.props['--kb']).toBe(`${KB_SHIFT}px`);
    expect(tap(watch(fakeVV()).el)).toEqual([]); // a computer
  });
  test('no size kept: the sheet moves when the keyboard comes, and the phone keeps its size', () => {
    const { w, moves, to } = watch(fakeVV(), { typing: true });
    expect(to({ height: 801 - KB_REAL })).toBe(`${KB_REAL - 1}px`);
    expect(w.box).toEqual({});
    to({ height: 800 - KB_REAL });
    expect(JSON.parse(w.box[KB_KEY])).toEqual({ 'tab 390': 800 - KB_REAL });
    expect(to({ height: 463.6 })).toBe('336px');
    expect(JSON.parse(w.box[KB_KEY])).toEqual({ 'tab 390': 464 });
    expect(moves.map((m) => m[0])).toEqual([`${KB_REAL - 1}px`, `${KB_REAL}px`, '336px']);
  });
  test('it keeps the sizes of the other widths, and writes only a new size', () => {
    const all = { 'tab 390': 464, 'app 390': 500 };
    let writes = 0;
    const { w, to } = watch(fakeVV(), { win: { kept: all } });
    const set = w.localStorage.setItem;
    w.localStorage.setItem = (k, v) => (writes++, set(k, v));
    to({ height: 464 });
    expect(writes).toBe(0);
    to({ height: 450 });
    expect(writes).toBe(1);
    expect(JSON.parse(w.box[KB_KEY])).toEqual({ ...all, 'tab 390': 450 });
    w.localStorage.setItem = () => { throw new Error('full'); };
    expect(to({ height: 440 })).toBe('360px');
  });
  test('Safari moves the visible part: the sheet follows in the same frame, with no motion', () => {
    const { moves, to } = watch(fakeVV({ height: 464 }), { top: 200 });
    expect(to({ offsetTop: 120 }, 'scroll')).toBe('216px');
    expect(to({ offsetTop: 400 }, 'scroll')).toBe('-64px');
    expect(to({ offsetTop: 0 }, 'scroll')).toBe('336px');
    expect(moves).toEqual([]);
    to({ offsetTop: 30 }, 'scroll');
    expect(to({ height: 400, offsetTop: 100 })).toBe('300px'); // both at once: on the glass at 200 - 30, so at 170 + 100 in the layout
    expect(moves).toEqual([['300px', 270]]);
  });
  test('while the sheet closes, nothing changes', () => {
    let closing = false;
    const { el, moves, to } = watch(fakeVV(), { win: { kept }, typing: true, busy: () => closing });
    closing = true;
    expect(to({ height: 400 })).toBe('336px');
    clearKeyboard(el);
    el.fire('focusin', field);
    expect(el.props['--kb']).toBeUndefined();
    expect(moves).toEqual([]);
  });
  test('a keyboard that is open at the start is no move', () => {
    const { el, moves } = watch(fakeVV({ height: 464 }));
    expect(el.props['--kb']).toBe('336px');
    expect(moves).toEqual([]);
  });
  test('stop leaves the room until it is cleared, and removes each listener', () => {
    const vv = fakeVV({ height: 464 });
    const { el, stop, to } = watch(vv);
    stop();
    expect([vv.ls.resize.size, vv.ls.scroll.size, el.ls.focusin.size, el.ls.mousedown.size]).toEqual([0, 0, 0, 0]);
    expect(to({ height: 800 })).toBe('336px');
    clearKeyboard(el);
    expect(el.props['--kb']).toBeUndefined();
  });
  test('no onShift: only the variable', () => {
    const vv = fakeVV();
    const el = fakeEl();
    watchKeyboard(fakeWin(vv), el);
    vv.height = 464;
    vv.fire('resize');
    expect(el.props['--kb']).toBe('336px');
  });
  test('no visualViewport or no element: a stop that does nothing', () => {
    watchKeyboard({ innerHeight: 800 }, fakeEl())();
    watchKeyboard({ innerHeight: 800, visualViewport: fakeVV({}) }, null)();
    watchKeyboard(null, fakeEl())();
  });
});

describe('lockScroll', () => {
  test('counts locks: the class stays until the last unlock; an unlock runs once', () => {
    const el = fakeEl();
    const doc = { documentElement: el };
    const a = lockScroll(doc);
    expect(el.cls.has('sheet-lock')).toBe(true);
    const b = lockScroll(doc);
    a();
    a();
    expect(el.cls.has('sheet-lock')).toBe(true);
    b();
    expect(el.cls.has('sheet-lock')).toBe(false);
    const c = lockScroll(doc);
    expect(el.cls.has('sheet-lock')).toBe(true);
    c();
    expect(el.cls.has('sheet-lock')).toBe(false);
  });
  test('no document: does nothing', () => lockScroll(null)());
});

describe('text field', () => {
  test('fieldName has no contact word', () => {
    expect(fieldName('bin-name')).toBe('yd-bin-label');
    expect(fieldName('cname')).toBe('yd-clabel');
    for (const w of ['email', 'e-mail', 'phone', 'tel', 'address', 'street', 'city', 'zip', 'postal', 'country', 'company', 'org', 'NAME'])
      expect(fieldName('my-' + w + '-x')).toBe('yd-my-label-x');
    expect(fieldName('a-name-name')).toBe('yd-a-label-label');
    expect(fieldName()).toBe('yd-field');
    expect(fieldName('hexin')).toBe('yd-hexin');
  });
  test('defaults for a short field', () => {
    const p = textProps({ id: 'color-name', value: 'x' });
    expect(p).toEqual({ type: 'text', autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off', spellcheck: false, enterKeyHint: 'done', id: 'color-name', value: 'x', name: 'yd-color-label' });
  });
  test('an amount has a limit of 8 characters, other text has none', () => {
    expect(textProps({ id: 'yg', inputMode: 'decimal' }).maxLength).toBe(8);
    expect(textProps({ id: 'pct', inputMode: 'numeric' }).maxLength).toBe(8);
    expect(textProps({ id: 'dos', inputMode: 'decimal', maxLength: 6 }).maxLength).toBe(6);
    expect(textProps({ id: 'dos', inputMode: 'decimal', maxLength: undefined }).maxLength).toBe(8);
    expect(textProps({ id: 'x', inputMode: 'text' }).maxLength).toBeUndefined();
    expect(textProps({ id: 'x', maxLength: 40 }).maxLength).toBe(40);
  });
  test('a search field gets the search key', () => {
    const p = textProps({ type: 'search', 'aria-label': 'Find a color' });
    expect(p.type).toBe('search');
    expect(p.enterKeyHint).toBe('search');
    expect(p.name).toBe('yd-Find a color');
  });
  test('a note gets prose help and the enter key', () => {
    const p = textProps({ id: 'entry-note' }, true);
    expect(p.type).toBeUndefined();
    expect(p).toMatchObject({ autoComplete: 'off', autoCorrect: 'on', autoCapitalize: 'sentences', spellcheck: true, enterKeyHint: 'enter', name: 'yd-entry-note' });
  });
  test('the caller wins; a test id names the field when there is no id', () => {
    const p = textProps({ autoComplete: 'given-name', autoCapitalize: 'words', enterKeyHint: 'go', name: 'given-name' });
    expect(p).toMatchObject({ autoComplete: 'given-name', autoCapitalize: 'words', enterKeyHint: 'go', name: 'given-name' });
    expect(textProps({ 'data-testid': 'new-bin-input' }).name).toBe('yd-new-bin-input');
  });
  test('TextInput and TextArea render the element with the ref', () => {
    const r = {};
    const v = TextInput({ id: 'q', inputRef: r, placeholder: 'p' });
    expect(v.type).toBe('input');
    expect(v.ref).toBe(r);
    expect(v.props).toMatchObject({ id: 'q', name: 'yd-q', autoComplete: 'off', enterKeyHint: 'done', placeholder: 'p' });
    expect(v.props.inputRef).toBeUndefined();
    const t = TextArea({ id: 'n' });
    expect(t.type).toBe('textarea');
    expect(t.props.enterKeyHint).toBe('enter');
  });
  test('every text field in src/ui goes through TextInput or TextArea', () => {
    const bad = [];
    for (const f of readdirSync('src/ui').filter((f) => f.endsWith('.jsx'))) {
      const s = readFileSync('src/ui/' + f, 'utf8');
      for (const m of s.matchAll(/<(input|textarea)\b[^>]*?>/gs)) {
        if (f === 'text-fields.jsx' && /textProps/.test(m[0])) continue;
        if (/type="(file|color|checkbox|radio|range)"/.test(m[0])) continue;
        bad.push(f + ': ' + m[0].slice(0, 60));
      }
    }
    expect(bad).toEqual([]);
  });
});
