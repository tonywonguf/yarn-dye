// Server side of the error log (functions/api/errors.js): check, trim, rate-limit, store.
import { MESSAGE_MAX, STACK_MAX, scrub } from '../src/errlog.js';

export const BODY_MAX = 8192;
// Per client: at most this many reports in WINDOW_MS.
export const CLIENT_MAX = 20;
export const WINDOW_MS = 10 * 60 * 1000;
// All clients together: at most this many reports in DAY_MS. A sender who changes address
// cannot fill the database.
export const GLOBAL_MAX = 500;
export const DAY_MS = 24 * 60 * 60 * 1000;
// Rows older than this are deleted.
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const KINDS = ['error', 'rejection', 'save'];
const short = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

// Returns a clean report or null. Fields not in the list are dropped.
export function cleanReport(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (!KINDS.includes(body.kind) || typeof body.message !== 'string' || !body.message.trim()) return null;
  return {
    kind: body.kind,
    message: scrub(short(body.message, STACK_MAX), MESSAGE_MAX),
    stack: scrub(short(body.stack, STACK_MAX), STACK_MAX),
    route: /^[a-z-]{0,20}$/.test(short(body.route, 21)) ? short(body.route, 21) : '',
    version: short(body.version, 20),
    ua: /^[A-Za-z]{1,10}( mobile)?$/.test(short(body.ua, 20)) ? short(body.ua, 20) : 'Other',
  };
}

// A daily salted hash of the address: enough to rate-limit, not to follow a person.
// The user agent is not part of the key: a sender could change it on each request.
export async function clientKey(ip, now, secret = '') {
  const day = Math.floor(now / DAY_MS);
  const data = new TextEncoder().encode(`${secret}|${day}|${ip || ''}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...hash.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function logError(db, report, client, now) {
  const { results } = await db.prepare('select count(*) as n from "error_log" where "client" = ? and "at" > ?').bind(client, now - WINDOW_MS).all();
  if ((results[0] && results[0].n) >= CLIENT_MAX) return { status: 429, body: { error: 'slow down' } };
  const day = await db.prepare('select count(*) as n from "error_log" where "at" > ?').bind(now - DAY_MS).all();
  if ((day.results[0] && day.results[0].n) >= GLOBAL_MAX) return { status: 429, body: { error: 'slow down' } };
  await db
    .prepare('insert into "error_log" ("at", "kind", "message", "stack", "route", "version", "ua", "client") values (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(now, report.kind, report.message, report.stack, report.route, report.version, report.ua, client)
    .run();
  await db.prepare('delete from "error_log" where "at" < ?').bind(now - KEEP_MS).run();
  return { status: 204, body: null };
}
