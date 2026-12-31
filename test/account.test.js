// What the answers of the server mean for the account (src/account.js).
import { expect, test, afterEach } from 'bun:test';
import { getSession, pushPull, flush, signIn, KEEPALIVE_MAX } from '../src/account.js';

const real = globalThis.fetch;
afterEach(() => ((globalThis.fetch = real), delete globalThis.location, delete globalThis.__AUTH_PROVIDER));
const answer = (body, init) => (globalThis.fetch = async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init));

test('session: a user, or null only when the server says clearly that there is none', async () => {
  answer({ user: { id: 7, name: 'Ana', email: 'a@x.test' } });
  expect(await getSession()).toEqual({ id: '7', name: 'Ana', email: 'a@x.test' });
  answer({ user: {} });
  expect(await getSession()).toEqual({ id: '', name: '', email: '' });
  answer('null');
  expect(await getSession()).toBe(null);
  answer({ user: null });
  expect(await getSession()).toBe(null);
  answer('no', { status: 401 });
  expect(await getSession()).toBe(null);
  for (const [body, status] of [['busy', 503], [{ error: 'busy' }, 503], ['x', 500], ['x', 404], ['x', 429], ['<h1>Airport Wi-Fi</h1>', 200]]) {
    answer(body, { status });
    await expect(getSession()).rejects.toThrow();
  }
});
test('sync: the time of the server from the body, else from the Date header', async () => {
  answer({ shelf: [], now: 5 });
  expect(await pushPull({})).toEqual({ shelf: [], now: 5 });
  answer({ shelf: [] }, { headers: { date: 'Tue, 22 Dec 2026 10:00:00 GMT' } });
  expect((await pushPull({})).now).toBe(Date.UTC(2026, 11, 22, 10));
  answer({ shelf: [] });
  expect(await pushPull({})).toEqual({ shelf: [], now: undefined });
  answer('no', { status: 401 });
  expect(await pushPull({})).toEqual({ signedOut: true });
  answer('busy', { status: 503 });
  expect(await pushPull({}).catch((e) => e.status)).toBe(503);
});
test('page leave: a body up to 60,000 bytes goes out with keepalive', () => {
  const sent = [];
  globalThis.fetch = async (path, o) => (sent.push([path, o.keepalive, o.body.length]), new Response('{}'));
  const body = (n) => ({ a: 'x'.repeat(n - '{"a":""}'.length) });
  expect(flush(body(KEEPALIVE_MAX))).toBe(true);
  expect(flush(body(KEEPALIVE_MAX + 1))).toBe(false);
  expect(sent).toEqual([['/api/sync', true, 60000]]);
  expect(flush({ a: '\u00e9'.repeat(KEEPALIVE_MAX / 2) })).toBe(false); // 2 bytes for each letter
});
test('sign-in: goes to the page of the provider, and fails on each other answer', async () => {
  const seen = [];
  globalThis.location = { assign: (u) => seen.push(u) };
  let asked;
  globalThis.fetch = async (path, o) => ((asked = JSON.parse(o.body).provider), new Response('{"url":"https://p.test/"}'));
  await signIn();
  expect([asked, seen]).toEqual(['google', ['https://p.test/']]);
  globalThis.__AUTH_PROVIDER = 'mock';
  await signIn();
  expect(asked).toBe('mock');
  for (const [body, status] of [[{ url: 'https://p.test/' }, 500], [{}, 200], ['<h1>x</h1>', 200]]) {
    answer(body, { status });
    await expect(signIn()).rejects.toThrow('sign-in failed');
  }
  expect(seen.length).toBe(2);
});
