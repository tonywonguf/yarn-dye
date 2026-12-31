// Better Auth instance for one request. D1 is bound as env.DB.
import { betterAuth } from 'better-auth';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import { authOptions } from './auth-options.js';

export function makeAuth(env, request) {
  const origin = new URL(request.url).origin;
  const opts = authOptions({ db: env.DB, env, origin, photos: env.PHOTOS });
  // Test only: a mocked OAuth provider, enabled when MOCK_OAUTH_URL is set (local .dev.vars, never in production).
  if (env.MOCK_OAUTH_URL && env.DEV_ORIGIN) {
    const u = env.MOCK_OAUTH_URL;
    opts.plugins = [
      genericOAuth({
        config: [{ providerId: 'mock', clientId: 'mock', clientSecret: 'mock', authorizationUrl: u + '/authorize', tokenUrl: u + '/token', userInfoUrl: u + '/userinfo', scopes: ['openid', 'email', 'profile'] }],
      }),
    ];
  }
  return betterAuth(opts);
}
