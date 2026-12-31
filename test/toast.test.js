// How long a message shows (src/toast.js).
import { describe, test, expect } from 'bun:test';
import { toastMs, tipWaits } from '../src/toast.js';

const text = (n) => 'x'.repeat(n);
describe('toastMs', () => {
  test('a short text shows 2.5 s', () => {
    expect(toastMs({ text: 'New bin made' })).toBe(2500);
    expect(toastMs({ text: text(27) })).toBe(2500);
  });
  test('a longer text shows 1 s and 55 ms for each character', () => {
    expect(toastMs({ text: text(28) })).toBe(2540);
    expect(toastMs({ text: text(71) })).toBe(4905);
  });
  test('an action shows 6 s, a failure 7 s', () => {
    expect(toastMs({ text: 'Bin moved', action: { label: 'Undo' } })).toBe(6000);
    expect(toastMs({ text: 'That bin is gone.', fail: true })).toBe(7000);
    expect(toastMs({ text: 'That bin is gone.', fail: true, action: {} })).toBe(7000);
  });
  test('ms makes it longer, never shorter', () => {
    expect(toastMs({ text: 'Copied', ms: 2000 })).toBe(2500);
    expect(toastMs({ text: 'Copied', ms: 9000 })).toBe(9000);
    expect(toastMs({ text: text(200), action: {}, ms: 8000 })).toBe(12000);
  });
});

test('a tip waits while a message with Undo shows, and no other message waits', () => {
  const undo = { text: 'Added', action: { label: 'Undo' } };
  expect(tipWaits({ tip: true }, undo)).toBe(true);
  expect(tipWaits({ tip: true }, { text: 'Saved' })).toBe(false);
  expect(tipWaits({ tip: true }, null)).toBe(false);
  expect(tipWaits({ text: 'Saved' }, undo)).toBe(false);
  expect(tipWaits(null, undo)).toBe(false);
});
