// Component tests for the frame analyzer (e2e/frames/analyze.mjs).
// Each test makes probe samples by hand: a clean motion gives no flag, and each planted artifact gives its flag.
import { test, expect, describe as group } from 'bun:test';
import { analyzePhase, phases, describe, LIMITS } from '../e2e/frames/analyze.mjs';

const VH = 844;
const H = 500; // panel height
const REST = VH - H;
const ease = (x) => 1 - (1 - x) ** 3;
const flags = (out) => out.map((f) => f.flag);
const has = (out, flag) => flags(out).includes(flag);

// One sample. `parts` is a list of parts as the probe writes them.
const sample = (i, parts, extra = {}) => ({ t: i * 16.7, dialogs: parts.filter((p) => /^dialog\d+$/.test(p.key)).length, screens: 1, lock: false, sy: 0, vt: 0, hash: '#/', parts, ...extra });
const heading = (top = 20, id = 1) => ({ key: 'heading', id, top });
const nav = (top = 780, id = 2) => ({ key: 'nav', id, top });
const dlg = (k, backdrop, cls = '', scroll = 0) => ({ key: 'dialog' + k, cls, scroll, backdrop });
const panel = (k, top, id = 10, h = H) => ({ key: 'panel' + k, id, top, h });
const x = (k, id = 11) => ({ key: 'x' + k, id });

// A clean sheet open: the panel slides up from the bottom and the backdrop follows the shown part.
function sheetOpen(n = 20, map = {}) {
  const out = [sample(0, [heading(), nav()])];
  for (let i = 1; i <= n; i++) {
    const share = ease(i / n);
    const top = REST + H * (1 - share);
    const parts = [heading(), nav(), dlg(0, Number(share.toFixed(3))), panel(0, top), x(0)];
    out.push(sample(i, map[i] ? map[i](parts) : parts, { lock: true }));
  }
  return out;
}
// A clean sheet close: the panel slides down, the backdrop goes with it, then the dialog is gone.
function sheetClose(n = 16, map = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const share = 1 - ease(i / n);
    const top = REST + H * (1 - share);
    const parts = [heading(), nav(), dlg(0, Number(share.toFixed(3)), i ? 'closing' : ''), panel(0, top), x(0)];
    out.push(sample(i, map[i] ? map[i](parts) : parts, { lock: true }));
  }
  out.push(sample(n, [heading(), nav()]));
  return out;
}

group('sheet', () => {
  test('a clean open and a clean close give no flag', () => {
    expect(analyzePhase(sheetOpen(), { kind: 'sheet', phase: 'open', viewportH: VH })).toEqual([]);
    expect(analyzePhase(sheetClose(), { kind: 'sheet', phase: 'close', viewportH: VH })).toEqual([]);
  });

  test('planted: an open with no slide gives pop', () => {
    const s = [sample(0, [heading(), nav()]), sample(1, [heading(), nav(), dlg(0, 1), panel(0, REST), x(0)])];
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(has(out, 'pop')).toBe(true);
  });

  test('a panel that first shows just below the screen is not a pop', () => {
    const s = sheetOpen(20, { 1: (p) => p.map((q) => (q.key === 'panel0' ? { ...q, top: VH - 0.5 } : q)) });
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH }), 'pop')).toBe(false);
  });

  test('planted: an instant close (the panel goes from rest) gives pop', () => {
    const s = [sample(0, [heading(), nav(), dlg(0, 1), panel(0, REST), x(0)]), sample(1, [heading(), nav()])];
    const out = analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH });
    expect(flags(out)).toEqual(['pop']);
    expect(out[0].detail).toContain('no slide out');
  });

  test('a close that leaves from below the screen is not a pop', () => {
    const s = [sample(0, [heading(), nav(), dlg(0, 1), panel(0, REST), x(0)]), sample(1, [heading(), nav(), dlg(0, 0, 'closing'), panel(0, VH)]), sample(2, [heading(), nav()])];
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH }), 'pop')).toBe(false);
  });

  test('planted: one big step gives jump, a step back gives back', () => {
    const tops = [VH, 800, 760, 400, REST, REST + 6, REST];
    const s = [sample(0, [])].concat(tops.map((t, i) => sample(i + 1, [dlg(0, Math.min(1, (VH - t) / H)), panel(0, t)])));
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(out.filter((f) => f.flag === 'jump').map((f) => f.frame)).toEqual([4]);
    expect(out.filter((f) => f.flag === 'back').map((f) => f.frame)).toEqual([6]);
  });

  test('a short motion has no jump check', () => {
    const s = [sample(0, [dlg(0, 1), panel(0, REST)]), sample(1, [dlg(0, 1), panel(0, REST - 30)])];
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH }), 'jump')).toBe(false);
  });

  test('a step back of 2 px or less is not a flag', () => {
    const s = sheetOpen(20, { 10: (p) => p.map((q) => (q.key === 'panel0' ? { ...q, top: REST + H * (1 - ease(9 / 20)) + 2 } : q)) });
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH }), 'back')).toBe(false);
  });

  test('planted: the backdrop gets lighter during an open gives flash', () => {
    const s = sheetOpen(20, { 12: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: 0.1 } : q)) });
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(out.filter((f) => f.flag === 'flash').map((f) => f.frame)).toEqual([12]);
  });

  test('planted: the backdrop gets darker during a close gives flash', () => {
    const s = sheetClose(16, { 8: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: 1 } : q)) });
    expect(analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH }).filter((f) => f.flag === 'flash').map((f) => f.frame)).toEqual([8]);
  });

  test('a dip of the backdrop inside the limit is not a flash', () => {
    const v = ease(11 / 20) - LIMITS.dip + 0.01;
    const s = sheetOpen(20, { 12: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: v } : q)) });
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH }), 'flash')).toBe(false);
  });

  test('a hand-off (a second sheet takes the full backdrop) is not a flash', () => {
    const s = sheetOpen(20, Object.fromEntries([...Array(20)].map((_, i) => [i + 1, (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: 1 } : q)).concat([dlg(1, 0, 'closing'), panel(1, REST + 100, 20)])])));
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(has(out, 'flash')).toBe(false);
    expect(has(out, 'lead')).toBe(false);
    expect(has(out, 'double')).toBe(false);
  });

  test('planted: the backdrop leaves before the panel gives lead', () => {
    const s = sheetClose(16, Object.fromEntries([1, 2, 3, 4].map((i) => [i, (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: 0 } : q))])));
    const out = analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH });
    expect(out.filter((f) => f.flag === 'lead').map((f) => f.frame)).toEqual([1, 2, 3, 4]);
  });

  test('a backdrop that follows within the limit is not a lead', () => {
    const s = sheetOpen(20, { 5: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, backdrop: Math.min(1, q.backdrop + LIMITS.lead / 2) } : q)) });
    expect(has(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH }), 'lead')).toBe(false);
  });

  test('planted: a scrolled dialog or clip gives band', () => {
    const s = sheetOpen(20, { 6: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, scroll: 24 } : q)), 7: (p) => p.concat([{ key: 'clip0', scroll: 3 }]) });
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(out.filter((f) => f.flag === 'band').map((f) => [f.frame, f.detail])).toEqual([
      [6, 'dialog0 scrolled by 24 px'],
      [7, 'clip0 scrolled by 3 px'],
    ]);
  });

  test('planted: two staying dialogs, two screens, or a remade panel give double', () => {
    const two = sheetOpen(20, { 9: (p) => p.concat([dlg(1, 1)]) });
    expect(analyzePhase(two, { kind: 'sheet', phase: 'open', viewportH: VH }).filter((f) => f.flag === 'double').map((f) => f.frame)).toEqual([9]);
    const screens = sheetOpen(20);
    screens[4] = { ...screens[4], screens: 2 };
    expect(flags(analyzePhase(screens, { kind: 'sheet', phase: 'open', viewportH: VH }))).toEqual(['double']);
    const remade = sheetOpen(20, { 15: (p) => p.map((q) => (q.key === 'x0' ? { ...q, id: 99 } : q)) });
    const out = analyzePhase(remade, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([
      ['double', 15],
      ['double', 16],
    ]);
    expect(out[0].detail).toBe('x of the sheet was made again during the open');
  });

  test('the panel under test is found by node id when the dialog index changes', () => {
    const s = sheetOpen(20, { 10: (p) => p.map((q) => (q.key === 'dialog0' ? { ...q, key: 'dialog1' } : q.key === 'panel0' ? { ...q, key: 'panel1' } : q.key === 'x0' ? { ...q, key: 'x1' } : q)).concat([dlg(0, null, 'closing')]) });
    expect(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH })).toEqual([]);
  });

  test('planted: a dialog or the scroll lock left after a close gives stuck', () => {
    const s = sheetClose();
    s[s.length - 1] = sample(16, [heading(), nav(), dlg(0, 0)]);
    expect(flags(analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH })).filter((f) => f === 'stuck')).toEqual(['stuck']);
    const l = sheetClose();
    l[l.length - 1] = sample(16, [heading(), nav()], { lock: true });
    const out = analyzePhase(l, { kind: 'sheet', phase: 'close', viewportH: VH });
    expect(out.map((f) => f.detail)).toEqual(['the page scroll lock is still on after the close']);
  });

  test('planted: the heading or nav bar moves under a sheet gives shift', () => {
    const s = sheetOpen(20, { 3: (p) => p.map((q) => (q.key === 'heading' ? { ...q, top: 22 } : q)), 4: (p) => p.map((q) => (q.key === 'nav' ? { ...q, top: 779.5 } : q)) });
    const out = analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH });
    expect(out.map((f) => [f.flag, f.frame, f.detail])).toEqual([['shift', 3, 'heading moved 2 px under the sheet']]);
  });

  test('a move of the heading on a new screen (hash) or a new node is not a shift', () => {
    const s = sheetOpen(20, { 3: (p) => p.map((q) => (q.key === 'heading' ? { ...q, top: 60, id: 7 } : q)) });
    expect(analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH })).toEqual([]);
    const h = sheetOpen(20);
    h[5] = { ...h[5], hash: '#/guide', parts: h[5].parts.map((q) => (q.key === 'heading' ? { ...q, top: 60 } : q)) };
    expect(analyzePhase(h, { kind: 'sheet', phase: 'open', viewportH: VH })).toEqual([]);
  });

  test('marks are not frames; no frames gives no-frames', () => {
    expect(flags(analyzePhase([{ mark: 'open', t: 0 }], { kind: 'sheet', phase: 'open' }))).toEqual(['no-frames']);
    expect(analyzePhase([{ mark: 'open', t: 0 }, ...sheetOpen()], { kind: 'sheet', phase: 'open', viewportH: VH })).toEqual([]);
  });
});

group('toast', () => {
  const toast = (k, top, op) => ({ key: 'toast' + k, top, bottom: top + 48, op });
  const run = (list, extra = () => []) => list.map((t, i) => sample(i, [heading(), nav(), ...(t ? [toast(0, t[0], t[1])] : []), ...extra(i)]));

  test('a toast that rises and fades in, then fades out, gives no flag', () => {
    expect(analyzePhase(run([null, [716, 0.2], [712, 0.6], [710, 1]]), { kind: 'toast', phase: 'open' })).toEqual([]);
    expect(analyzePhase(run([[710, 1], [712, 0.6], [716, 0.2], null]), { kind: 'toast', phase: 'close' })).toEqual([]);
  });

  test('planted: a toast with no fade in gives pop', () => {
    expect(flags(analyzePhase(run([null, [710, 1], [710, 1]]), { kind: 'toast', phase: 'open' }))).toEqual(['pop']);
  });

  test('planted: a toast with no fade out gives pop', () => {
    const out = analyzePhase(run([[710, 1], [710, 1], null]), { kind: 'toast', phase: 'close' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['pop', 1]]);
  });

  test('a toast left after its close gives stuck; two toasts give double; over the nav bar gives overlap', () => {
    expect(flags(analyzePhase(run([[710, 1], [712, 0.5]]), { kind: 'toast', phase: 'close' }))).toEqual(['stuck']);
    expect(flags(analyzePhase(run([null, [716, 0.2]], (i) => (i ? [toast(1, 600, 1)] : [])), { kind: 'toast', phase: 'open' }))).toEqual(['double']);
    expect(flags(analyzePhase(run([null, [760, 0.3]]), { kind: 'toast', phase: 'open' }))).toEqual(['overlap']);
    expect(analyzePhase(run([null, [760, 0.04]]), { kind: 'toast', phase: 'open' })).toEqual([]);
  });
});

group('fold', () => {
  const fold = (h, op, id = 5) => ({ key: 'fold:meta-grid', id, top: 300, h, op });
  const next = (top, id = 6) => ({ key: 'foldnext:meta-grid', id, top });
  const run = (rows) => rows.map(([f, n, sy], i) => sample(i, [...(f ? [fold(...f)] : []), ...(n === null ? [] : [next(n)])], { sy: sy || 0 }));

  test('a fold that shows clear and moves the content by steps gives no flag', () => {
    expect(analyzePhase(run([[null, 300], [[200, 0], 300], [[200, 0.3], 370], [[200, 0.8], 440], [[200, 1], 500]]), { kind: 'fold', phase: 'open' })).toEqual([]);
  });

  test('planted: a fold that shows at full opacity in one frame gives pop', () => {
    expect(flags(analyzePhase(run([[null, 300], [[200, 1], 300]]), { kind: 'fold', phase: 'open' }))).toEqual(['pop']);
    expect(flags(analyzePhase(run([[[200, 1], 500], [null, 500]]), { kind: 'fold', phase: 'close' }))).toEqual(['pop']);
  });

  test('planted: in a fold inside an open fold, the content under the inner one that jumps gives jump', () => {
    const outer = (h) => ({ key: 'fold:recipe-more', id: 20, top: 100, h, op: 1 });
    const after = { key: 'foldnext:recipe-more', id: 21, top: 900 };
    const rows = [[0, 300], [200, 500], [200, 500]].map(([h, top], i) => sample(i, [outer(1000 + h), after, fold(h, 0), next(top)]));
    expect(flags(analyzePhase(rows, { kind: 'fold', phase: 'open' }))).toEqual(['jump']);
  });

  test('planted: the content under a fold that jumps in one frame gives jump', () => {
    const out = analyzePhase(run([[null, 300], [[200, 0], 500]]), { kind: 'fold', phase: 'open' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['jump', 1]]);
  });

  test('a page scroll is not a jump of the content', () => {
    expect(analyzePhase(run([[[200, 1], 500, 0], [[200, 1], 300, 200]]), { kind: 'fold', phase: 'open' })).toEqual([]);
  });

  test('a small fold has no checks', () => {
    expect(analyzePhase(run([[null, 300], [[30, 1], 330]]), { kind: 'fold', phase: 'open' })).toEqual([]);
  });
});

group('tab and push', () => {
  const run = (ids, extra = {}) => ids.map((id, i) => sample(i, [heading(20, id), nav()], extra[i] || {}));

  test('one change of heading gives no flag', () => {
    expect(analyzePhase(run([1, 1, 2, 2]), { kind: 'tab', phase: 'open' })).toEqual([]);
  });

  test('planted: a screen in between gives double; a view transition on a tab gives flash', () => {
    expect(flags(analyzePhase(run([1, 3, 2]), { kind: 'push', phase: 'open' }))).toEqual(['double']);
    expect(flags(analyzePhase(run([1, 2], { 1: { vt: 1 } }), { kind: 'tab', phase: 'open' }))).toEqual(['flash']);
    expect(analyzePhase(run([1, 2], { 1: { vt: 1 } }), { kind: 'push', phase: 'open' })).toEqual([]);
  });

  test('planted: the nav bar moves gives shift', () => {
    const s = run([1, 2]);
    s[1].parts[1] = nav(790);
    expect(flags(analyzePhase(s, { kind: 'tab', phase: 'open' }))).toEqual(['shift']);
  });
});

group('phases and describe', () => {
  test('phases cuts at the marks', () => {
    const s = [{ t: 0, parts: [] }, { mark: 'open', t: 1 }, { t: 2 }, { mark: 'close', t: 3 }, { t: 4 }, { t: 5 }];
    expect(phases(s)).toEqual({ open: [{ mark: 'open', t: 1 }, { t: 2 }], close: [{ mark: 'close', t: 3 }, { t: 4 }, { t: 5 }] });
  });

  test('describe groups flags of one kind in a row of frames', () => {
    const f = (flag, frame, detail) => ({ flag, frame, t: frame * 10, detail });
    const lines = describe('about', 'open', [f('flash', 4, 'the backdrop went'), f('flash', 5, 'the backdrop went'), f('flash', 7, 'the backdrop went'), f('jump', 8, 'the panel moved')]);
    expect(lines).toEqual([
      'about open: flash at frame 4 (40 ms) (+1 frames): the backdrop went',
      'about open: flash at frame 7 (70 ms): the backdrop went',
      'about open: jump at frame 8 (80 ms): the panel moved',
    ]);
  });
});

// ---- Boundaries, frame numbers and detail texts (mutation run) ----
const only = (out, flag) => out.filter((f) => f.flag === flag);
const T = (i) => i * 16.7;
// One sample of a sheet with an explicit panel top and backdrop. top null: no panel (the dialog is there).
const one = (i, top, b, { cls = '', id = 10, extra = {} } = {}) => sample(i, [heading(), nav(), dlg(0, b, cls), ...(top === null ? [] : [panel(0, top, id)])], extra);
const openRun = (rows) => rows.map(([top, b], i) => (top === undefined ? sample(i, [heading(), nav()]) : one(i, top, b)));
const A = (s, extra = {}) => analyzePhase(s, { kind: 'sheet', phase: 'open', viewportH: VH, ...extra });
const C = (s, extra = {}) => analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH, ...extra });

group('sheet pop and motion limits', () => {
  test('open pop: just under a quarter of the panel height from rest flags, exactly a quarter does not', () => {
    const pop = only(A([sample(0, [heading(), nav()]), one(1, REST + 124, 0.5), one(2, REST, 1)]), 'pop');
    expect(pop).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'the panel showed at 124 px from rest in its first frame (no slide in)' }]);
    expect(only(A([sample(0, [heading(), nav()]), one(1, REST + 0.25 * H, 0.5), one(2, REST, 1)]), 'pop')).toEqual([]);
  });

  test('open pop: a panel that first shows at the bottom edge of the screen is no pop, one pixel above is', () => {
    const run = (top) => only(A([sample(0, [heading(), nav()]), one(1, top, 0), one(2, top, 0)]), 'pop');
    expect(run(VH - 1)).toEqual([]);
    expect(run(VH - 0.5)).toEqual([]);
    expect(run(VH - 1.5).map((f) => f.frame)).toEqual([1]);
  });

  test('close pop: leaves from just under a quarter of the height flags with frame and text; a quarter does not', () => {
    const run = (off) => [one(0, REST, 1), one(1, REST + off, 0.5, { cls: 'closing' }), sample(2, [heading(), nav()])];
    expect(only(C(run(124)), 'pop')).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'the panel left from 124 px below rest (no slide out)' }]);
    expect(only(C(run(0.25 * H)), 'pop')).toEqual([]);
    expect(only(C(run(VH - 1 - REST)), 'pop')).toEqual([]);
  });

  test('close pop: a panel that leaves from the bottom edge of the screen is no pop, one pixel above is', () => {
    const run = (top) => only(C([one(0, top, 0), one(1, top, 0, { cls: 'closing' }), sample(2, [heading(), nav()])]), 'pop');
    expect(run(VH - 1)).toEqual([]);
    expect(run(VH - 0.5)).toEqual([]);
    expect(run(VH - 1.5).map((f) => f.frame)).toEqual([1]);
  });

  test('close pop: a panel that is still there in the last frame is not a pop', () => {
    const s = [one(0, REST, 1), one(1, REST + 20, 0.9, { cls: 'closing' })];
    expect(only(C(s), 'pop')).toEqual([]);
  });

  test('a close whose dialog already has the class closing in the first frame is still analyzed', () => {
    const s = [one(0, REST, 1, { cls: 'closing' }), sample(1, [heading(), nav()])];
    expect(flags(C(s))).toEqual(['pop']);
  });

  test('jump: a step of exactly 40% of the travel is fine, one pixel more is a jump with its text', () => {
    const fine = A(openRun([[undefined], [REST + 100, 0], [REST + 60, 0.4], [REST + 40, 0.6], [REST, 1]]));
    expect(only(fine, 'jump')).toEqual([]);
    const out = only(A(openRun([[undefined], [REST + 100, 0], [REST + 59, 0.41], [REST + 30, 0.7], [REST, 1]])), 'jump');
    expect(out).toEqual([{ flag: 'jump', frame: 2, t: T(2), detail: 'the panel moved -41 px in one frame (41% of 100 px)' }]);
  });

  test('jump: a motion of exactly the minimum travel is checked, a shorter one is not', () => {
    expect(only(A(openRun([[undefined], [REST + 40, 0], [REST, 1]])), 'jump').map((f) => f.frame)).toEqual([2]);
    expect(only(A(openRun([[undefined], [REST + 39, 0], [REST, 1]])), 'jump')).toEqual([]);
  });

  test('back: an open that steps 2 px back is fine, 3 px back flags with text; also on a close', () => {
    const rows = (back) => [[undefined], [REST + 100, 0], [REST + 60, 0.4], [REST + 60 + back, 0.38], [REST + 20, 0.8], [REST, 1]];
    expect(only(A(openRun(rows(2))), 'back')).toEqual([]);
    expect(only(A(openRun(rows(3))), 'back')).toEqual([{ flag: 'back', frame: 3, t: T(3), detail: 'the panel moved 3 px against its direction' }]);
    const close = (back) => [one(0, REST, 1), one(1, REST + 40, 0.8), one(2, REST + 40 - back, 0.8), one(3, REST + 80, 0.4), one(4, REST + 120, 0.1), sample(5, [heading(), nav()])];
    expect(only(C(close(2)), 'back')).toEqual([]);
    expect(only(C(close(3)), 'back')).toEqual([{ flag: 'back', frame: 2, t: T(2), detail: 'the panel moved 3 px against its direction' }]);
  });

  test('the stuck flag names the last frame', () => {
    const s = sheetClose();
    s[s.length - 1] = sample(16, [heading(), nav(), dlg(0, 0)]);
    const out = only(analyzePhase(s, { kind: 'sheet', phase: 'close', viewportH: VH }), 'stuck');
    expect(out).toEqual([{ flag: 'stuck', frame: 16, t: T(16), detail: 'a dialog is still open after the close' }]);
    const l = sheetClose();
    l[l.length - 1] = sample(16, [heading(), nav()], { lock: true });
    expect(only(analyzePhase(l, { kind: 'sheet', phase: 'close', viewportH: VH }), 'stuck')[0].frame).toBe(16);
  });

  test('a sheet phase with no panel and no dialog gives no flag', () => {
    expect(A([sample(0, [heading(), nav()]), sample(1, [heading(), nav()])])).toEqual([]);
  });

  test('a dialog (not a sheet) has no slide checks, but band and stuck still count', () => {
    const s = [sample(0, [heading(), nav()]), one(1, REST, 1, { extra: {} })];
    expect(analyzePhase(s, { kind: 'dialog', phase: 'open', viewportH: VH })).toEqual([]);
    const b = [sample(0, [heading(), nav()]), sample(1, [heading(), nav(), dlg(0, 1, '', 5), panel(0, REST)])];
    expect(flags(analyzePhase(b, { kind: 'dialog', phase: 'open', viewportH: VH }))).toEqual(['band']);
    const c = [one(0, REST, 1), sample(1, [heading(), nav(), dlg(0, 0)])];
    expect(flags(analyzePhase(c, { kind: 'dialog', phase: 'close', viewportH: VH }))).toEqual(['stuck']);
  });

  test('the sheet checks do not run for other kinds (toast, fold, tab)', () => {
    const s = [one(0, REST, 1, { extra: { lock: true } }), sample(1, [heading(), nav(), dlg(0, 1, '', 9)], { lock: true })];
    for (const kind of ['toast', 'fold', 'tab']) expect(analyzePhase(s, { kind, phase: 'close' })).toEqual([]);
  });
});

group('sheet backdrop', () => {
  const REST3 = [REST, REST, REST, REST];
  const run = (bs, phase = 'open') => {
    const s = bs.map((b, i) => (b === undefined ? sample(i, [heading(), nav()]) : one(i, REST, b)));
    return analyzePhase(s, { kind: 'sheet', phase, viewportH: VH });
  };

  test('flash on an open: a drop of exactly the limit is fine, a little more flags with text', () => {
    expect(only(run([0.8, 0.8 - LIMITS.dip, 0.9]), 'flash')).toEqual([]);
    const out = only(run([0.8, 0.8 - LIMITS.dip - 0.01]), 'flash');
    expect(out).toEqual([{ flag: 'flash', frame: 1, t: T(1), detail: `the backdrop went lighter from 0.8 to ${0.8 - LIMITS.dip - 0.01} while a sheet opened` }]);
  });

  test('flash on a close: a rise of exactly the limit is fine, a little more flags with text', () => {
    expect(only(run([0.2, 0.2 + LIMITS.dip, 0.1], 'close'), 'flash')).toEqual([]);
    const out = only(run([0.2, 0.2 + LIMITS.dip + 0.01], 'close'), 'flash');
    expect(out).toEqual([{ flag: 'flash', frame: 1, t: T(1), detail: `the backdrop went darker from 0.2 to ${0.2 + LIMITS.dip + 0.01} while a sheet closed` }]);
  });

  test('a slow lightening in steps under the limit that adds up past it flags once the sum is past', () => {
    expect(only(run([0.8, 0.7, 0.6, 0.5]), 'flash').map((f) => [f.frame, f.detail])).toEqual([
      [2, 'the backdrop went lighter from 0.8 to 0.6 while a sheet opened'],
      [3, 'the backdrop went lighter from 0.8 to 0.5 while a sheet opened'],
    ]);
    expect(only(run([0.2, 0.3, 0.4, 0.5], 'close'), 'flash').map((f) => f.frame)).toEqual([2, 3]);
  });

  test('an unreadable backdrop in one frame is skipped and the peak stays', () => {
    expect(only(run([0.8, null, 0.5]), 'flash').map((f) => f.frame)).toEqual([2]);
    expect(only(run([0.8, null, 0.9]), 'flash')).toEqual([]);
  });

  test('a backdrop that was there in the first frame without a panel counts as the peak', () => {
    const s = [sample(0, [heading(), nav(), dlg(0, 0.9)]), one(1, REST, 0.5), one(2, REST, 0.9)];
    expect(only(A(s), 'flash').map((f) => f.frame)).toEqual([1]);
  });

  test('a backdrop that has no value (undefined) is skipped like null', () => {
    const s = [one(0, REST, 0.8), sample(1, [heading(), nav(), { key: 'dialog0', cls: '', scroll: 0 }, panel(0, REST)]), one(2, REST, 0.5)];
    expect(only(A(s), 'flash').map((f) => f.frame)).toEqual([2]);
    const s2 = [one(0, REST, 0.8), sample(1, [heading(), nav(), { key: 'dialog0', cls: '', scroll: 0 }, panel(0, REST)]), one(2, REST, 0.9)];
    expect(only(A(s2), 'flash')).toEqual([]);
  });

  test('unreadable backdrop (null or missing) in some or all frames gives no flash and no lead', () => {
    const tops = [REST + 200, REST + 150, REST + 100, REST + 50, REST];
    const mk = (bs) => tops.map((t, i) => (bs[i] === 'none' ? sample(i, [heading(), nav(), { key: 'dialog0', cls: '', scroll: 0 }, panel(0, t)]) : one(i, t, bs[i])));
    const sh = [0, 0.25, 0.5, 0.75, 1];
    expect(A(mk([0, 0.25, null, 0.75, 1]))).toEqual([]);
    expect(A(mk([null, null, null, null, null]))).toEqual([]);
    expect(A(mk(['none', 'none', 'none', 'none', 'none']))).toEqual([]);
    expect(A(mk(sh))).toEqual([]);
  });

  test('lead: a difference of exactly the limit is fine, more flags with frame, time and text', () => {
    const tops = [REST + 40, REST + 20, REST];
    const mk = (b0, b1) => tops.map((t, i) => one(i, t, [b0, b1, 1][i]));
    expect(only(A(mk(0.3, 0.5)), 'lead')).toEqual([]);
    expect(only(A(mk(0, 0.81)), 'lead')).toEqual([{ flag: 'lead', frame: 1, t: T(1), detail: 'the backdrop was 0.81 while 50% of the panel showed' }]);
  });

  test('lead: a travel of exactly the minimum is checked, a shorter one is not', () => {
    const mk = (span) => [one(0, REST + span, 1), one(1, REST + span / 2, 0.5), one(2, REST, 1)];
    expect(only(A(mk(40)), 'lead').map((f) => f.frame)).toEqual([0]);
    expect(only(A(mk(39)), 'lead')).toEqual([]);
  });

  test('lead is not checked while a second dialog is open (a hand-off)', () => {
    const s = [one(0, REST + 100, 1), sample(1, [heading(), nav(), dlg(0, 1), panel(0, REST + 50), dlg(1, 1, 'closing')]), one(2, REST, 1)];
    expect(only(A(s), 'lead').map((f) => f.frame)).toEqual([0]);
  });

  test('a hand-off on an open: an old closing dialog listed first slides down, the new sheet slides up: no flag', () => {
    const n = 10;
    const out = [sample(0, [heading(), nav(), dlg(0, 1, 'closing'), panel(0, REST, 20)])];
    for (let i = 1; i <= n; i++) {
      const share = ease(i / n);
      out.push(sample(i, [heading(), nav(), dlg(0, 1, 'closing'), panel(0, REST + H * share, 20), dlg(1, Number(share.toFixed(3))), panel(1, REST + H * (1 - share), 10), x(1, 11)], { lock: true }));
    }
    // The old one is gone at the end of the open.
    expect(A(out.slice(1))).toEqual([]);
    expect(A(out)).toEqual([]);
  });

  test('the sheet under test is the one whose dialog is not closing, even when it is listed second', () => {
    const s = [0, 1, 2, 3, 4].map((i) => sample(i, [heading(), nav(), dlg(0, 1, 'closing'), panel(0, REST + 50 * i, 20), dlg(1, 1), panel(1, REST + 300 - 75 * i, 10)]));
    // panel0 moves down (a clean close of the old sheet): if it were the one under test, the open would flag a back and a pop.
    expect(A(s)).toEqual([]);
  });
});

group('layout shift', () => {
  test('a heading or nav bar that moves exactly the limit is fine, a little more flags (sheet)', () => {
    const mv = (d) => sheetOpen(20, { 5: (p) => p.map((q) => (q.key === 'heading' ? { ...q, top: 20 + d } : q)) });
    expect(A(mv(LIMITS.shift))).toEqual([]);
    expect(A(mv(-LIMITS.shift))).toEqual([]);
    expect(A(mv(1.5)).map((f) => [f.flag, f.frame, f.detail])).toEqual([['shift', 5, 'heading moved 2 px under the sheet']]);
  });

  test('a heading that moves under a toast gives shift with the kind in the text', () => {
    const s = [0, 1, 2].map((i) => sample(i, [heading(i === 2 ? 30 : 20), nav()]));
    expect(analyzePhase(s, { kind: 'toast', phase: 'open' })).toEqual([{ flag: 'shift', frame: 2, t: T(2), detail: 'heading moved 10 px under the toast' }]);
  });
});

group('toast limits', () => {
  const toast = (top, op, k = 0) => ({ key: 'toast' + k, top, bottom: top + 48, op });
  const run = (list, navTop = 780) => list.map((t, i) => sample(i, [heading(), nav(navTop), ...(t ? [toast(...t)] : [])]));
  const O = (l) => analyzePhase(run(l), { kind: 'toast', phase: 'open' });
  const Cl = (l) => analyzePhase(run(l), { kind: 'toast', phase: 'close' });

  test('overlap: the toast bottom exactly 1 px over the nav top is fine, more flags with the amount', () => {
    expect(O([null, [733, 0.5]])).toEqual([]);
    expect(O([null, [732, 0.5]])).toEqual([]);
    expect(O([null, [735, 0.5]])).toEqual([{ flag: 'overlap', frame: 1, t: T(1), detail: 'the toast covers the nav bar by 3 px' }]);
  });

  test('overlap: an opacity of exactly 0.05 is invisible, a little more is not', () => {
    expect(O([null, [760, 0.05]])).toEqual([]);
    expect(flags(O([null, [760, 0.06]]))).toEqual(['overlap']);
  });

  test('open pop: opacity exactly 0.9 is fine, more flags; it needs a move of less than 2 px', () => {
    expect(O([null, [710, 0.9], [710, 1]])).toEqual([]);
    expect(O([null, [710, 0.91], [710, 1]])).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'the toast showed at full opacity in its place in its first frame' }]);
    expect(flags(O([null, [711.9, 0.95], [710, 1]]))).toEqual(['pop']);
    expect(O([null, [712, 0.95], [710, 1]])).toEqual([]);
  });

  test('open pop: a toast already there in the very first frame is checked', () => {
    expect(O([[710, 1], [710, 1]]).map((f) => [f.flag, f.frame])).toEqual([['pop', 0]]);
  });

  test('close pop: gone after frame 0 gives pop at frame 0; opacity exactly 0.5 is fine', () => {
    expect(Cl([[710, 1], null, null])).toEqual([{ flag: 'pop', frame: 0, t: T(0), detail: 'the toast left at opacity 1 (no fade out)' }]);
    expect(Cl([[710, 1], [712, 0.5], null])).toEqual([]);
    expect(Cl([[710, 1], [712, 0.51], null, null])).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'the toast left at opacity 0.51 (no fade out)' }]);
  });

  test('stuck: the toast left after its close names the last frame', () => {
    expect(Cl([[710, 1], [712, 0.4], [714, 0.2]])).toEqual([{ flag: 'stuck', frame: 2, t: T(2), detail: 'the toast is still there after its close' }]);
  });

  test('double and band: two toasts name the frame and text; a scrolled dialog is no band in a toast phase', () => {
    const s = [sample(0, [heading(), nav(), toast(710, 0.2)]), sample(1, [heading(), nav(), toast(710, 0.4), toast(600, 1, 1), dlg(0, 1, '', 8)])];
    expect(analyzePhase(s, { kind: 'toast', phase: 'open' })).toEqual([{ flag: 'double', frame: 1, t: T(1), detail: 'two toasts at once' }]);
  });
});

group('fold limits', () => {
  const fold = (h, op, id = 5) => ({ key: 'fold:meta-grid', id, top: 300, h, op });
  const next = (top, id = 6) => ({ key: 'foldnext:meta-grid', id, top });
  const run = (rows) => rows.map(([f, n, sy], i) => sample(i, [...(f ? [fold(...f)] : []), ...(n === null || n === undefined ? [] : [next(n)])], { sy: sy || 0 }));
  const F = (rows) => analyzePhase(run(rows), { kind: 'fold', phase: 'open' });

  test('a fold of exactly the minimum height is checked, a smaller one is not', () => {
    expect(F([[null, 300], [[40, 1], 300]])).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'fold:meta-grid showed at opacity 1 in one frame' }]);
    expect(F([[null, 300], [[39, 1], 300]])).toEqual([]);
  });

  test('a height change of exactly 0.6 of the full height is fine, a pixel more flags', () => {
    expect(F([[[40, 1], 300], [[100, 1], 300]])).toEqual([]);
    expect(flags(F([[[39, 1], 300], [[100, 1], 300]]))).toEqual(['pop']);
  });

  test('opacity exactly at the limit is fine, more flags; a fold that goes names the opacity of the old frame', () => {
    expect(F([[null, 300], [[200, LIMITS.fadeAtJump], 300]])).toEqual([]);
    expect(F([[null, 300], [[200, 0.21], 300]])[0].detail).toBe('fold:meta-grid showed at opacity 0.21 in one frame');
    const out = analyzePhase(run([[[200, 0.5], 300], [null, 300]]), { kind: 'fold', phase: 'close' });
    expect(out).toEqual([{ flag: 'pop', frame: 1, t: T(1), detail: 'fold:meta-grid went at opacity 0.5 in one frame' }]);
  });

  test('a next element that appears or goes in the middle does not crash and is not a jump', () => {
    expect(F([[[200, 1], 300], [[200, 1], null], [[200, 1], 300], [[200, 1], 300]])).toEqual([]);
    expect(F([[[200, 1], null], [[200, 1], 300], [[200, 1], 300]])).toEqual([]);
  });

  test('a page scroll from 100 to 300 that moves the content by the same amount is no jump', () => {
    expect(F([[[200, 1], 500, 100], [[200, 1], 300, 300]])).toEqual([]);
    expect(F([[[200, 1], 500, 100], [[200, 1], 100, 300]]).map((f) => f.flag)).toEqual(['jump']);
  });

  test('jump: exactly 0.4 of the full height is fine, more flags with text; a full height under the minimum has no check', () => {
    expect(F([[[40, 1], 300], [[40, 1], 316]])).toEqual([]);
    expect(F([[[40, 1], 300], [[40, 1], 317]])).toEqual([{ flag: 'jump', frame: 1, t: T(1), detail: 'the content under fold:meta-grid moved 17 px in one frame' }]);
    expect(F([[[39, 1], 300], [[39, 1], 330]])).toEqual([]);
  });
});

group('two folds on one screen', () => {
  const f = (id, h, op) => ({ key: 'fold:' + id, id: id.length, top: 300, h, op });
  const n = (id, top) => ({ key: 'foldnext:' + id, id: 50 + id.length, top });
  // Color data is open from the start and does not move. The user opens recipe settings under it.
  const frames = (op, top) => [[f('meta-grid', 90, 1), n('meta-grid', 900)], [f('meta-grid', 90, 1), f('settings', 200, op), n('meta-grid', 900), n('settings', top)], [f('meta-grid', 90, 1), f('settings', 200, 1), n('meta-grid', 900), n('settings', 600)]].map((parts, i) => sample(i, parts));

  test('the fold that opens is followed, not the first one', () => {
    expect(analyzePhase(frames(0, 600), { kind: 'fold', phase: 'open' })).toEqual([]);
    expect(analyzePhase(frames(1, 600), { kind: 'fold', phase: 'open' }).map((x) => x.detail)).toEqual(['fold:settings showed at opacity 1 in one frame']);
    expect(analyzePhase(frames(0, 400), { kind: 'fold', phase: 'open' }).map((x) => x.detail)).toEqual(['the content under fold:settings moved 200 px in one frame']);
  });

  test('the fold that closes is followed', () => {
    expect(analyzePhase(frames(1, 600).reverse().map((s, i) => ({ ...s, t: T(i) })), { kind: 'fold', phase: 'close' }).map((x) => x.detail)).toEqual(['fold:settings went at opacity 1 in one frame']);
  });
});

group('tab and push texts', () => {
  const run = (ids, extra = {}) => ids.map((id, i) => sample(i, [heading(20, id), nav()], extra[i] || {}));

  test('a screen in between names the last frame and the number of changes', () => {
    expect(analyzePhase(run([1, 3, 2, 2]), { kind: 'push', phase: 'open' })).toEqual([{ flag: 'double', frame: 3, t: T(3), detail: 'the screen heading changed 2 times' }]);
    expect(analyzePhase(run([1, 3, 4, 2]), { kind: 'tab', phase: 'open' })[0].detail).toBe('the screen heading changed 3 times');
  });

  test('a view transition on a tab names its frame', () => {
    expect(analyzePhase(run([1, 2], { 1: { vt: 1 } }), { kind: 'tab', phase: 'open' })).toEqual([{ flag: 'flash', frame: 1, t: T(1), detail: 'a view transition ran on a tab swap (FEEL.md T1)' }]);
  });

  test('the nav bar moving exactly the limit is fine, more flags with the amount', () => {
    const mv = (d) => {
      const s = run([1, 2]);
      s[1].parts[1] = nav(780 + d);
      return analyzePhase(s, { kind: 'tab', phase: 'open' });
    };
    expect(mv(1)).toEqual([]);
    expect(mv(10)).toEqual([{ flag: 'shift', frame: 1, t: T(1), detail: 'the nav bar moved 10 px' }]);
    expect(mv(-10)[0].detail).toBe('the nav bar moved -10 px');
  });
});

group('dye: another mix in the dye jar', () => {
  // Layer 0 keeps its dye, layer 1 fades from pink to red, and everything stays in its place.
  const PINK = [240, 0, 140];
  const RED = [160, 40, 80];
  const dye = (k, top, rgb) => ({ key: 'dye' + k, id: 1 + k, top, h: 80, rgb });
  const box = (key, top, h = 60) => ({ key, id: 50 + top, top, h });
  const jar = (rgb) => [box('glass', 60, 216), dye(0, 100, [255, 255, 0]), dye(1, 180, rgb), box('line0', 60, 100), box('line1', 160, 100), box('mix0', 400), box('mix1', 460)];
  const mid = (t) => PINK.map((v, i) => v + (RED[i] - v) * t);
  const film = (ways, map = {}) => [sample(0, jar(PINK)), ...ways.map((t, i) => sample(i + 1, map[i] ? map[i](jar(mid(t))) : jar(mid(t))))];
  const calm = Array.from({ length: 21 }, (_, i) => ease(i / 20));
  const run = (s) => analyzePhase(s, { kind: 'dye', phase: 'open' });
  const at = (k, f) => (parts) => parts.map((p) => (p.key === k ? { ...p, ...f(p) } : p));

  test('a calm fade gives no flag, and so does a mix with the same dyes', () => {
    expect(run(film(calm))).toEqual([]);
    expect(run([sample(0, jar(PINK)), sample(1, jar(PINK))])).toEqual([]);
  });
  test('pop: the new color is there at once, or most of it in one frame', () => {
    const [f, ...more] = run(film([1, 1]));
    expect(more).toEqual([]);
    expect(f).toMatchObject({ flag: 'pop', frame: 1 });
    expect(f.detail).toContain('dye1 went 100% of the way');
    expect(flags(run(film([0.1, 0.55, 0.9, 1])))).toEqual(['pop']);
    expect(run(film([0.38, 0.76, 1]))).toEqual([]);
  });
  test('back: the old color comes back in the middle', () => {
    const [f, ...more] = run(film([0.3, 0.6, 0.5, 0.8, 1]));
    expect(more).toEqual([]);
    expect([f.flag, f.detail]).toEqual(['back', 'dye1 went 10% back to its old color']);
    expect(run(film([0.3, 0.6, 0.58, 0.8, 1]))).toEqual([]);
  });
  test('shift: the glass, a layer, a dye line or a row moves or gets another height', () => {
    for (const key of ['glass', 'dye0', 'line1', 'mix1']) {
      expect(flags(run(film(calm, { 5: at(key, (p) => ({ top: p.top - 2 })) })))).toEqual(['shift']);
      expect(flags(run(film(calm, { 5: at(key, (p) => ({ h: p.h + 2 })) })))).toEqual(['shift']);
      expect(run(film(calm, { 5: at(key, (p) => ({ top: p.top - 1, h: p.h + 1 })) }))).toEqual([]);
    }
  });
  test('shift: the message says the part and how far', () => {
    const [a] = run(film(calm, { 5: at('line1', (p) => ({ top: p.top - 3 })) }));
    const [b] = run(film(calm, { 5: at('glass', (p) => ({ h: p.h + 35 })) }));
    expect([a.detail, b.detail]).toEqual(['line1 moved -3 px while the mix changed', 'glass got 35 px higher while the mix changed']);
  });
  test('shift: the place on the page counts, so a scroll with the tap is no shift', () => {
    const scrolled = (parts, sy) => ({ ...sample(9, parts.map((p) => ({ ...p, top: p.top - 40 }))), sy });
    expect(run([...film(calm), scrolled(jar(RED), 40)])).toEqual([]);
    expect(new Set(flags(run([...film(calm), scrolled(jar(RED), 0)])))).toEqual(new Set(['shift']));
    // The rows move on the page, and the app scrolls to hide it.
    const late = film(calm).map((s, i) => (i < 5 ? { ...s, sy: 100 } : { ...s, sy: 136, parts: s.parts.map((p) => (/^mix/.test(p.key) ? p : { ...p, top: p.top - 36 })) }));
    expect(new Set(run(late).map((f) => f.detail.split(' ')[0]))).toEqual(new Set(['mix0', 'mix1']));
  });
  test('shift: a part that goes away for a frame', () => {
    const [f] = run(film(calm, { 5: (parts) => parts.filter((p) => p.key !== 'line1') }));
    expect(f).toMatchObject({ flag: 'shift', frame: 6 });
    expect(f.detail).toContain('line1 is not there');
    // A layer that is not there has no color, and the check goes on after it.
    expect(flags(run(film(calm, { 5: (parts) => parts.filter((p) => p.key !== 'dye1') })))).toEqual(['shift']);
  });
  test('a layer that was not there at the start has no old color', () => {
    const s = film(calm);
    s[0].parts = s[0].parts.filter((p) => p.key !== 'dye1');
    expect(run(s)).toEqual([]);
  });
});
