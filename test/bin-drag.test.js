// Component tests for the drag of a card to a bin (binDrag in src/ui/gestures.jsx).
// A small fake page: a card at y 400 and a bin at x and y 0 to 100. The test runs the frames by hand.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { binDrag } from '../src/ui/gestures.jsx';
import { LONG_MS } from '../src/gesture.js';

const NAMES = ['document', 'addEventListener', 'removeEventListener', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerHeight', 'scrollBy', 'matchMedia'];
const real = Object.fromEntries(NAMES.map((n) => [n, globalThis[n]]));
let on, frames, drops, menus, bin, end;

function node(top, data) {
  const names = new Set();
  const e = {
    dataset: data,
    style: {},
    classList: { add: (c) => names.add(c), remove: (c) => names.delete(c), contains: (c) => names.has(c) },
    getBoundingClientRect: () => ({ left: 0, top, width: 100, height: 100 }),
    closest: (sel) => ((sel === '[data-bin-id]' ? data.binId : data.entryId) ? e : null),
    cloneNode: () => node(top, {}),
    setAttribute() {},
    removeAttribute() {},
    remove() {},
    addEventListener() {},
    dispatchEvent() {},
  };
  return e;
}
// As in a browser: a point that is not a number is an error.
function elementFromPoint(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('not a point');
  return x < 100 && y < 100 ? bin : card;
}
const listen = (t, f) => (on[t] = f);
const frame = () => frames.splice(0).forEach((f) => f());
const send = (type, y, more) => on[type]({ type, target: card, pointerId: 1, pointerType: 'touch', button: 0, clientX: 50, clientY: y, ...more });
let card;

beforeEach(async () => {
  [on, frames, drops, menus] = [{}, [], [], []];
  card = node(400, { entryId: 'c1' });
  bin = node(0, { binId: 'f1' });
  Object.assign(globalThis, {
    document: { querySelector: () => null, body: { append() {} }, documentElement: node(0, {}), elementFromPoint },
    addEventListener: listen,
    removeEventListener: (t) => delete on[t],
    requestAnimationFrame: (f) => frames.push(f),
    cancelAnimationFrame: () => (frames = []),
    innerHeight: 800,
    scrollBy() {},
    matchMedia: () => ({ matches: true }), // reduced motion: the drop is at once
  });
  const el = { contains: () => true, querySelector: () => bin, addEventListener: listen, removeEventListener: (t) => delete on[t] };
  end = binDrag(el, { current: { onDrop: (...a) => drops.push(a), onMenu: (id) => menus.push(id) } });
  send('pointerdown', 450);
  await new Promise((f) => setTimeout(f, LONG_MS + 30));
  expect(card.classList.contains('lifting')).toBe(true);
});
afterEach(() => {
  end();
  for (const n of NAMES) if (real[n] === undefined) delete globalThis[n]; else globalThis[n] = real[n];
});

test('a drop on the bin after a frame', () => {
  send('pointermove', 50);
  frame();
  expect(bin.classList.contains('drop-target')).toBe(true);
  send('pointerup', 50);
  expect(drops).toEqual([['c1', 'f1']]);
  expect(bin.classList.contains('drop-target')).toBe(false);
});

test('a drop on the bin with no frame since the finger came to it', () => {
  send('pointermove', 50);
  send('pointerup', 50);
  expect(drops).toEqual([['c1', 'f1']]);
  expect(bin.classList.contains('drop-target')).toBe(false);
  expect(menus).toEqual([]);
});

test('the place of the lift counts, also when no move came before it', () => {
  send('pointerup', 50);
  expect(drops).toEqual([['c1', 'f1']]);
  expect(menus).toEqual([]);
});

test('no drop when the finger left the bin since the last frame', () => {
  send('pointermove', 50);
  frame();
  send('pointermove', 300);
  send('pointerup', 300);
  expect(drops).toEqual([]);
});

test('no drop when the finger went off the side of the bin since the last frame', () => {
  send('pointermove', 50);
  frame();
  send('pointerup', 50, { clientX: 150 });
  expect(drops).toEqual([]);
});

test('the Escape key on the bin: the card goes back', () => {
  send('pointermove', 50);
  frame();
  on.keydown({ key: 'Escape' });
  expect(drops).toEqual([]);
  expect(card.classList.contains('lifting')).toBe(false);
});

test('the system takes the finger away on the bin: no drop', () => {
  send('pointermove', 50);
  frame();
  send('pointercancel', 50);
  expect(drops).toEqual([]);
  expect(menus).toEqual([]);
});

test('a hold with no move opens the menu', () => {
  send('pointerup', 450);
  expect(drops).toEqual([]);
  expect(menus).toEqual(['c1']);
});
