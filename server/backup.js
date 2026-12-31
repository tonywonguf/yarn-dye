// Photo backup in its own D1 database (binding PHOTOS, free plan: 500 MB for each database).
// Every row has the user id from the session, so one user can never read or write another
// user's files. A file is stored in parts of at most PART bytes (table photo_chunk) and one row
// with its type and size (table photo_obj).
export const KEY_RE = /^(photo|thumb|card|bphoto|bthumb|bcard):[A-Za-z0-9_-]{1,80}$/;
export const TYPES = ['image/webp', 'image/jpeg'];
export const MAX_OBJECT = 2 * 1024 * 1024;
export const PART = 90000; // a D1 statement is at most 100 KB, a row at most 2 MB
export const QUOTA = 400 * 1024 * 1024; // each user
export const TOTAL = 450 * 1024 * 1024; // all users, under the 500 MB free limit of the database

export async function listAll(db, userId) {
  const r = await db.prepare('select key, size from photo_obj where user_id = ? order by key').bind(userId).all();
  return r.results.map((o) => ({ key: o.key, size: o.size }));
}

async function totalBytes(db) {
  const r = await db.prepare('select coalesce(sum(size), 0) as n from photo_obj').first();
  return r.n;
}

// The limit for this user: the user quota, or less when the database is nearly full.
export const limitFor = (mine, all) => Math.min(QUOTA, mine + Math.max(0, TOTAL - all));

export async function deleteAll(db, userId) {
  const n = (await listAll(db, userId)).length;
  await db.batch([db.prepare('delete from photo_chunk where user_id = ?').bind(userId), db.prepare('delete from photo_obj where user_id = ?').bind(userId)]);
  return n;
}

// The user can delete their account while a photo of their second phone comes in. The user is gone then, so the photo goes too.
// The photo that lands before the user goes: afterDelete in auth-options.js. r: the answer of backup().
// userThere(): looks for the user, not for the session, because a sign-out must not remove a photo.
export async function dropOrphan(db, userId, r, userThere) {
  if (r.status !== 201 || (await userThere())) return r;
  await deleteAll(db, userId);
  return { status: 401 };
}

export function parts(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += PART) out.push(bytes.subarray(i, i + PART));
  return out;
}

function join(rows) {
  const n = rows.reduce((a, r) => a + r.byteLength, 0);
  const out = new Uint8Array(n);
  let at = 0;
  for (const r of rows) {
    out.set(r, at);
    at += r.byteLength;
  }
  return out;
}
const bytesOf = (d) => (d instanceof Uint8Array ? d : Array.isArray(d) ? Uint8Array.from(d) : new Uint8Array(d));

// req: { method, key ('' for the whole backup), type, size, body (Uint8Array for PUT) }
export async function backup(db, userId, req) {
  const { method, key } = req;
  if (!key) {
    if (method === 'GET') {
      const all = await listAll(db, userId);
      const bytes = all.reduce((a, o) => a + o.size, 0);
      return {
        status: 200,
        json: {
          keys: all.map((o) => o.key),
          bytes,
          limit: limitFor(bytes, await totalBytes(db)),
        },
      };
    }
    if (method === 'DELETE') return { status: 200, json: { deleted: await deleteAll(db, userId) } };
    return { status: 405 };
  }
  if (!KEY_RE.test(key)) return { status: 400 };
  if (method === 'GET') {
    const o = await db.prepare('select type, size, chunks from photo_obj where user_id = ? and key = ?').bind(userId, key).first();
    if (!o) return { status: 404 };
    const r = await db.prepare('select data from photo_chunk where user_id = ? and key = ? order by n').bind(userId, key).all();
    const body = join(r.results.map((x) => bytesOf(x.data)));
    if (r.results.length !== o.chunks || body.byteLength !== o.size) return { status: 404 };
    return { status: 200, body, type: o.type };
  }
  if (method === 'DELETE') {
    await db.batch([db.prepare('delete from photo_chunk where user_id = ? and key = ?').bind(userId, key), db.prepare('delete from photo_obj where user_id = ? and key = ?').bind(userId, key)]);
    return { status: 204 };
  }
  if (method === 'PUT') {
    if (!TYPES.includes(req.type)) return { status: 415 };
    const body = req.body;
    if (!body || !(body.byteLength > 0) || body.byteLength > MAX_OBJECT) return { status: 413 };
    // A replaced file does not count: leave its old size out of both sums.
    const list = await listAll(db, userId);
    const old = list.reduce((a, o) => a + (o.key === key ? o.size : 0), 0);
    const mine = list.reduce((a, o) => a + o.size, 0) - old;
    const all = (await totalBytes(db)) - old;
    if (mine + body.byteLength > limitFor(mine, all)) return { status: 507 };
    const ps = parts(body);
    await db.batch([
      db.prepare('delete from photo_chunk where user_id = ? and key = ?').bind(userId, key),
      ...ps.map((p, n) => db.prepare('insert into photo_chunk (user_id, key, n, data) values (?, ?, ?, ?)').bind(userId, key, n, p)),
      db
        .prepare(
          'insert into photo_obj (user_id, key, type, size, chunks, at) values (?, ?, ?, ?, ?, ?) on conflict (user_id, key) do update set type = excluded.type, size = excluded.size, chunks = excluded.chunks, at = excluded.at',
        )
        .bind(userId, key, req.type, body.byteLength, ps.length, Date.now()),
    ]);
    return { status: 201 };
  }
  return { status: 405 };
}
