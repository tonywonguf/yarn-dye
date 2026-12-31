import { expect, test, describe, beforeEach } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { backup, deleteAll, dropOrphan, listAll, parts, limitFor, KEY_RE, QUOTA, TOTAL, MAX_OBJECT, PART } from '../server/backup.js';
import { authOptions, SITES } from '../server/auth-options.js';

// Minimal D1 API over bun:sqlite with the real photo migration. It keeps the D1 limits that matter
// here: at most 100 bound values, and no bound blob over 2 MB. Blobs come back as arrays of numbers, as in D1.
function d1db() {
  const raw = new Database(':memory:');
  raw.exec(readFileSync(new URL('../migrations-photos/0001_photos.sql', import.meta.url), 'utf8'));
  const out = (row) => row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Uint8Array ? [...v] : v]));
  const stmt = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => {
      if (a.length > 100) throw new Error('too many bound values');
      for (const v of a) if (v instanceof Uint8Array && v.byteLength > 2_000_000) throw new Error('blob too big');
      return stmt(sql, a);
    },
    run: async () => raw.query(sql).run(...args),
    first: async () => out(raw.query(sql).get(...args)),
    all: async () => ({
      results: raw
        .query(sql)
        .all(...args)
        .map(out),
    }),
  });
  return {
    raw,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      if (!list.length) throw new Error('D1 batch needs at least one statement');
      raw.transaction(() => list.forEach((s) => raw.query(s.sql).run(...s.args)))();
    },
  };
}

const bytes = (n, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed) & 255);
const put = (db, user, key, size = 10, type = 'image/webp', seed = 1) => backup(db, user, { method: 'PUT', key, type, body: bytes(size, seed) });
const rows = (db, table) => db.raw.query(`select count(*) as n from ${table}`).get().n;

let db;
beforeEach(() => {
  db = d1db();
});

describe('backup on D1', () => {
  test('keys are checked', () => {
    for (const k of ['photo:abc123', 'thumb:c-1_x', 'card:e1', 'bphoto:abc', 'bthumb:b-1-x', 'bcard:b1']) expect(KEY_RE.test(k)).toBe(true);
    for (const k of ['photo:', 'x:abc', '../photo:a', 'photo:a/b', 'photo:' + 'a'.repeat(81), 'u/other/photo:a', 'bphotox:a', 'yarn:y1', 'Bphoto:a']) expect(KEY_RE.test(k)).toBe(false);
  });
  test('parts are at most PART bytes and keep every byte', () => {
    expect(PART).toBe(90000);
    const b = bytes(PART * 2 + 5);
    const ps = parts(b);
    expect(ps.map((p) => p.byteLength)).toEqual([PART, PART, 5]);
    expect(parts(bytes(PART)).length).toBe(1);
    expect(parts(bytes(PART + 1)).length).toBe(2);
    expect(Buffer.concat(ps).equals(Buffer.from(b))).toBe(true);
  });
  test('a 2 MB photo goes up in parts and comes back byte for byte', async () => {
    const b = bytes(MAX_OBJECT, 9);
    expect(
      (
        await backup(db, 'u1', {
          method: 'PUT',
          key: 'photo:big',
          type: 'image/jpeg',
          body: b,
        })
      ).status,
    ).toBe(201);
    expect(rows(db, 'photo_chunk')).toBe(Math.ceil(MAX_OBJECT / PART));
    const g = await backup(db, 'u1', { method: 'GET', key: 'photo:big' });
    expect(g.status).toBe(200);
    expect(g.type).toBe('image/jpeg');
    expect(Buffer.from(g.body).equals(Buffer.from(b))).toBe(true);
  });
  test('a second put of a key replaces it, with no old parts left', async () => {
    await put(db, 'u1', 'photo:a', PART * 3);
    expect(rows(db, 'photo_chunk')).toBe(3);
    await put(db, 'u1', 'photo:a', 20, 'image/jpeg', 5);
    expect(rows(db, 'photo_chunk')).toBe(1);
    const g = await backup(db, 'u1', { method: 'GET', key: 'photo:a' });
    expect(g.type).toBe('image/jpeg');
    expect(Buffer.from(g.body).equals(Buffer.from(bytes(20, 5)))).toBe(true);
    expect((await backup(db, 'u1', { method: 'GET', key: '' })).json.bytes).toBe(20);
  });
  test('put, list, get, delete, per user', async () => {
    expect((await put(db, 'u1', 'photo:a')).status).toBe(201);
    expect((await put(db, 'u1', 'thumb:e1', 5)).status).toBe(201);
    expect((await put(db, 'u2', 'photo:z')).status).toBe(201);
    expect((await backup(db, 'u1', { method: 'GET', key: '' })).json).toEqual({
      keys: ['photo:a', 'thumb:e1'],
      bytes: 15,
      limit: QUOTA,
    });
    expect((await backup(db, 'u1', { method: 'GET', key: 'photo:a' })).status).toBe(200);
    expect((await backup(db, 'u1', { method: 'GET', key: 'photo:z' })).status).toBe(404); // other user's file
    expect((await backup(db, 'u2', { method: 'GET', key: 'photo:a' })).status).toBe(404);
    expect((await backup(db, 'u1', { method: 'DELETE', key: 'photo:z' })).status).toBe(204); // no effect on u2
    expect((await backup(db, 'u2', { method: 'GET', key: 'photo:z' })).status).toBe(200);
    expect((await backup(db, 'u1', { method: 'DELETE', key: 'photo:a' })).status).toBe(204);
    expect((await backup(db, 'u1', { method: 'GET', key: '' })).json.keys).toEqual(['thumb:e1']);
    expect((await backup(db, 'u1', { method: 'DELETE', key: '' })).json).toEqual({ deleted: 1 });
    expect(await listAll(db, 'u1')).toEqual([]);
    expect(await listAll(db, 'u2')).toEqual([{ key: 'photo:z', size: 10 }]);
    expect(rows(db, 'photo_chunk')).toBe(1);
  });
  test('a file with missing parts reads as missing', async () => {
    await put(db, 'u1', 'photo:a', PART + 3);
    db.raw.query('delete from photo_chunk where n = 1').run();
    expect((await backup(db, 'u1', { method: 'GET', key: 'photo:a' })).status).toBe(404);
  });
  test('a file whose size does not match its parts reads as missing', async () => {
    await put(db, 'u1', 'photo:a', PART + 3);
    db.raw.query("update photo_obj set size = size + 1 where key = 'photo:a'").run(); // parts right, size wrong
    expect((await backup(db, 'u1', { method: 'GET', key: 'photo:a' })).status).toBe(404);
  });
  test('the user quota counts only that user files, and a replace once', async () => {
    db.raw.query('insert into photo_obj (user_id, key, type, size, chunks, at) values (?, ?, ?, ?, ?, ?)').run('u1', 'photo:big', 'image/webp', QUOTA - 30, 1, 0);
    expect((await put(db, 'u1', 'photo:a', 20)).status).toBe(201);
    expect((await put(db, 'u1', 'photo:a', 30)).status).toBe(201); // replaces 20: exactly at the quota
    expect((await put(db, 'u1', 'photo:b', 1)).status).toBe(507);
    expect((await put(db, 'u2', 'photo:b', 1)).status).toBe(201);
  });
  test('refuses bad keys, types, sizes and methods', async () => {
    expect((await put(db, 'u1', 'nope')).status).toBe(400);
    expect((await put(db, 'u1', 'photo:a', 10, 'text/html')).status).toBe(415);
    expect((await put(db, 'u1', 'photo:a', 0)).status).toBe(413);
    expect(
      (
        await backup(db, 'u1', {
          method: 'PUT',
          key: 'photo:a',
          type: 'image/jpeg',
          body: null,
        })
      ).status,
    ).toBe(413);
    expect((await put(db, 'u1', 'photo:a', MAX_OBJECT + 1)).status).toBe(413);
    expect((await put(db, 'u1', 'photo:a', MAX_OBJECT)).status).toBe(201);
    expect((await backup(db, 'u1', { method: 'POST', key: 'photo:a' })).status).toBe(405);
    expect((await backup(db, 'u1', { method: 'POST', key: '' })).status).toBe(405);
  });
  test('limit: the user quota, or less when the database is nearly full', () => {
    expect(QUOTA).toBe(400 * 1024 * 1024);
    expect(TOTAL).toBe(450 * 1024 * 1024);
    expect(limitFor(0, 0)).toBe(QUOTA);
    expect(limitFor(10, TOTAL - 5)).toBe(15);
    expect(limitFor(10, TOTAL + 5)).toBe(10);
    expect(limitFor(10, TOTAL - QUOTA + 10)).toBe(QUOTA);
    expect(limitFor(10, TOTAL - QUOTA + 9)).toBe(QUOTA);
    expect(limitFor(10, TOTAL - QUOTA + 11)).toBe(QUOTA - 1);
  });
  test('over the limit answers 507 and stores nothing; a replace does not count twice', async () => {
    // A fake big file of another user fills the database up to 30 bytes under the total.
    db.raw.query('insert into photo_obj (user_id, key, type, size, chunks, at) values (?, ?, ?, ?, ?, ?)').run('u2', 'photo:big', 'image/webp', TOTAL - 30, 1, 0);
    expect((await put(db, 'u1', 'photo:a', 20)).status).toBe(201);
    expect((await put(db, 'u1', 'photo:a', 30)).status).toBe(201); // replaces 20: 30 of 30
    expect((await put(db, 'u1', 'photo:b', 1)).status).toBe(507);
    expect(await listAll(db, 'u1')).toEqual([{ key: 'photo:a', size: 30 }]);
    expect((await backup(db, 'u1', { method: 'GET', key: '' })).json).toEqual({
      keys: ['photo:a'],
      bytes: 30,
      limit: 30,
    });
  });
  test('delete my data also deletes the photo rows of that user only', async () => {
    await put(db, 'u1', 'photo:a', PART + 1);
    await put(db, 'u2', 'photo:a');
    await authOptions({
      origin: SITES[0],
      photos: db,
    }).user.deleteUser.beforeDelete({ id: 'u1' });
    expect(await listAll(db, 'u1')).toEqual([]);
    expect(await listAll(db, 'u2')).toHaveLength(1);
    expect(rows(db, 'photo_chunk')).toBe(1);
    expect(await deleteAll(db, 'u1')).toBe(0);
  });
  // The account goes in three steps: beforeDelete, the user row, afterDelete (better-auth). A file of a phone can come in at each step.
  test('a photo that comes in while the account goes away does not stay', async () => {
    for (const [writeAt, checkAt] of [[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [3, 3]]) {
      const { beforeDelete, afterDelete } = authOptions({ origin: SITES[0], photos: db }).user.deleteUser;
      let user = true;
      const steps = [() => beforeDelete({ id: 'u1' }), () => (user = false), () => afterDelete && afterDelete({ id: 'u1' })];
      const run = async (from, to) => { for (const s of steps.slice(from, to)) await s(); };
      await run(0, writeAt);
      const r = await put(db, 'u1', 'photo:late');
      await run(writeAt, checkAt);
      await dropOrphan(db, 'u1', r, async () => user);
      await run(checkAt, 3);
      expect([writeAt, checkAt, await listAll(db, 'u1')]).toEqual([writeAt, checkAt, []]);
    }
  });
  test('a photo stays when its user is there, also when the user signs out at that time; the answer is the same', async () => {
    const r = await put(db, 'u1', 'photo:a');
    expect(await dropOrphan(db, 'u1', r, async () => true)).toBe(r);
    expect(await listAll(db, 'u1')).toHaveLength(1);
    // An answer that wrote nothing does not ask for the user.
    const refused = { status: 507 };
    expect(await dropOrphan(db, 'u1', refused, () => { throw new Error('asked'); })).toBe(refused);
    // No answer about the user: nothing goes away.
    await expect(dropOrphan(db, 'u1', r, async () => { throw new Error('D1 is busy'); })).rejects.toThrow('D1 is busy');
    expect(await listAll(db, 'u1')).toHaveLength(1);
    await put(db, 'u2', 'photo:b');
    expect((await dropOrphan(db, 'u1', r, async () => false)).status).toBe(401);
    expect([(await listAll(db, 'u1')).length, (await listAll(db, 'u2')).length]).toEqual([0, 1]);
  });
});
