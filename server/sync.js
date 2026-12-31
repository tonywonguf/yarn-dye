// POST /api/sync: store the phone's items (newest change wins, deletes win ties, the server
// copy wins a full tie) and return every item of the user, the server time (`now`) and the number of
// items that were not correct (`refused`). The phone uses `now` to correct a wrong clock.
import { checkItems } from '../src/sync.js';

// color, recipe, batch: named colors. A row of a kind that this build does not
// know is skipped, so a rollback never fails on newer data.
export const KINDS = ['shelf', 'journal', 'folder', 'pref', 'yarn', 'color', 'recipe', 'batch'];
const UPSERT = `insert into sync_item (user_id, kind, id, t, deleted, data) values (?, ?, ?, ?, ?, ?)
on conflict (user_id, kind, id) do update set t = excluded.t, deleted = excluded.deleted, data = excluded.data
where excluded.t > sync_item.t or (excluded.t = sync_item.t and excluded.deleted > sync_item.deleted)`;

export async function syncUser(db, userId, body, now) {
  if (!body || typeof body !== 'object') return { status: 400 };
  const rows = {};
  let refused = 0;
  for (const k of KINDS) {
    const c = checkItems(body[k] ?? [], now);
    if (!c) return { status: 400, body: { error: `bad list: ${k}`, now } };
    rows[k] = c.rows;
    refused += c.refused;
  }
  const stmts = [];
  for (const k of KINDS) for (const r of rows[k]) stmts.push(db.prepare(UPSERT).bind(userId, k, r.id, r.t, r.deleted ? 1 : 0, r.data));
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
  const { results } = await db.prepare('select kind, id, t, deleted, data from sync_item where user_id = ?').bind(userId).all();
  const out = Object.fromEntries(KINDS.map((k) => [k, []]));
  for (const r of results) if (out[r.kind]) out[r.kind].push(r.deleted ? { id: r.id, t: r.t, deleted: true } : { id: r.id, t: r.t, data: JSON.parse(r.data) });
  return { status: 200, body: { ...out, now, refused } };
}
