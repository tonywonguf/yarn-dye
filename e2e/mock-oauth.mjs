// A tiny OAuth 2 provider for e2e tests. /authorize sends the browser straight back with a
// code, /token swaps it for a token, /userinfo returns a fixed test user.
// Usage: node e2e/mock-oauth.mjs [port]
import { createServer } from 'node:http';
const port = Number(process.argv[2] || 8799);
const person = (who, id, verified = true) => ({ id, sub: id, email: `${who}@example.test`, name: `${who[0].toUpperCase()}${who.slice(1)} Test`, email_verified: verified });
// A browser with the cookie mockuser=NAME on this port signs in as that person; without it, as Ana.
// ana and ben are on the allowlist of scripts/dev-auth.sh, stranger is not.
const PEOPLE = { ana: person('ana', 'mock-user-1'), ben: person('ben', 'mock-user-2'), stranger: person('stranger', 'mock-user-3') };
createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${port}`);
  if (u.pathname === '/authorize') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', /mockuser=(\w+)/.exec(req.headers.cookie || '')?.[1] || 'ana');
    back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { location: back.toString() }).end();
  } else if (u.pathname === '/token') {
    let form = '';
    req.on('data', (d) => (form += d));
    req.on('end', () => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ access_token: new URLSearchParams(form).get('code'), token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' })));
  } else if (u.pathname === '/userinfo') {
    const who = (req.headers.authorization || '').replace(/^Bearer /i, '');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(PEOPLE[who] || PEOPLE.stranger));
  } else res.writeHead(404).end();
}).listen(port, () => console.log(`mock oauth on ${port}`));
