// The switch of "See it knitted" (src/knitted-switch.js): on for everybody, off for a phone that opened /?knitted=0.
import { expect, test } from 'bun:test';
import { knittedOn } from '../src/knitted-switch.js';

function phone(first) {
  const m = new Map(first);
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  return { m, open: (search, on) => knittedOn(search, () => store, on) };
}
const no = () => {
  throw new Error('SecurityError');
};

test('everybody has it, and other values of the address change nothing', () => {
  const { m, open } = phone();
  expect([open(''), open('?utm=1'), open('?knitted='), open('?knitted=2')]).toEqual([true, true, true, true]);
  expect(m.size).toBe(0);
});
test('?knitted=0 takes it from this phone, also at the next start, and ?knitted=1 brings it back', () => {
  const { m, open } = phone();
  expect([open('?a=b&knitted=0'), open('')]).toEqual([false, false]);
  expect([...m]).toEqual([['yd.v1.knitted', '0']]);
  expect([open('?knitted=1'), open('')]).toEqual([true, true]);
  expect([...m]).toEqual([['yd.v1.knitted', '1']]);
});
test('a wrong value in the store does not count', () => {
  expect([phone([['yd.v1.knitted', 'no']]).open(''), phone([['yd.v1.knitted', 'no']]).open('', false)]).toEqual([true, false]);
});
test('a browser that keeps nothing: it is there, and the address counts while it is open', () => {
  expect([knittedOn('', no), knittedOn('?knitted=0', no), knittedOn('?knitted=1', no)]).toEqual([true, false, true]);
});
test('off for everybody (ON is false): only a phone that asked for it has it', () => {
  const { open } = phone();
  expect([open('', false), open('?knitted=1', false), open('', false), open('?knitted=0', false), open('', false)]).toEqual([false, true, true, false, false]);
  expect([knittedOn('', no, false), knittedOn('?knitted=1', no, false)]).toEqual([false, true]);
});
