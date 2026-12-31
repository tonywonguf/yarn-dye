import { makeAuth } from '../../server/auth.js';
import { syncUser } from '../../server/sync.js';
import { SITES } from '../../server/auth-options.js';
import { allowedList, mayStore } from '../../server/allow.js';
import { readBytes } from '../../server/body.js';

const MAX_BODY = 1_000_000;
const json = (status, body) => new Response(JSON.stringify(body ?? {}), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin');
  const allowed = env.DEV_ORIGIN ? [...SITES, env.DEV_ORIGIN] : SITES;
  if (!allowed.includes(origin)) return json(403, { error: 'origin' });
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) return json(413, { error: 'too big' });
  const session = await makeAuth(env, request).api.getSession({ headers: request.headers });
  if (!session) return json(401, { error: 'signed out' });
  if (!mayStore(session.user, allowedList(env.ALLOWED_EMAILS))) return json(403, { error: 'not allowed' });
  const bytes = await readBytes(request, MAX_BODY);
  if (!bytes) return json(413, { error: 'too big' });
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json(400, { error: 'bad json' });
  }
  const r = await syncUser(env.DB, session.user.id, body, Date.now());
  return json(r.status, r.body);
}
