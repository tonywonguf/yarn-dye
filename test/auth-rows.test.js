// What a sign-in leaves in the database: the real auth route with a mock provider, and the real migrations.
import { afterAll, expect, test } from 'bun:test';
import { onRequest as auth } from '../functions/api/auth/[[path]].js';
import { d1 } from './d1-fake.js';

const ORIGIN = 'http://localhost:8788';
const env = { DB: d1(), BETTER_AUTH_SECRET: 'x'.repeat(40), ALLOWED_EMAILS: 'ana@example.test', DEV_ORIGIN: ORIGIN, MOCK_OAUTH_URL: 'http://mock.test' };
const person = { sub: '42', id: '42', email: 'ana@example.test', email_verified: true, emailVerified: true, name: 'Ana' };
const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) =>
  String(u.url || u).includes('/token')
    ? Response.json({ access_token: 'ACCESS', refresh_token: 'REFRESH', id_token: `${part({ alg: 'none' })}.${part(person)}.x`, token_type: 'Bearer', expires_in: 3600 })
    : Response.json(person);
afterAll(() => (globalThis.fetch = realFetch));
const ask = (path, o = {}) => auth({ env, request: new Request(ORIGIN + path, { ...o, headers: { origin: ORIGIN, 'cf-connecting-ip': '203.0.113.9', ...o.headers } }) });

async function signIn() {
  const r = await ask('/api/auth/sign-in/social', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'mock', callbackURL: '/' }) });
  const to = new URL((await r.json()).url).searchParams;
  const back = new URL(to.get('redirect_uri'));
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return ask(`${back.pathname}?code=c&state=${to.get('state')}`, { headers: { cookie } });
}

test('no token of the provider is readable, at the first and at a later sign-in', async () => {
  for (let n = 0; n < 2; n++) {
    expect((await signIn()).status).toBe(302);
    const rows = env.DB.raw.query('select accessToken, refreshToken, idToken from account').all();
    expect(rows).toHaveLength(1);
    expect(rows[0].accessToken).toBeTruthy();
    expect(JSON.stringify(rows)).not.toMatch(/"ACCESS"|"REFRESH"|eyJ/);
    env.DB.raw.exec("update account set idToken = 'eyJ old'");
  }
});
test('a network address goes away one hour after its last request', async () => {
  const addresses = () => env.DB.raw.query('select key from rateLimit').all().map((r) => r.key.split('|')[0]);
  await ask('/api/auth/get-session');
  expect(addresses()).toContain('203.0.113.9');
  env.DB.raw.exec('update rateLimit set lastRequest = lastRequest - 3601000');
  await ask('/api/auth/get-session', { headers: { 'cf-connecting-ip': '198.51.100.1' } });
  expect(new Set(addresses())).toEqual(new Set(['198.51.100.1']));
});
