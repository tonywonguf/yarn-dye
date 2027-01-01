import { makeAuth } from '../../../server/auth.js';
import { backup, dropOrphan, MAX_OBJECT } from '../../../server/backup.js';
import { SITES } from '../../../server/auth-options.js';
import { allowedList, mayStore } from '../../../server/allow.js';
import { readBytes } from '../../../server/body.js';

const json = (status, body) => new Response(JSON.stringify(body ?? {}), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequest({ request, env, params }) {
  if (!env.PHOTOS) return json(503, { error: 'backup is not set up' });
  const method = request.method;
  if (method !== 'GET') {
    const allowed = env.DEV_ORIGIN ? [...SITES, env.DEV_ORIGIN] : SITES;
    if (!allowed.includes(request.headers.get('origin'))) return json(403, { error: 'origin' });
  }
  const session = await makeAuth(env, request).api.getSession({ headers: request.headers });
  if (!session) return json(401, { error: 'signed out' });
  if (!mayStore(session.user, allowedList(env.ALLOWED_EMAILS))) return json(403, { error: 'not allowed' });
  let key = Array.isArray(params.key) ? params.key.join('/') : params.key || '';
  try {
    key = decodeURIComponent(key);
  } catch {
    return json(400, { error: 'key' });
  }
  let body = null;
  if (method === 'PUT') {
    if (Number(request.headers.get('content-length') || 0) > MAX_OBJECT) return new Response(null, { status: 413 });
    body = await readBytes(request, MAX_OBJECT);
    if (!body) return new Response(null, { status: 413 });
  }
  const user = session.user.id;
  const done = await backup(env.PHOTOS, user, { method, key, type: request.headers.get('content-type'), body });
  const r = await dropOrphan(env.PHOTOS, user, done, () => env.DB.prepare('select id from "user" where id = ?').bind(user).first());
  if (r.body) return new Response(r.body, { status: r.status, headers: { 'content-type': r.type, 'cache-control': 'private, no-store' } });
  return r.json ? json(r.status, r.json) : new Response(null, { status: r.status });
}
