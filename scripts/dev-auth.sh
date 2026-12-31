#!/bin/bash
# Local Pages Functions + D1 + mocked OAuth, for e2e of sign-in and sync.
# Writes .dev.vars (git-ignored) with a throwaway secret. Port 8788 app, 8799 mock provider.
set -e
cd "$(dirname "$0")/.."
[ -f .dev.vars ] || printf 'BETTER_AUTH_SECRET=%s\nDEV_ORIGIN=http://localhost:8788\nMOCK_OAUTH_URL=http://localhost:8799\n' "$(openssl rand -hex 32)" > .dev.vars
bun scripts/build.mjs --no-analytics >/dev/null
grep -q '^ALLOWED_EMAILS=' .dev.vars || printf '\nALLOWED_EMAILS=ana@example.test,ben@example.test\n' >>.dev.vars
rm -rf .wrangler/state
WRANGLER_SEND_METRICS=false npx wrangler d1 migrations apply yarn-dye --local >/dev/null
WRANGLER_SEND_METRICS=false npx wrangler d1 migrations apply yarn-dye-photos --local >/dev/null
node e2e/mock-oauth.mjs 8799 &
exec env WRANGLER_SEND_METRICS=false npx wrangler pages dev dist --port 8788 --ip 127.0.0.1
