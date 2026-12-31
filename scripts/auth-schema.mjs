// Writes the Better Auth tables as SQL for D1 (migrations/0001_auth.sql).
// Usage: bun scripts/auth-schema.mjs
import { Database } from 'bun:sqlite';
import { getMigrations } from 'better-auth/db/migration';
import { writeFileSync } from 'node:fs';
import { authOptions } from '../server/auth-options.js';

const opts = authOptions({ db: new Database(':memory:'), env: { BETTER_AUTH_SECRET: 'x'.repeat(32), GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x' }, origin: 'https://yarn-dye.example' });
const { compileMigrations } = await getMigrations(opts);
const sql = await compileMigrations();
writeFileSync(new URL('../migrations/0001_auth.sql', import.meta.url), '-- Better Auth 1.7.31 schema, written by scripts/auth-schema.mjs\n' + sql + '\n');
console.log(sql);
