// The sign-in allowlist and the body limit, through the real handlers and Better Auth.
import { expect, test, describe, beforeEach } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { allowedList, mayCreate, mayStore } from '../server/allow.js';
import { readBytes } from '../server/body.js';
import { authOptions, SITES } from '../server/auth-options.js';
import { onRequestPost as sync } from '../functions/api/sync.js';
import { onRequest as backup } from '../functions/api/backup/[[key]].js';
import { BODY_MAX } from '../server/errors.js';
import { onRequestPost as errors } from '../functions/api/errors.js';

const LIST = 'one@example.test, Two@Example.test';
const person = (email, emailVerified = true) => ({ email, emailVerified });

describe('allowlist', () => {
  test('splits on commas and space, ignores case, drops junk', () => {
    expect([...allowedList(' A@x.test,\n b@x.test ,, junk ')]).toEqual(['a@x.test', 'b@x.test']);
    expect(allowedList(undefined).size).toBe(0);
    expect(allowedList('').size).toBe(0);
  });
  test('only a listed, verified, whole address can make an account', () => {
    const l = allowedList(LIST);
    expect(mayCreate(person('one@example.test'), l)).toBe(true);
    expect(mayCreate(person('TWO@example.TEST'), l)).toBe(true);
    for (const e of ['o.ne@example.test', 'one+a@example.test', 'one@example.test.evil', 'xone@example.test', 'one@example.tes', '', undefined]) expect(mayCreate(person(e), l)).toBe(false);
    expect(mayCreate(person('one@example.test', false), l)).toBe(false);
    expect(mayCreate(person('one@example.test', 'true'), l)).toBe(false);
    expect(mayCreate(undefined, l)).toBe(false);
  });
  test('an empty list makes no account and keeps the accounts that exist', () => {
    expect(mayCreate(person('one@example.test'), allowedList(''))).toBe(false);
    expect(mayStore(person('any@example.test'), allowedList(''))).toBe(true);
    expect(mayStore(person('any@example.test'), allowedList(LIST))).toBe(false);
    expect(mayStore(person('one@example.test'), allowedList(LIST))).toBe(true);
    expect(mayStore(person('one@example.test', false), allowedList(LIST))).toBe(false);
  });
  test('Better Auth gets the hook, and false stops the user row', async () => {
    const before = (env) => authOptions({ env, origin: SITES[0] }).databaseHooks.user.create.before;
    expect(await before({ ALLOWED_EMAILS: LIST })(person('stranger@example.test'))).toBe(false);
    expect(await before({})(person('one@example.test'))).toBe(false);
    expect(await before({ ALLOWED_EMAILS: LIST })(person('one@example.test'))).toBeUndefined();
  });
});

// A body with no Content-Length, in pieces; `seen` counts what the server took.
function streamed(total, piece = 1000) {
  const seen = { bytes: 0, cancelled: false };
  const body = new ReadableStream(
    {
      pull(c) {
        if (seen.bytes >= total) return c.close();
        const n = Math.min(piece, total - seen.bytes);
        seen.bytes += n;
        c.enqueue(new Uint8Array(n).fill(97));
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { seen, body };
}

describe('readBytes', () => {
  test('gives the whole body up to the limit', async () => {
    const got = await readBytes(new Request('http://x', { method: 'POST', body: streamed(2500).body, duplex: 'half' }), 2500);
    expect(got.byteLength).toBe(2500);
    expect(got.every((b) => b === 97)).toBe(true);
    expect(await readBytes(new Request('http://x', { method: 'POST', body: 'hé' }), 3)).toEqual(new TextEncoder().encode('hé'));
    expect((await readBytes(new Request('http://x'), 10)).byteLength).toBe(0);
  });
  test('stops and cancels one byte over the limit', async () => {
    const s = streamed(1_000_000);
    expect(await readBytes(new Request('http://x', { method: 'POST', body: s.body, duplex: 'half' }), 2500)).toBeNull();
    expect(s.seen.bytes).toBeLessThanOrEqual(3000);
    expect(s.seen.cancelled).toBe(true);
    expect(await readBytes(new Request('http://x', { method: 'POST', body: 'abcd' }), 3)).toBeNull();
  });
});

function d1(files) {
  const db = new Database(':memory:');
  for (const f of files) db.exec(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => ({ success: true, meta: { changes: db.query(sql).run(...args).changes } }),
    all: async () => ({ success: true, results: db.query(sql).all(...args), meta: {} }),
    first: async () => db.query(sql).get(...args) ?? null,
  });
  return { raw: db, prepare: (s) => stmt(s), exec: async (s) => db.exec(s), batch: async (l) => Promise.all(l.map((s) => s.all())) };
}

describe('handlers', () => {
  const secret = 'test-secret-test-secret-test-secret-1234';
  let env;
  beforeEach(() => {
    const DB = d1(['migrations/0001_auth.sql', 'migrations/0002_sync.sql', 'migrations/0003_sync_folders.sql', 'migrations/0004_sync_yarn.sql', 'migrations/0006_sync_kinds.sql', 'migrations/0005_errors.sql']);
    env = { DB, PHOTOS: d1(['migrations-photos/0001_photos.sql']), BETTER_AUTH_SECRET: secret, ALLOWED_EMAILS: LIST };
  });
  function signedIn(email) {
    const id = email.split('@')[0];
    const now = new Date().toISOString();
    env.DB.raw.query('insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values (?, ?, ?, 1, ?, ?)').run(id, id, email, now, now);
    env.DB.raw.query('insert into session (id, token, userId, expiresAt, createdAt, updatedAt) values (?, ?, ?, ?, ?, ?)').run('s-' + id, 'tok-' + id, id, new Date(Date.now() + 40 * 864e5).toISOString(), now, now);
    const sig = createHmac('sha256', secret).update('tok-' + id).digest('base64');
    return '__Secure-better-auth.session_token=' + encodeURIComponent(`tok-${id}.${sig}`);
  }
  const req = (path, method, cookie, body, type = 'application/json') => new Request(SITES[0] + path, { method, headers: { origin: SITES[0], cookie, 'content-type': type }, body, duplex: 'half' });
  const rows = () => env.DB.raw.query('select count(*) n from sync_item').get().n;
  const jar = JSON.stringify({ shelf: [{ id: 'a', t: 5, data: { id: 'a' } }] });

  test('a listed account syncs and backs up', async () => {
    const c = signedIn('one@example.test');
    expect((await sync({ env, request: req('/api/sync', 'POST', c, jar) })).status).toBe(200);
    expect(rows()).toBe(1);
    const put = await backup({ env, request: req('/api/backup/photo:a', 'PUT', c, new Uint8Array([1, 2]), 'image/webp'), params: { key: ['photo:a'] } });
    expect(put.status).toBe(201);
  });
  test('a backup key that is not a correct web address part is refused', async () => {
    const c = signedIn('one@example.test');
    for (const method of ['GET', 'DELETE']) expect((await backup({ env, request: req('/api/backup/%25', method, c), params: { key: ['%'] } })).status).toBe(400);
  });
  test('a signed-in account that is not listed stores and reads nothing', async () => {
    const c = signedIn('stranger@example.test');
    expect((await sync({ env, request: req('/api/sync', 'POST', c, jar) })).status).toBe(403);
    expect(rows()).toBe(0);
    for (const method of ['PUT', 'GET', 'DELETE']) {
      const r = await backup({ env, request: req('/api/backup/photo:a', method, c, method === 'PUT' ? new Uint8Array([1]) : undefined, 'image/webp'), params: { key: ['photo:a'] } });
      expect(r.status).toBe(403);
    }
  });
  test('with no list an account that exists still syncs', async () => {
    delete env.ALLOWED_EMAILS;
    const c = signedIn('one@example.test');
    expect((await sync({ env, request: req('/api/sync', 'POST', c, jar) })).status).toBe(200);
  });
  test('sync stops reading at 1 MB without a Content-Length', async () => {
    const c = signedIn('one@example.test');
    const s = streamed(5_000_000, 100_000);
    expect((await sync({ env, request: req('/api/sync', 'POST', c, s.body) })).status).toBe(413);
    expect(s.seen.bytes).toBeLessThanOrEqual(1_100_000);
  });
  test('backup stops reading at 2 MB without a Content-Length', async () => {
    const c = signedIn('one@example.test');
    const s = streamed(9_000_000, 100_000);
    const r = await backup({ env, request: req('/api/backup/photo:a', 'PUT', c, s.body, 'image/webp'), params: { key: ['photo:a'] } });
    expect(r.status).toBe(413);
    expect(s.seen.bytes).toBeLessThanOrEqual(2_200_000);
  });
  test('the error log stops reading too', async () => {
    const s = streamed(5_000_000, 10_000);
    expect((await errors({ env, request: req('/api/errors', 'POST', '', s.body) })).status).toBe(413);
    expect(s.seen.bytes).toBeLessThanOrEqual(50_000);
  });
  test('the error log takes a body of exactly its limit in characters, also wide ones', async () => {
    const full = (ch) => {
      const base = JSON.stringify({ message: 'x', stack: '' });
      return JSON.stringify({ message: 'x', stack: ch.repeat(BODY_MAX - base.length) });
    };
    for (const ch of ['a', '\u20ac']) {
      expect(full(ch).length).toBe(BODY_MAX);
      expect((await errors({ env, request: req('/api/errors', 'POST', '', full(ch)) })).status).not.toBe(413);
    }
  });
  test('sync takes a Content-Length of exactly 1 MB and refuses one more', async () => {
    const c = signedIn('one@example.test');
    const at = (n) => {
      const r = req('/api/sync', 'POST', c, jar);
      r.headers.set('content-length', String(n));
      return sync({ env, request: r });
    };
    expect((await at(1_000_000)).status).toBe(200);
    expect((await at(1_000_001)).status).toBe(413);
  });
});
