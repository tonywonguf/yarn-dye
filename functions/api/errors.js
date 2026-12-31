// POST /api/errors: the app's own error log. See server/errors.js and public/privacy.
import { BODY_MAX, cleanReport, clientKey, logError } from '../../server/errors.js';
import { SITES } from '../../server/auth-options.js';
import { readBytes } from '../../server/body.js';

const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin');
  const allowed = env.DEV_ORIGIN ? [...SITES, env.DEV_ORIGIN] : SITES;
  if (!allowed.includes(origin)) return reply(403, { error: 'origin' });
  // BODY_MAX counts characters; one character is at most 3 bytes.
  const bytes = await readBytes(request, BODY_MAX * 3);
  const text = bytes && new TextDecoder().decode(bytes);
  if (!bytes || text.length > BODY_MAX) return reply(413, { error: 'too big' });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'bad json' });
  }
  const report = cleanReport(body);
  if (!report) return reply(400, { error: 'bad report' });
  const now = Date.now();
  const client = await clientKey(request.headers.get('cf-connecting-ip'), now, env.BETTER_AUTH_SECRET || '');
  const r = await logError(env.DB, report, client, now);
  return reply(r.status, r.body);
}
