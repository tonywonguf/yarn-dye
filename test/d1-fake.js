// Minimal D1 API over bun:sqlite, with the real migrations (shared by the server sync tests).
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';

export const MIGRATIONS = ['0001_auth.sql', '0002_sync.sql', '0003_sync_folders.sql', '0004_sync_yarn.sql', '0006_sync_kinds.sql'];
export function d1(users = []) {
  const db = new Database(':memory:');
  db.exec('pragma foreign_keys = on');
  for (const f of MIGRATIONS) db.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  for (const u of users) db.query(`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values (?, ?, ?, 1, 0, 0)`).run(u, u, u + '@x');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => db.query(sql).run(...args),
    all: async () => ({ results: db.query(sql).all(...args) }),
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      if (!list.length) throw new Error('D1 batch needs at least one statement');
      db.transaction(() => list.forEach((s) => s.run()))();
    },
  };
}
