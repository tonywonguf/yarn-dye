// Talks to the auth and sync routes on the same site. No third-party calls from the page.
import { byteLength } from './upload.js';

const post = (path, body) =>
  fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });

// Null only when the server says clearly that there is no session. A busy server (503) or the login page
// of a Wi-Fi network throws, so the phone stays signed in and asks again later.
export async function getSession() {
  const r = await fetch('/api/auth/get-session', { credentials: 'same-origin', cache: 'no-store' });
  if (r.status === 401) return null;
  if (!r.ok) throw new Error('session ' + r.status);
  const j = await r.json();
  return j && j.user ? { id: String(j.user.id || ''), name: j.user.name || '', email: j.user.email || '' } : null;
}

// Starts sign-in: the server answers with the provider URL, the page goes there.
// Tests set window.__AUTH_PROVIDER to 'mock'; the mock provider exists only on the local dev server.
export async function signIn(provider = globalThis.__AUTH_PROVIDER || 'google') {
  const r = await post('/api/auth/sign-in/social', { provider, callbackURL: '/?signedin=1', errorCallbackURL: '/?autherror=1' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.url) throw new Error('sign-in failed');
  location.assign(j.url);
}

export const signOut = () => post('/api/auth/sign-out');

// Deletes the account and every synced item. Returns 'ok', or 'fresh' when the
// session is too old and the user must sign in again first.
export async function deleteAccount() {
  const r = await post('/api/auth/delete-user', {});
  if (r.ok) return 'ok';
  const j = await r.json().catch(() => ({}));
  return /fresh|SESSION_EXPIRED/i.test(JSON.stringify(j)) ? 'fresh' : 'error';
}

export async function pushPull(items) {
  const r = await post('/api/sync', items);
  if (r.status === 401) return { signedOut: true };
  if (!r.ok) throw Object.assign(new Error('sync ' + r.status), { status: r.status });
  const j = await r.json();
  // A server that does not send its time yet: the Date header has it (in seconds).
  return Number.isFinite(j.now) ? j : { ...j, now: Date.parse(r.headers.get('date')) || undefined };
}

// On pagehide: send unsent changes with a keepalive request (the page may be gone before the answer).
// Browsers cap a keepalive body at 64 KB; a bigger one waits for the next visit.
export const KEEPALIVE_MAX = 60000;
export function flush(items) {
  const body = JSON.stringify(items ?? {});
  if (byteLength(body) > KEEPALIVE_MAX) return false;
  fetch('/api/sync', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body }).catch(() => {});
  return true;
}
