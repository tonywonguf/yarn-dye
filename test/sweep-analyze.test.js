// The flags of the sweep (e2e/sweep/analyze.mjs), on recordings that are made by hand.
import { describe, expect, test } from 'bun:test';
import { change, events, flags, judge, label, part, paths, places, pressed, redrawn, runs, ways } from '../e2e/sweep/analyze.mjs';
import { group, summary, triage } from '../e2e/sweep/report.mjs';

const el = (more = {}) => ({ tag: 'p', cls: '', words: 'text', control: false, inside: 0, frame: 0, isFrame: false, site: '', up: 0, fixed: false, live: false, ...more });
// frames: a list of { id: 'left top width height' or null }, with sy, sx, wide, hash, text and soft of a frame when it has them.
function rec(meta, frames, marks = []) {
  const keep = { sy: 0, sx: 0, hash: '#/', wide: 0 };
  const here = new Set();
  return {
    meta,
    marks,
    shifts: [],
    frames: frames.map((f, i) => {
      const { text = {}, soft = {}, ...boxes } = f;
      for (const k of Object.keys(keep)) {
        if (k in f) keep[k] = f[k];
        delete boxes[k];
      }
      const gone = Object.keys(boxes).filter((n) => boxes[n] === null && here.delete(n)).map(Number);
      const box = Object.fromEntries(Object.entries(boxes).filter(([n, b]) => b && here.add(n)));
      return { t: 100 + i * 16, ...keep, box, soft, text, gone };
    }),
  };
}
const still = (n, box = {}) => [box, ...Array(n - 1).fill(0).map(() => ({}))];
const at = (top, left = 10, w = 100, h = 20) => `${left} ${top} ${w} ${h}`;
const kinds = (list) => list.map((e) => e.flag);

describe('paths, ways and runs', () => {
  test('a box keeps its last place until it goes', () => {
    const r = rec({ 1: el() }, [{ 1: at(5) }, {}, { 1: null }, { 1: at(9) }]);
    expect(paths(r)[1]).toEqual([[10, 5, 100, 20], [10, 5, 100, 20], null, [10, 9, 100, 20]]);
  });
  test('the page carries its boxes with its scroll, a sheet carries what is in it, a fixed box has no carrier', () => {
    const meta = { 1: el(), 2: el({ isFrame: true, fixed: true }), 3: el({ frame: 2 }), 4: el({ fixed: true }), 5: el({ frame: 9 }) };
    const w = ways(rec(meta, [{ 1: at(50), 2: at(300, 0), 3: at(310), 4: at(600), 5: at(1) }, { sy: 30, sx: 2, 1: at(20, 8), 2: at(200, 0), 3: at(210), 4: at(596) }]));
    expect(w[1][1]).toEqual(w[1][0]);
    expect(w[3][1]).toEqual(w[3][0]);
    expect([w[4][0], w[4][1]]).toEqual([[10, 600, 110, 620], [10, 596, 110, 616]]);
    expect(w[5]).toEqual([null, null]); // its sheet does not show
  });
  test('a box that stays on the glass does not move, also when its page or its sheet does', () => {
    const meta = { 1: el(), 2: el({ isFrame: true, fixed: true }), 3: el({ frame: 2 }) };
    const w = ways(rec(meta, [{ sy: 90, 1: at(50), 2: at(300, 0), 3: at(310) }, { sy: 0, 1: at(50), 2: at(200, 0), 3: at(310) }, { 1: at(47) }]));
    expect(w[1].map((b) => b[1])).toEqual([50, 50, 47]);
    expect(w[3].map((b) => b[1])).toEqual([310, 310, 310]);
  });
  test('a box that is there again starts at its new place', () => {
    const w = ways(rec({ 1: el() }, [{ 1: at(5) }, { 1: at(8) }, { 1: null }, { 1: at(90) }, { 1: at(92.5) }]));
    expect(w[1].map((b) => b && b[1])).toEqual([5, 8, null, 90, 92.5]);
  });
  test('a soft move shows a box on its way: its place in the layout is without that move', () => {
    const r = rec({ 1: el(), 2: el() }, [{ 1: at(5), 2: at(50) }, { soft: { 1: '3 -40' } }, { 1: at(15) }, { 1: null }, { 1: at(45), soft: { 1: '0 0' } }]);
    expect(places(r)).toEqual({ 1: [[10, 5, 100, 20], [7, 45, 100, 20], [7, 55, 100, 20], null, [10, 45, 100, 20]] });
  });
  const p = (...tops) => tops.map((t) => (t === null ? null : [0, t, 100, t + 20]));
  test('one motion with one still frame in it, and two motions', () => {
    expect(runs(p(0, 0, 5, 5, 9, 9, 9, 9))).toEqual([{ from: 1, to: 4, frames: 2 }]);
    expect(runs(p(0, 5, 5, 5, 0))).toEqual([{ from: 0, to: 1, frames: 1 }, { from: 3, to: 4, frames: 1 }]);
  });
  test('a box that goes away ends the run, and a part of a pixel is no change', () => {
    expect(runs(p(0, 4, null, 9, 9.2, 9.4))).toEqual([{ from: 0, to: 1, frames: 1 }]);
    expect(runs(p(0, null, 4, 5))).toEqual([{ from: 2, to: 3, frames: 1 }]);
    expect(runs(p(0, 0.4))).toHaveLength(1);
    // The slow end of a soft motion is a part of it, but a slow drift after it is not a new one.
    expect(runs(p(0, 5, 8, 9, 9.2, 9.4, 10, 10))).toEqual([{ from: 0, to: 6, frames: 4 }]);
    expect(runs(p(0, 5, 5, 5, 5.2, 5.2))).toEqual([{ from: 0, to: 1, frames: 1 }]);
    expect(runs(p(0, 5, 5, 5.2, 5.2))).toEqual([{ from: 0, to: 3, frames: 1 }]);
    expect(runs(p(0, 0.2, 0.4))).toEqual([]);
  });
  test('the way of the pressed control: only what its two sides go together', () => {
    expect(pressed([[0, 0, 100, 50], [3, 1, 97, 49], [3, 61, 97, 109], [0, 60, 100, 110]])).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [0, 60, 0, 60], [0, 60, 0, 60]]);
    expect(pressed([[0, 0, 100, 50], [5, 0, 108, 50], [5, 0, 120, 50]])).toEqual([[0, 0, 0, 0], [5, 0, 5, 0], [5, 0, 5, 0]]); // its text got longer: not a move
    expect(pressed([[10, 20, 60, 70], [4, 12, 50, 65]])).toEqual([[0, 0, 0, 0], [-6, -5, -6, -5]]);
    expect(pressed([null, [0, 0, 9, 9], [1, 1, 10, 10], null, [5, 5, 14, 14], [6, 5, 15, 14]])).toEqual([null, [0, 0, 0, 0], [1, 1, 1, 1], null, [0, 0, 0, 0], [1, 0, 1, 0]]);
  });
  test('a change of the size is a change', () => expect(runs([[0, 0, 100, 20], [0, 0, 112, 20]])).toEqual([{ from: 0, to: 1, frames: 1 }]));
});

describe('change: what a box did', () => {
  test('both sides go the same way: a move, by its left and top side', () => {
    expect(change([5, 0, 5, 0])).toEqual({ move: 5, size: 0 });
    expect(change([0, -8, 0, -6])).toEqual({ move: -8, size: 2 });
    expect(change([3, -8, 3, -8]).move).toBe(-8);
  });
  test('it gets wider at its place: no move, but another size', () => {
    expect(change([0, 0, 12, 0])).toEqual({ move: 0, size: 12 });
    expect(change([0, 0, 0, -9])).toEqual({ move: 0, size: -9 });
  });
  test('its left or top side goes and its other side stays: what is in it moves', () => {
    expect(change([24, 0, 0, 0]).move).toBe(24);
    expect(change([0, 7, 0, 0]).move).toBe(7);
  });
  test('free: a new text, or a press, can change the size at the place from each side', () => {
    expect(change([-30, 0, 0, 0], true)).toEqual({ move: 0, size: 0 });
    expect(change([-4, 2, 4, -2], true)).toEqual({ move: 0, size: 0 });
    expect(change([9, 0, 21, 0], true).move).toBe(9);
    expect(change([-21, 0, -9, 0], true).move).toBe(-9);
  });
});

test('redrawn: the frames of the new screen, from its title', () => {
  const meta = { 1: el({ tag: 'h1' }), 2: el(), 3: el({ tag: 'h1' }) };
  const go = (...after) => [...redrawn(rec(meta, [{ 1: at(5), text: { 1: 'journal' } }, {}, { hash: '#/shelf' }, ...after]))];
  expect(go({ text: { 2: 'x' } }, {}, { text: { 1: 'shelf' } }, {}, {}, {})).toEqual([5, 6, 7]);
  expect(go({}, { 1: null }, {}, {}, {})).toEqual([4, 5, 6]);
  expect(go({ text: { 3: 'shelf' } }, {}, {}, {})).toEqual([3, 4, 5]);
  expect(go({}, {}, {}, {})).toEqual([2, 3, 4]); // no title: the frame of the address
  expect(go(...still(56), { text: { 1: 'late' } }, {}, {})).toEqual([59, 60, 61]);
  expect(go(...still(59), { text: { 1: 'too late' } })).toEqual([2, 3, 4]);
  expect([...redrawn(rec(meta, [{ 1: at(5) }, { text: { 1: 'other' } }]))]).toEqual([]); // the same screen
});

describe('flags', () => {
  const press = [{ name: 'own', at: 0, id: 7 }, { name: 'down', at: 2, id: 0 }, { name: 'up', at: 8, id: 0 }];
  const base = { 1: el(), 7: el({ tag: 'button', control: true }), 8: el({ up: 7 }), 9: el({ up: 8 }) };
  const run = (frames, opts = {}, meta = base) => flags(rec(meta, frames, press), { own: 7, ...opts });
  const start = { 1: at(100), 7: at(200), 8: at(205), 9: at(206) };

  test('nothing moves: no flag', () => expect(run(still(30, start))).toEqual([]));
  test('the press makes the control and what is in it smaller: no flag', () => {
    expect(run([start, {}, {}, { 7: at(201, 13, 94, 18), 8: at(208), 9: at(209) }, ...still(20)])).toEqual([]);
  });
  test('the control goes away from their finger: finger', () => {
    const [e] = run([start, {}, {}, { 7: at(204), 8: at(209), 9: at(210) }, ...still(20)]);
    expect(e).toMatchObject({ flag: 'finger', px: 4, id: 7, more: 0 });
  });
  test('the control goes down one time as it gets its size back: jump', () => {
    const small = (top, d) => ({ 7: at(top + d, 10 + 3 * d, 100 - 6 * d, 20 - 2 * d) });
    const [e, ...more] = run([start, {}, {}, small(200, 1), {}, {}, {}, {}, {}, small(260, 0.9), small(260, 0.5), small(260, 0.2), small(260, 0), ...still(20)]);
    expect(e).toMatchObject({ flag: 'jump', px: 59.9, id: 7 });
    expect(more).toEqual([]);
  });
  test('a neighbor moves while the finger is down: finger. Before the press and at the release: jump', () => {
    const [e] = run([start, {}, {}, { 1: at(103) }, ...still(20)]);
    expect(e).toMatchObject({ flag: 'finger', px: 3, at: 3, id: 1, more: 0 });
    expect(kinds(run([start, {}, {}, {}, {}, {}, {}, { 1: at(140) }, ...still(20)]))).toEqual(['finger']);
    expect(kinds(run([...still(8, start), { 1: at(140) }, ...still(20)]))).toEqual(['jump']);
    expect(kinds(run([start, {}, { 1: at(140) }, ...still(20)]))).toEqual(['jump']);
  });
  test('it goes and comes back: jitter, one time, in one run and in two', () => {
    expect(run([...still(8, start), { 1: at(110) }, { 1: at(100) }, ...still(20)])).toMatchObject([{ flag: 'jitter', px: 10, at: 8 }]);
    const two = run([...still(8, start), { 1: at(110) }, ...still(6), { 1: at(101) }, ...still(20)]);
    expect(two.find((e) => e.flag === 'jitter')).toMatchObject({ px: 10, at: 8 });
    expect(kinds(run([...still(8, start), { 1: at(110) }, ...still(6), { 1: at(102) }, ...still(20)]))).not.toContain('jitter');
  });
  test('two parts that stay: no jitter', () => {
    expect(kinds(run([...still(8, start), { 1: at(110) }, ...still(6), { 1: at(120) }, ...still(20)]))).toEqual(['jump', 'jump']);
  });
  test('it goes past its new place by more than 1 px: jitter', () => {
    const past = (px) => run([...still(8, start), { 1: at(110) }, { 1: at(120 + px) }, { 1: at(120 + px / 2) }, { 1: at(120) }, ...still(20)]);
    expect(kinds(past(10))).toEqual(['jitter']);
    expect(past(10)[0]).toMatchObject({ px: 30, at: 8 });
    expect(kinds(past(1))).toEqual([]);
  });
  test('a soft move to a new place, in three frames or more, is planned motion', () => {
    expect(run([...still(8, start), { 1: at(104) }, { 1: at(109) }, { 1: at(112) }, ...still(20)])).toEqual([]);
    expect(kinds(run([...still(8, start), { 1: at(104) }, { 1: at(112) }, ...still(20)]))).toEqual(['jump']);
  });
  test('a move after the page was still: late', () => {
    const wait = (n) => run([...still(9 + n, start), { 1: at(120) }, ...still(20)]);
    expect(wait(20)).toMatchObject([{ flag: 'late', px: 20, at: 29 }]);
    expect(kinds(wait(10))).toEqual(['late']);
    expect(kinds(wait(9))).toEqual(['jump']); // too near to the release
    const busy = (k) => run([...still(20, start), { text: { 9: 'x' } }, ...still(k), { 1: at(120) }, ...still(20)]);
    expect(kinds(busy(9))).toEqual(['late']);
    expect(kinds(busy(8))).toEqual(['jump']); // something changed just before: it belongs to that
    expect(kinds(busy(1))).toEqual(['jump']);
  });
  test('what makes the page busy: a box that goes, a scroll, an address, and a move to its last frame', () => {
    const meta = { ...base, 2: el(), 3: el() };
    const after = (...x) => kinds(run([...still(20, { ...start, 2: at(300), 3: at(400) }), ...x, ...still(8), { 1: at(120) }, ...still(20)], {}, meta));
    expect(after({ 2: null })).toEqual(['jump']);
    expect(after({ sy: 1 })).toEqual(['jump']);
    expect(after({ hash: '#/x' })).toEqual(['jump']);
    expect(after({ 3: at(403) }, { 3: at(406) }, { 3: at(408) })).toEqual(['jump']);
    expect(after({})).toEqual(['late']);
  });
  test('1 px does not show', () => {
    expect(run([...still(8, start), { 1: at(101) }, ...still(20)])).toEqual([]);
    expect(run([...still(8, start), { 1: at(101) }, ...still(6), { 1: at(100) }, ...still(20)])).toEqual([]);
    expect(kinds(run([...still(8, start), { 1: at(101.1) }, ...still(20)]))).toEqual(['jump']);
  });
  test('a box that the user cannot see: no flag. One that comes into sight or goes out of it: a flag', () => {
    const go = (from, to, h = 20) => kinds(run([{ ...start, 1: at(from, 10, 100, h) }, ...still(8), { 1: at(to, 10, 100, h) }, ...still(20)]));
    expect(go(700, 800)).toEqual([]);
    expect(go(659, 680)).toEqual([]);
    expect(go(-20, -40)).toEqual([]);
    expect(go(658, 690)).toEqual(['jump']);
    expect(go(690, 658)).toEqual(['jump']);
    expect(go(-19, -40)).toEqual(['jump']);
    expect(go(100, 140, 0)).toEqual([]);
    expect(kinds(run([{ ...start, 1: '10 100 0 20' }, ...still(8), { 1: '10 140 0 20' }, ...still(20)]))).toEqual([]);
  });
  test('in a sheet, the user sees only what is in its panel', () => {
    const meta = { ...base, 2: el({ isFrame: true, fixed: true }), 1: el({ frame: 2 }) };
    const go = (from, to) => kinds(run([{ ...start, 2: '0 300 390 300', 1: at(from) }, ...still(8), { 1: at(to) }, ...still(20)], {}, meta));
    expect(go(600, 640)).toEqual([]);
    expect(go(280, 240)).toEqual([]);
    expect(go(599, 640)).toEqual(['jump']);
    expect(go(281, 240)).toEqual(['jump']);
  });
  test('a panel that moves is not a move of what is in it, and its own motion belongs to the frame gate', () => {
    const meta = { ...base, 2: el({ isFrame: true, fixed: true }), 1: el({ frame: 2 }) };
    expect(run([{ ...start, 2: '0 300 390 300', 1: at(310) }, ...still(8), { 2: '0 200 390 300', 1: at(210) }, ...still(20)], {}, meta)).toEqual([]);
  });
  test('a sheet gets taller in one frame: jump. Its slide, their drag and a place under the screen are none', () => {
    const meta = { 2: el({ isFrame: true, fixed: true, cls: 'sheet-panel' }), 3: el({ frame: 2 }) };
    const panel = (top) => ({ 2: `0 ${top} 390 ${659 - top}`, 3: at(top + 10) });
    const go = (list, marks) => flags(rec(meta, list, marks)).map((e) => [e.flag, e.at, e.px, e.id]);
    expect(go([panel(400), {}, {}, panel(360), ...still(9)])).toEqual([['jump', 3, -40, 2]]);
    expect(go([panel(360), panel(400), ...still(9)])).toEqual([['jump', 1, 40, 2]]);
    expect(go([panel(400), {}, panel(440)])).toEqual([['jump', 2, 40, 2]]); // in the last frame
    expect(go([panel(400), panel(399), ...still(9)])).toEqual([]);
    expect(go([panel(400), panel(390), panel(375), panel(360), ...still(9)])).toEqual([]);
    expect(go([panel(400), {}, panel(440), {}, {}, {}], [{ name: 'down', at: 1 }, { name: 'up', at: 4 }])).toEqual([]);
    // Right before their finger comes and right after it goes, a change is not their drag.
    for (const [down, up] of [[2, 4], [0, 1]]) expect(go([panel(400), {}, panel(440), {}, {}, {}], [{ name: 'down', at: down }, { name: 'up', at: up }])).toEqual([['jump', 2, 40, 2]]);
    expect(go([panel(400), panel(659), ...still(9)])).toEqual([]);
    expect(go([panel(659), panel(400), ...still(9)])).toEqual([]);
    // A slow computer shows two frames of the slide down, and then the sheet is gone.
    const [gone, end] = [{ 2: null, 3: null }, still(9)];
    expect(go([panel(400), panel(420), panel(610), gone, ...end])).toEqual([]);
    expect(go([panel(400), panel(420), panel(610), {}, {}, gone, ...end])).toEqual([['jump', 1, 210, 2]]);
    // Another planned frame (a message) can come with another size.
    expect(flags(rec({ 2: el({ isFrame: true, fixed: true, cls: 'toast' }) }, [{ 2: at(500) }, { 2: at(480) }, ...still(9)]))).toEqual([]);
  });
  test('their finger carries it (ids): no flag', () => {
    expect(run([...still(8, start), { 1: at(140) }, ...still(20)], { ids: [1] })).toEqual([]);
  });
  test('a control gets another size: size, but not when its text changed, and not a card', () => {
    const meta = { ...base, 2: el({ tag: 'button', control: true }), 3: el({ tag: 'div', cls: 'card' }) };
    const go = (b, more = {}) => run([...still(9, { ...start, 2: at(300), 3: at(400) }), { ...b, ...more }, ...still(20)], {}, meta);
    expect(go({ 2: at(300, 10, 112) })).toMatchObject([{ flag: 'size', px: 12, id: 2, at: 9 }]);
    expect(go({ 2: at(300, 10, 101) })).toEqual([]);
    expect(go({ 2: at(300, 10, 112) }, { text: { 2: 'Saved' } })).toEqual([]);
    expect(go({ 3: at(400, 10, 100, 90) })).toEqual([]);
    expect(run([...still(9, { ...start, 2: at(300) }), { 2: at(300, 10, 104) }, { 2: at(300, 10, 109) }, { 2: at(300, 10, 112) }, ...still(20)], {}, meta)).toEqual([]); // a soft one
  });
  test('a text gets longer at its place in the frame of its change: no move', () => {
    const go = (when) => kinds(run([...still(12, { ...start, 1: at(100, 60, 50) }), when === 'before' ? { text: { 1: 'x' } } : {}, { 1: at(100, 30, 80), ...(when === 'same' && { text: { 1: 'x' } }) }, when === 'after' ? { text: { 1: 'x' } } : {}, ...(when === 'later' ? [{ text: { 1: 'x' } }] : []), ...still(20)]));
    expect(go('same')).toEqual([]);
    expect(go('before')).toEqual([]);
    expect(go('after')).toEqual([]);
    expect(go('later')).toEqual(['jump']);
    expect(go('never')).toEqual(['jump']);
  });
  test('the things of two screens are not at the same place: no flag in the frames of the new screen, then again', () => {
    const meta = { ...base, 2: el({ tag: 'h1' }) };
    const go = (k) => kinds(run([...still(8, { ...start, 2: at(5) }), { hash: '#/shelf' }, { text: { 2: 'shelf' }, ...(k === 0 && { 1: at(300) }) }, k === 1 ? { 1: at(300) } : {}, k === 2 ? { 1: at(300) } : {}, k === 3 ? { 1: at(300) } : {}, ...still(20)], {}, meta));
    expect([go(0), go(1), go(2), go(3)]).toEqual([[], [], [], ['jump']]);
  });
  test('it goes away and is there again: flash, and a new one far away or later is not', () => {
    const go = (n, back) => run([...still(8, start), { 1: null }, ...still(n), { 1: at(back) }, ...still(20)]);
    expect(go(1, 100)).toMatchObject([{ flag: 'flash', px: 2, at: 8 }]);
    expect(kinds(go(38, 139))).toEqual(['flash']);
    expect(go(39, 100)).toEqual([]);
    expect(go(1, 140)).toEqual([]);
    expect(run([...still(8, start), { 1: null }, ...still(20)])).toEqual([]);
    expect(run([{ ...start, 1: at(700) }, ...still(8), { 1: null }, {}, { 1: at(700) }, ...still(20)])).toEqual([]);
    expect(run([...still(8, start), { 7: null, 8: null }, {}, { 7: at(200), 8: at(205) }, ...still(20)])).toEqual([]); // their own control
    expect(run([...still(8, start), { hash: '#/x', 1: null }, {}, { 1: at(100) }, ...still(20)])).toEqual([]);
  });
  test('a text that shows for a moment: flash; a live region says it on purpose', () => {
    const go = (n, words = 'Copy', meta = base) => run([{ ...start, text: { 1: 'Copy' } }, ...still(8), { text: { 1: 'Wait' } }, ...still(n), { text: { 1: words } }, ...still(20)], {}, meta);
    expect(go(1)).toMatchObject([{ flag: 'flash', text: 'Wait', px: 2, at: 9 }]);
    expect(kinds(go(16))).toEqual(['flash']);
    expect(go(17)).toEqual([]);
    expect(go(1, 'Copied')).toEqual([]);
    expect(go(1, 'Copy', { ...base, 1: el({ live: true }) })).toEqual([]);
    expect(run([{ ...start, 1: at(700), text: { 1: 'Copy' } }, ...still(8), { text: { 1: 'Wait' } }, { text: { 1: 'Copy' } }, ...still(20)])).toEqual([]);
  });
  test('the page scrolls and the user did not: scroll; when the user types it may go to the field; on another screen it starts at the top', () => {
    const go = { sy: 60, 1: at(40), 7: at(140), 8: at(145), 9: at(146) };
    expect(run([...still(8, start), go, ...still(20)])).toMatchObject([{ flag: 'scroll', px: 60, what: 'page', at: 8 }]);
    expect(run([...still(8, start), go, ...still(20)], { typed: true })).toEqual([]);
    expect(run([...still(8, start), { ...go, hash: '#/shelf' }, ...still(20)])).toEqual([]);
    expect(run([...still(8, start), { sy: 1, 1: at(99), 7: at(199), 8: at(204), 9: at(205) }, ...still(20)])).toEqual([]);
  });
  test('scroll back up; a fixed bar and a sheet stay, and they do not hide it', () => {
    const meta = { ...base, 2: el({ fixed: true }), 3: el({ fixed: true }), 4: el({ fixed: true, isFrame: true }), 5: el({ frame: 4 }), 6: el({ frame: 4 }), 10: el() };
    const from = { ...start, 2: at(600), 3: at(620), 4: at(300, 0, 390, 300), 5: at(310), 6: at(330), 10: at(900) };
    const up = { sy: 40, 1: at(160), 7: at(260), 8: at(265), 9: at(266), 10: at(960) };
    expect(run([...still(8, { ...from, sy: 100 }), up, ...still(20)], {}, meta)).toMatchObject([{ flag: 'scroll', px: -60, at: 8 }]);
    // Only one of the two boxes of the page that show goes with it, so the page did not scroll for them.
    const half = { ...from, 11: at(130), 12: at(150) };
    const two = { ...meta, 11: el(), 12: el() };
    expect(kinds(run([...still(8, { ...half, sy: 100 }), { ...up, 11: at(190) }, ...still(20)], {}, two))).toEqual(['scroll']);
    expect(kinds(run([...still(8, { ...half, sy: 100 }), { sy: 40, 1: at(160) }, ...still(20)], {}, two))).toEqual([]);
  });
  test('a soft move hides a move of the layout: soft, with what the layout did and what the user sees', () => {
    const steps = [[110, '0 -50'], [130, '0 -30'], [150, '0 -10'], [160, '0 0']].map(([top, soft]) => ({ 1: at(top), soft: { 1: soft } }));
    const go = (...first) => run([...still(12, start), ...first, ...steps, ...still(60)]);
    expect(go({ soft: { 1: '0 -60' } })).toMatchObject([{ flag: 'soft', px: 60, shown: 20, at: 12, part: 19 / 60 }]);
    expect(kinds(run([...still(12, start), { 1: at(160), soft: { 1: '0 -1' } }, ...still(60)]))).toEqual(['jump']); // the user saw all of it
    // A card that gets the height of its new row at once: the step is only the move, and the size has its own flag.
    const card = { 8: at(100, 20, 170, 180) };
    const high = (top, soft) => ({ 8: at(top, 20, 170, 280), soft: { 8: soft } });
    const went = run([...still(12, card), high(100, '0 -60'), high(120, '0 -40'), high(140, '0 -20'), high(160, '0 0'), ...still(60)], {}, { 8: el({ tag: 'a', control: true }) });
    expect(went).toMatchObject([{ flag: 'soft', px: 60, shown: 20 }, { flag: 'size', px: 100, at: 12 }]);
    const text = run([...still(12, card), high(100, '0 -60'), high(120, '0 -40'), high(140, '0 -20'), high(160, '0 0'), ...still(60)], {}, { 8: el({ tag: 'p' }) });
    expect(kinds(text)).toEqual(['soft']);
    // A field that gets another text and another width: the step is a part of what its left side goes, not of the smaller change.
    const wide = (left, width, soft, words) => ({ 1: at(100, left, width), ...(soft && { soft: { 1: soft } }), ...(words && { text: { 1: words } }) });
    const grew = run([...still(12, wide(20, 100, '', 'a')), wide(20, 50, '-60 0', 'b'), wide(40, 50, '-40 0'), wide(60, 50, '-20 0'), wide(80, 50, '0 0'), ...still(60)]);
    expect(grew).toMatchObject([{ flag: 'soft', px: 10, shown: 20, part: 19 / 60 }]);
    // A second, longer way that starts while the first one is not done.
    const twice = run([...still(12, start), { soft: { 1: '0 -10' } }, { 1: at(103), soft: { 1: '0 -7' } }, { 1: at(103), soft: { 1: '0 -107' } }, { 1: at(143), soft: { 1: '0 -67' } }, { 1: at(180), soft: { 1: '0 -30' } }, { 1: at(210), soft: { 1: '0 0' } }, ...still(60)]);
    expect(twice.map((e) => [e.flag, e.px, e.part])).toEqual([['soft', 10, 0.39], ['soft', 100, 0.39]]);
    // The control under their finger gets smaller while the user holds it, and its place moves later.
    const rest = at(200, 20, 350, 44);
    const own = run([...still(6, { ...start, 7: rest }), { 7: at(200.5, 23, 344, 43) }, ...still(6), { 7: rest }, ...still(20), { soft: { 7: '0 -20' } }, { 7: at(210, 20, 350, 44), soft: { 7: '0 -10' } }, { 7: at(220, 20, 350, 44), soft: { 7: '0 0' } }, ...still(60)], { own: 7 });
    expect(own.filter((e) => e.flag === 'size')).toEqual([]);
    expect(kinds(own)).toContain('soft');
    expect(run([...still(12, { ...start, 1: at(800) }), { soft: { 1: '0 -60' } }, ...still(60)])).toEqual([]); // not on the screen
    // It comes in from under the screen, or goes there, late in the recording.
    const goes = (from, to) => run([...still(50, { ...start, 1: at(from) }), ...[0.75, 0.5, 0.25, 0].map((k) => ({ 1: at(to - k * (to - from)), soft: { 1: `0 ${-k * (to - from)}` } })), ...still(60)]);
    expect(goes(640, 760)).toMatchObject([{ flag: 'soft', px: 120, shown: 30, at: 50 }]);
    expect(goes(680, 560)).toMatchObject([{ flag: 'soft', px: -120, shown: 30, at: 50 }]);
    expect(run([...still(12, start), { soft: { 1: '0 -1' } }, ...still(60)])).toEqual([]); // 1 px
    expect(run([...still(12, start), { hash: '#/shelf', soft: { 1: '0 -60' } }, ...still(60)])).toEqual([]); // another screen
  });
  test('the page gets shorter and its boxes stay on the glass: no scroll', () => {
    expect(run([...still(8, { ...start, sy: 90 }), { sy: 30 }, ...still(20)])).toEqual([]);
    const fixed = { ...base, 1: el({ fixed: true }), 7: el({ tag: 'button', control: true, fixed: true }) };
    expect(run([...still(8, { 1: at(100), 7: at(200), sy: 90 }), { sy: 30 }, ...still(20)], {}, fixed)).toEqual([]);
  });
  test('wider than the screen: sideways, one time', () => {
    expect(run([...still(8, start), { wide: 14 }, {}, {}])).toMatchObject([{ flag: 'sideways', px: 14, at: 8 }]);
    expect(run([{ ...start, wide: 14 }, {}])).toMatchObject([{ flag: 'sideways', at: 0 }]);
    expect(run([...still(8, start), { wide: 1 }, { wide: 2 }])).toMatchObject([{ flag: 'sideways', px: 2, at: 9 }]);
  });
  test('without marks (typing, a gesture, the open of a screen) a move is a jump', () => {
    expect(kinds(flags(rec(base, [...still(40, start), { 1: at(130) }, ...still(9)])))).toEqual(['jump']);
  });
});

test('the part of the way in one frame: a late frame has the way of two frames', () => {
  expect(part(21, 100, 17)).toBeCloseTo(0.2, 6);
  expect(part(-21, -100, 8)).toBeCloseTo(0.2, 6); // never more than what the user saw
  expect(part(37, 100, 34)).toBeCloseTo(0.2, 6); // 0.36 in two frames is 0.2 and then 0.2 of the rest
  expect(part(1, 2, 17)).toBe(0); // 1 px is no step
  expect(part(300, 100, 17)).toBe(1);
});

test('one event for all boxes that move in one frame: the largest one, with the shortest texts that changed there', () => {
  const meta = { 1: el({ words: 'a' }), 2: el({ tag: 'button', cls: 'btn', words: 'b', site: 'x.jsx:3 onClick' }) };
  const r = rec(meta, [{ 1: at(0) }, {}, { text: { 1: 'Saved for you', 2: 'Saved' } }, { text: { 2: '' } }]);
  const [e, more] = events([{ flag: 'jump', at: 2, px: 4, id: 1 }, { flag: 'jump', at: 3, px: -9, id: 2 }], r);
  expect(more).toBeUndefined();
  expect(e).toMatchObject({ px: -9, more: 1, what: 'button.btn "b" x.jsx:3 onClick', t: 48, cause: [] });
  expect(events([{ flag: 'jump', at: 3, px: 4, id: 1 }, { flag: 'jump', at: 2, px: 4, id: 2 }], r)).toMatchObject([{ id: 1, more: 1 }]);
  expect(events([{ flag: 'jump', at: 0, px: 4, id: 1 }, { flag: 'jump', at: 2, px: 4, id: 2 }], r)).toHaveLength(2);
  expect(events([{ flag: 'jump', at: 2, px: 4, id: 1 }], r)[0].cause).toEqual(['"Saved" in button.btn "b" x.jsx:3 onClick', '"Saved for you" in p "a"']);
  expect(label(el({ words: '' }))).toBe('p');
  // The event has the largest step that the user sees, of all its boxes. Without one, it has no such number.
  expect(events([{ flag: 'soft', at: 2, px: 9, id: 1, shown: 2 }, { flag: 'soft', at: 2, px: 5, id: 2, shown: 3 }], r)).toMatchObject([{ px: 9, shown: 3, part: 0 }]);
  expect(events([{ flag: 'soft', at: 2, px: 9, id: 1, shown: 2, part: 0.1 }, { flag: 'soft', at: 2, px: 5, id: 2, shown: 3, part: 0.4 }], r)[0].part).toBe(0.4);
  expect(events([{ flag: 'jump', at: 2, px: 4, id: 1 }], r)[0]).not.toHaveProperty('shown');
});

test('judge: the flags of each recording, with its control', () => {
  const take = (frames) => ({ key: 'x.jsx:3 onClick#1', how: 'press', opts: {}, rec: rec({ 1: el() }, frames) });
  const e = judge([take(still(9, { 1: at(5) })), take([...still(9, { 1: at(5) }), { 1: at(50) }, {}])]);
  expect(e).toMatchObject([{ flag: 'jump', key: 'x.jsx:3 onClick#1', how: 'press', px: 45 }]);
  expect(e[0]).not.toHaveProperty('rec');
});

describe('report', () => {
  const e = (more) => ({ flag: 'jump', key: 'x.jsx:3 onClick#2', name: 'Undo', how: 'press', what: 'p.a "one"', px: 5, more: 1, set: 'usual', root: 'color', engine: 'webkit', cause: [], t: 1, ...more });
  test('the same fault in two engines and sets is one line, worst first', () => {
    const g = group([e(), e({ engine: 'chromium', px: -12, what: 'p.a "two"', key: 'x.jsx:3 onClick#1', name: 'x', set: 'heavy', more: 4 }), e({ flag: 'late', px: 40 })]);
    expect(g.map((x) => [x.flag, x.px, x.n, x.more])).toEqual([['late', 40, 1, 1], ['jump', -12, 2, 4]]);
    expect([[...g[1].engines], [...g[1].where], g[1].what, g[1].site]).toEqual([['webkit', 'chromium'], ['usual color', 'heavy color'], 'p.a "two"', 'x.jsx:3 onClick']);
  });
  test('the fields and the folds have one handler in the code, so their name counts', () => {
    const key = 'text-fields.jsx:84 onInput#1';
    expect(group([e({ key, name: 'yarn' }), e({ key, name: 'dos' }), e({ key, name: 'dos' })]).map((g) => g.site)).toEqual(['text-fields.jsx:84 onInput "yarn"', 'text-fields.jsx:84 onInput "dos"']);
  });
  test('a planned entry takes its flags away, and an entry that fits nothing is told', () => {
    const planned = [{ flag: /^jump$/, site: /x\.jsx/, what: /p\.a/, how: /press/, why: 'a' }, { flag: /flash/, why: 'b' }];
    const { open, unused } = triage(group([e(), e({ flag: 'late' })]), planned);
    expect([open.map((x) => x.flag), unused.map((x) => x.why)]).toEqual([['late'], ['b']]);
  });
  test('a plan with a step: a move that the user sees go in larger steps is open', () => {
    const g = (px, ...parts) => group(parts.map((part) => e({ flag: 'soft', px, part })));
    const planned = [{ flag: /soft/, step: 0.3, why: 'a' }];
    expect([g(-100, 0.3), g(100, 0.31), g(100, 0.31, 0.1), g(2, 0)].map((x) => triage(x, planned).open.length)).toEqual([0, 1, 1, 0]);
    const far = [{ flag: /^soft$/, far: true, why: 'x' }];
    expect([g(-660, 0), g(659, 0)].map((x) => triage(x, far).open.length)).toEqual([0, 1]);
  });
  test('a fault that another change owns is not open, and the text names it', () => {
    const planned = [{ flag: /late/, owner: 'the jar', why: 'its text has no place' }];
    expect(triage(group([e(), e({ flag: 'late' })]), planned).known).toMatchObject([{ flag: 'late', owner: 'the jar' }]);
    const file = { engine: 'webkit', states: [], presses: 1, frames: 9, used: [], missed: [], errors: [], events: [e(), e({ flag: 'late', px: 7 })] };
    const { text, open } = summary([file], { planned, sites: [] });
    expect(open).toBe(1);
    expect(text).toContain('Flags: 2 in 2 groups. Planned: 0. Faults of another change: 1. Open: 1 (1 jump)');
    expect(text).toContain('  known, the jar: late 7px | x.jsx:3 onClick press | p.a "one" | its text has no place');
  });
  test('a group has three causes at most, and a long text is cut', () => {
    const [g] = group([e({ cause: ['1', '2'] }), e({ cause: ['3', '4'] }), e({ cause: ['5'] })]);
    expect([...g.cause]).toEqual(['1', '2', '3']);
    const file = { engine: 'webkit', states: [], presses: 1, frames: 9, used: [], missed: ['m'.repeat(170), 'n'.repeat(171)], errors: [], events: [] };
    const { text } = summary([file], { planned: [], sites: [] });
    expect(text).toContain(`  missed: ${'m'.repeat(170)}\n  missed: ${'n'.repeat(169)}…`);
  });
  test('the text has the numbers, each handler that it did not use, and what is open', () => {
    const file = { engine: 'webkit', states: ['a', 'b'], presses: 4, frames: 90, used: ['x.jsx:3 onClick'], missed: ['m1'], errors: ['bad'], events: [e(), e({ flag: 'late' })] };
    const { text, open } = summary([file, { ...file, events: [] }], { planned: [{ flag: /late/, why: 'a' }, { flag: /flash/, why: 'b' }], sites: [{ id: 'x.jsx:3 onClick' }, { id: 'y.jsx:9 onInput' }] });
    expect(open).toBe(1);
    expect(text.split('\n')).toEqual([
      'SWEEP: 2 runs, 4 states, 8 controls used, 180 frames',
      'Handlers and links in the code: 2. Used: 1. Not used: 1',
      '  not used: y.jsx:9 onInput',
      'Flags: 2 in 2 groups. Planned: 1. Open: 1 (1 jump)',
      'Layout moves: 2, the largest 5 px. Visible in one frame: 2, the largest 5 px. Soft: 0, the largest step 0 px',
      '  jump 5px +1 | x.jsx:3 onClick press | p.a "one" |  | webkit 1x usual color 1ms',
      '  planned, but it did not come: b',
      '  missed: m1',
      '  page error: bad',
    ]);
  });
  test('a soft move has two numbers, and it needs a plan like each other flag', () => {
    const soft = e({ flag: 'soft', px: -60, shown: 9, part: 0.15 });
    const file = { engine: 'webkit', states: [], presses: 1, frames: 9, used: [], missed: [], errors: [], events: [soft, e({ flag: 'soft', px: 20, shown: 11 }), e({ px: 33 }), e({ flag: 'flash', px: 99 })] };
    const { text, open } = summary([file], { planned: [], sites: [] });
    expect(open).toBe(3);
    expect(text).toContain('Layout moves: 3, the largest 60 px. Visible in one frame: 1, the largest 33 px. Soft: 2, the largest step 11 px');
    expect(text).toContain('  soft -60px (11 px a frame, 15 percent in 17 ms) +1');
  });
});
