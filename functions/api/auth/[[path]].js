import { makeAuth } from '../../../server/auth.js';

const ADDRESS_MS = 60 * 60 * 1000;

export async function onRequest({ request, env }) {
  const r = await makeAuth(env, request).handler(request);
  await env.DB.prepare('delete from "rateLimit" where "lastRequest" < ?').bind(Date.now() - ADDRESS_MS).run().catch(() => {});
  return r;
}
