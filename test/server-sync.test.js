import { expect, test, describe, beforeEach } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { syncUser } from '../server/sync.js';
import { authOptions, SITES } from '../server/auth-options.js';

// Minimal D1 API over bun:sqlite, with the real migrations.
function d1() {
  const db = new Database(':memory:');
  db.exec('pragma foreign_keys = on');
  for (const f of ['0001_auth.sql', '0002_sync.sql', '0003_sync_folders.sql', '0004_sync_yarn.sql', '0006_sync_kinds.sql']) db.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => db.query(sql).run(...args),
    all: async () => ({ results: db.query(sql).all(...args) }),
  });
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (list) => {
      if (!list.length) throw new Error('D1 batch needs at least one statement');
      db.transaction(() => list.forEach((s) => s.run()))();
    } };
}
const now = 1_800_000_000_000;
let db;
beforeEach(() => {
  db = d1();
  for (const u of ['u1', 'u2']) db.raw.query(`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values (?, ?, ?, 1, 0, 0)`).run(u, u, u + '@x');
});
const jar = (id, role) => ({ id, name: id, hex: '#00A3B4', role });

describe('server sync', () => {
  test('stores, merges newest-wins, keeps tombstones, per user', async () => {
    let r = await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 1, data: jar('a', 'cyan') }, { id: 'b', t: 1, data: jar('b', 'cyan') }] }, now);
    expect(r.status).toBe(200);
    expect(r.body.shelf).toHaveLength(2);
    r = await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 5, data: jar('a', 'black') }, { id: 'b', t: 3, deleted: true }], journal: [] }, now);
    r = await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 2, data: jar('a', 'yellow') }, { id: 'b', t: 2, data: jar('b', 'cyan') }] }, now);
    const m = Object.fromEntries(r.body.shelf.map((x) => [x.id, x]));
    expect(m.a.data.role).toBe('black');
    expect(m.b).toEqual({ id: 'b', t: 3, deleted: true });
    expect((await syncUser(db, 'u2', {}, now)).body).toEqual({ shelf: [], journal: [], folder: [], pref: [], yarn: [], color: [], recipe: [], batch: [], now, refused: 0 });
    r = await syncUser(db, 'u1', { folder: [{ id: 'f1', t: 1, data: { id: 'f1', name: 'Winter', parent: null } }] }, now);
    expect(r.body.folder[0].data.name).toBe('Winter');
    expect(r.body.shelf.length).toBe(2);
    r = await syncUser(db, 'u1', { pref: [{ id: 'profile', t: 1, data: { id: 'profile', name: 'Ana', color: '#E5197E' } }] }, now);
    expect(r.body.pref[0].data.name).toBe('Ana');
    r = await syncUser(db, 'u1', { yarn: [{ id: 'y1', t: 1, data: { id: 'y1', brand: 'Malabrigo', name: 'Rios', skeins: 3 } }] }, now);
    expect(r.body.yarn[0].data.name).toBe('Rios');
    expect(r.body.pref.length).toBe(1);
    r = await syncUser(db, 'u1', { yarn: [{ id: 'y1', t: 2, deleted: true }] }, now);
    expect(r.body.yarn[0]).toEqual({ id: 'y1', t: 2, deleted: true });
    expect((await syncUser(db, 'u1', { yarn: 'nope' }, now)).status).toBe(400);
  });
  test('ties: delete wins, otherwise the stored copy stays', async () => {
    await syncUser(db, 'u1', { journal: [{ id: 'j', t: 4, data: { id: 'j', hex: '#111111' } }] }, now);
    let r = await syncUser(db, 'u1', { journal: [{ id: 'j', t: 4, data: { id: 'j', hex: '#222222' } }] }, now);
    expect(r.body.journal[0].data.hex).toBe('#111111');
    r = await syncUser(db, 'u1', { journal: [{ id: 'j', t: 4, deleted: true }] }, now);
    expect(r.body.journal[0].deleted).toBe(true);
    r = await syncUser(db, 'u1', { journal: [{ id: 'j', t: 4, data: { id: 'j' } }] }, now);
    expect(r.body.journal[0].deleted).toBe(true);
  });
  test('bad input is refused and changes nothing', async () => {
    expect((await syncUser(db, 'u1', null, now)).status).toBe(400);
    expect((await syncUser(db, 'u1', 'x', now)).status).toBe(400);
    expect((await syncUser(db, 'u1', { shelf: 'x' }, now)).status).toBe(400);
    expect((await syncUser(db, 'u1', { shelf: 0 }, now)).status).toBe(400);
    expect((await syncUser(db, 'u1', { shelf: [], journal: [] }, now)).status).toBe(200);
    expect(db.raw.query('select count(*) n from sync_item').get().n).toBe(0);
  });
  test('more than 100 items are stored in batches', async () => {
    const shelf = Array.from({ length: 250 }, (_, i) => ({ id: 'j' + i, t: 1, data: { i } }));
    expect((await syncUser(db, 'u1', { shelf }, now)).body.shelf).toHaveLength(250);
  });
  test('deleting the user deletes the synced rows', async () => {
    await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 1, data: {} }] }, now);
    db.raw.query(`delete from "user" where id = 'u1'`).run();
    expect(db.raw.query('select count(*) n from sync_item').get().n).toBe(0);
  });
});

describe('auth options', () => {
  test('baseURL follows the host only for the two sites', () => {
    for (const site of SITES) expect(authOptions({ origin: site }).baseURL).toBe(site);
    expect(authOptions({ origin: 'https://evil.example' }).baseURL).toBe(SITES[0]);
    expect(authOptions({ origin: 'https://abc123.yarn-dye.example' }).trustedOrigins).toEqual(SITES);
  });
  test('production: secure httpOnly cookies, rate limit, telemetry off, no dev origin', () => {
    const o = authOptions({ origin: SITES[0], env: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' } });
    expect(o.advanced.useSecureCookies).toBe(true);
    expect(o.advanced.defaultCookieAttributes).toEqual({ httpOnly: true, secure: true, sameSite: 'lax' });
    expect(o.rateLimit.enabled).toBe(true);
    expect(o.rateLimit.storage).toBe('database');
    expect(o.rateLimit.customRules['/sign-in/social'].max).toBeLessThanOrEqual(10);
    expect(o.rateLimit.customRules['/delete-user'].max).toBeLessThanOrEqual(5);
    // Only a dev origin raises the limits (the local e2e suite).
    const dev = authOptions({ origin: SITES[0], env: { DEV_ORIGIN: 'http://localhost:8788' } });
    expect(dev.rateLimit.customRules['/sign-in/social'].max).toBe(200);
    expect(dev.rateLimit.customRules['/delete-user'].max).toBe(100);
    expect(o.telemetry.enabled).toBe(false);
    expect(o.account.encryptOAuthTokens).toBe(true);
    expect(o.user.deleteUser.enabled).toBe(true);
    expect(o.session).toEqual({ expiresIn: 60 * 86400, updateAge: 86400 });
    expect(o.socialProviders.google.clientId).toBe('id');
    expect(authOptions({ origin: SITES[0] }).socialProviders).toEqual({});
  });
  test('delete hook removes the synced rows', async () => {
    await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 1, data: {} }] }, now);
    await syncUser(db, 'u2', { shelf: [{ id: 'a', t: 1, data: {} }] }, now);
    await authOptions({ db, origin: SITES[0] }).user.deleteUser.beforeDelete({ id: 'u1' });
    expect(db.raw.query('select user_id from sync_item').all()).toEqual([{ user_id: 'u2' }]);
    await authOptions({ origin: SITES[0] }).user.deleteUser.beforeDelete({ id: 'u2' }); // no db: no throw
  });
  test('dev origin is trusted only when set', () => {
    const o = authOptions({ origin: 'http://localhost:8788', env: { DEV_ORIGIN: 'http://localhost:8788' } });
    expect(o.trustedOrigins).toContain('http://localhost:8788');
    expect(o.baseURL).toBe('http://localhost:8788');
    expect(o.advanced.useSecureCookies).toBe(false);
  });
  test('named color kinds are stored and returned', async () => {
    const color = { id: 'k-1-abcdef', name: 'Sea Glass', lab: [71.42, -18.3, 4.11], tol: 3 };
    const recipe = { id: 'k-1-abcdef~_', colorId: 'k-1-abcdef', baseKey: '_', dos: 1, k: {}, rev: 1 };
    const batch = { id: 'b-1-xyz', colorId: 'k-1-abcdef', baseKey: '_', lab: [70, -20, 5] };
    let r = await syncUser(db, 'u1', { color: [{ id: color.id, t: 1, data: color }], recipe: [{ id: recipe.id, t: 1, data: recipe }], batch: [{ id: batch.id, t: 1, data: batch }] }, now);
    expect(r.status).toBe(200);
    r = await syncUser(db, 'u1', {}, now);
    expect(r.body.color[0].data.name).toBe('Sea Glass');
    expect(r.body.recipe[0].data.colorId).toBe('k-1-abcdef');
    expect(r.body.batch[0].data.lab).toEqual([70, -20, 5]);
    r = await syncUser(db, 'u1', { color: [{ id: color.id, t: 2, deleted: true }] }, now);
    expect(r.body.color[0]).toEqual({ id: color.id, t: 2, deleted: true });
    expect((await syncUser(db, 'u1', { color: 'nope' }, now)).status).toBe(400);
  });
  test('a row of an unknown kind is skipped with status 200 and stays stored', async () => {
    await syncUser(db, 'u1', { shelf: [{ id: 'a', t: 1, data: jar('a', 'cyan') }] }, now);
    db.raw.query(`insert into sync_item (user_id, kind, id, t, deleted, data) values ('u1', 'future', 'x', 1, 0, '{"a":1}')`).run();
    db.raw.query(`insert into sync_item (user_id, kind, id, t, deleted, data) values ('u1', 'future', 'y', 1, 1, null)`).run();
    const r = await syncUser(db, 'u1', {}, now);
    expect(r.status).toBe(200);
    expect(r.body.future).toBeUndefined();
    expect(r.body.shelf).toHaveLength(1);
    expect(Object.keys(r.body).sort()).toEqual(['batch', 'color', 'folder', 'journal', 'now', 'pref', 'recipe', 'refused', 'shelf', 'yarn']);
    expect(db.raw.query(`select count(*) n from sync_item where kind = 'future'`).get().n).toBe(2);
  });
  test('migration 0006 keeps every row and drops the check on kind', async () => {
    const raw = new Database(':memory:');
    for (const f of ['0001_auth.sql', '0002_sync.sql', '0003_sync_folders.sql', '0004_sync_yarn.sql']) raw.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
    raw.query(`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values ('u', 'u', 'u@x', 1, 0, 0)`).run();
    raw.query(`insert into sync_item values ('u', 'yarn', 'y1', 5, 0, '{"id":"y1"}')`).run();
    raw.query(`insert into sync_item values ('u', 'journal', 'j1', 6, 1, null)`).run();
    expect(() => raw.query(`insert into sync_item values ('u', 'color', 'c', 1, 0, '{}')`).run()).toThrow();
    raw.exec(readFileSync(new URL('../migrations/0006_sync_kinds.sql', import.meta.url), 'utf8'));
    expect(raw.query('select user_id, kind, id, t, deleted, data from sync_item order by id').all()).toEqual([
      { user_id: 'u', kind: 'journal', id: 'j1', t: 6, deleted: 1, data: null },
      { user_id: 'u', kind: 'yarn', id: 'y1', t: 5, deleted: 0, data: '{"id":"y1"}' },
    ]);
    raw.query(`insert into sync_item values ('u', 'color', 'c', 1, 0, '{}')`).run();
    raw.exec('pragma foreign_keys = on');
    raw.query(`delete from "user" where id = 'u'`).run();
    expect(raw.query('select count(*) n from sync_item').get().n).toBe(0);
    expect(() => raw.query(`insert into sync_item values ('u', 'color', 'c', 1, 0, '{}')`).run()).toThrow();
  });
});
