import { expect, test, describe } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { scrub, installErrorLog } from '../src/errlog.js';
import { logError, CLIENT_MAX, WINDOW_MS, KEEP_MS, BODY_MAX } from '../server/errors.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// A fake window: event listeners, beacon or fetch, location and user agent.
function fakeWindow({ beacon = true } = {}) {
  const on = {};
  const sent = [];
  const w = {
    navigator: { userAgent: IPHONE, sendBeacon: beacon ? (url, blob) => (sent.push({ url, via: 'beacon', blob }), true) : undefined },
    fetch: (url, init) => (sent.push({ url, via: 'fetch', init }), Promise.resolve()),
    location: { hash: '#/shelf?x=1' },
    addEventListener: (type, fn) => (on[type] = fn),
  };
  return { w, on, sent };
}
const body = async (s) => JSON.parse(s.via === 'beacon' ? await s.blob.text() : s.init.body);

describe('error log, browser wiring', () => {
  test('page errors go by beacon with the route name', async () => {
    const f = fakeWindow();
    installErrorLog('v9', f.w);
    expect(Object.keys(f.on).sort()).toEqual(['error', 'unhandledrejection', 'yd:save-failed']);
    f.on.error({ error: new Error('boom') });
    expect(f.sent.length).toBe(1);
    expect(f.sent[0].url).toBe('/api/errors');
    expect(await body(f.sent[0])).toMatchObject({ kind: 'error', message: 'boom', route: 'shelf', version: 'v9', ua: 'Safari mobile' });
  });
  test('an error event without an error object uses its message', async () => {
    const f = fakeWindow();
    installErrorLog('v', f.w);
    f.on.error({ error: null, message: 'Script error.' });
    expect((await body(f.sent[0])).message).toBe('Script error.');
  });
  test('without a beacon it falls back to a keepalive POST', async () => {
    const f = fakeWindow({ beacon: false });
    installErrorLog('v', f.w);
    f.on.unhandledrejection({ reason: new Error('nope') });
    expect(f.sent[0]).toMatchObject({ url: '/api/errors', via: 'fetch', init: { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' } } });
    expect(await body(f.sent[0])).toMatchObject({ kind: 'rejection', message: 'nope' });
  });
  test('a refused beacon also falls back to fetch', () => {
    const f = fakeWindow();
    f.w.navigator.sendBeacon = () => false;
    installErrorLog('v', f.w);
    f.on.error({ error: new Error('x') });
    expect(f.sent.map((s) => s.via)).toEqual(['fetch']);
  });
  test('failed saves name only the kind of data', async () => {
    const f = fakeWindow();
    installErrorLog('v', f.w);
    f.on['yd:save-failed']({ detail: { what: 'journal' } });
    expect(await body(f.sent[0])).toMatchObject({ kind: 'save', message: 'save failed: journal' });
    for (const detail of [null, {}]) {
      const g = fakeWindow();
      installErrorLog('v', g.w);
      g.on['yd:save-failed']({ detail });
      expect((await body(g.sent[0])).message).toBe('save failed: unknown');
    }
  });
  test('scrub keeps a zero', () => {
    expect(scrub(0, 5)).toBe('0');
  });
});

function d1() {
  const db = new Database(':memory:');
  db.exec(readFileSync(new URL('../migrations/0005_errors.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => db.query(sql).run(...args), all: async () => ({ results: db.query(sql).all(...args) }) });
  return { raw: db, prepare: (sql) => stmt(sql) };
}
const good = { kind: 'error', message: 'boom', stack: '', route: 'journal', version: 'v', ua: 'Safari mobile' };

describe('error log, server limits', () => {
  test('values', () => {
    expect(WINDOW_MS).toBe(600_000);
    expect(KEEP_MS).toBe(2_592_000_000);
    expect(CLIENT_MAX).toBe(20);
    expect(BODY_MAX).toBe(8192);
  });
  test('the window and the keep time are strict at their edges', async () => {
    const db = d1();
    const t0 = 2_000_000_000_000;
    for (let i = 0; i < CLIENT_MAX; i++) await logError(db, good, 'c1', t0);
    // Reports exactly one window old no longer count.
    expect((await logError(db, good, 'c1', t0 + WINDOW_MS)).status).toBe(204);
    // A row exactly KEEP_MS old stays; older rows go.
    const db2 = d1();
    const now = 3_000_000_000_000; // a multiple of 50
    await logError(db2, good, 'old', now - KEEP_MS - 1);
    await logError(db2, good, 'edge', now - KEEP_MS);
    await logError(db2, good, 'new', now);
    expect(db2.raw.query('select client from error_log order by id').all().map((r) => r.client)).toEqual(['edge', 'new']);
  });
});
