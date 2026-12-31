// An in-memory account for the e2e suite that has no Pages Functions: the same merge rules as server/sync.js.
import { checkItems, mergeItems } from '../src/sync.js';
import { KINDS } from '../server/sync.js';

export const USER = { id: 'u1', name: 'Test Dyer', email: 'dyer@example.test' };
export const SIGNED_IN = { 'yd.v1.account': { signedIn: true, ...USER } };

// st.session: the answer of the session check: 'user', 'none', 'wifi' (a login page) or a status number.
// st.sync: 200, or the status that /api/sync gives.
export async function fakeAccount(ctx) {
  const st = { db: Object.fromEntries(KINDS.map((k) => [k, []])), posts: [], errors: [], session: 'user', sync: 200 };
  await ctx.route('**/api/**', async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/api/auth/get-session') {
      if (st.session === 'user') return r.fulfill({ json: { user: USER } });
      if (st.session === 'none') return r.fulfill({ json: null });
      if (st.session === 'wifi') return r.fulfill({ contentType: 'text/html', body: '<h1>Airport Wi-Fi</h1>' });
      return r.fulfill({ status: st.session, body: 'busy' });
    }
    if (path === '/api/sync') {
      if (st.sync !== 200) return r.fulfill({ status: st.sync, body: 'busy' });
      const body = r.request().postDataJSON();
      const now = Date.now();
      const got = KINDS.map((k) => [k, checkItems(body[k] ?? [], now)]);
      if (got.some(([, x]) => !x)) return r.fulfill({ status: 400, json: { error: 'bad', now } });
      st.posts.push(body);
      for (const [k, { rows }] of got) st.db[k] = mergeItems(rows.map((x) => (x.deleted ? { id: x.id, t: x.t, deleted: true } : { id: x.id, t: x.t, data: JSON.parse(x.data) })), st.db[k]);
      return r.fulfill({ json: { ...st.db, now, refused: got.reduce((n, [, x]) => n + x.refused, 0) } });
    }
    if (path === '/api/errors') {
      st.errors.push(r.request().postDataJSON());
      return r.fulfill({ status: 204 });
    }
    if (path === '/api/backup') return r.fulfill({ json: { keys: [], bytes: 0, limit: 4e8 } });
    if (path.startsWith('/api/backup/')) return r.fulfill({ status: 201, json: {} });
    return r.fulfill({ status: 404 });
  });
  st.has = (kind, id) => st.db[kind].find((x) => x.id === id && !x.deleted);
  return st;
}

// Fills the phone one time, before the first page of the context loads.
export const seed = (ctx, data) =>
  ctx.addInitScript((d) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    for (const k in d) localStorage.setItem(k, JSON.stringify(d[k]));
  }, data);

export const entry = (id, hex, x = {}) => ({ id, hex, name: 'Test ' + id, mix: 'M 14.0 g · Y 16.0 g', conf: null, settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' }, folderId: null, note: '', savedAt: '2026-12-01T10:00:00.000Z', ...x });
export const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('yd.v1.' + k) || 'null'), key);
