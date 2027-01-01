// Better Auth options shared by the Pages Function and the schema script.
// Write the addresses of your own sites here. Sign-in operates only on these.
export const SITES = ['https://yarn-dye.example', 'https://www.yarn-dye.example'];

import { deleteAll } from './backup.js';
import { allowedList, mayCreate } from './allow.js';

const noIdToken = async () => ({ data: { idToken: null } });

export function authOptions({ db, env = {}, origin, photos }) {
  const dev = !!env.DEV_ORIGIN;
  const trusted = dev ? [...SITES, env.DEV_ORIGIN] : SITES;
  const baseURL = trusted.includes(origin) ? origin : SITES[0];
  const allowed = allowedList(env.ALLOWED_EMAILS);
  const opts = {
    appName: 'yarn-dye',
    database: db,
    secret: env.BETTER_AUTH_SECRET,
    baseURL,
    basePath: '/api/auth',
    trustedOrigins: trusted,
    telemetry: { enabled: false },
    socialProviders: env.GOOGLE_CLIENT_ID
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, prompt: 'select_account' } }
      : {},
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    // Every way to a new account goes through this. false: no user row, no session.
    databaseHooks: {
      user: { create: { before: async (user) => (mayCreate(user, allowed) ? undefined : false) } },
      // encryptOAuthTokens does not include the ID token, which has the name and the email. The app does not use it.
      account: { create: { before: noIdToken }, update: { before: noIdToken } },
    },
    user: {
      deleteUser: {
        enabled: true,
        // Rows also go by the foreign key cascade; this makes it explicit.
        beforeDelete: async (user) => {
          if (db && db.prepare) await db.prepare('delete from sync_item where user_id = ?').bind(user.id).run();
          if (photos) await deleteAll(photos, user.id); // photo backup (database PHOTOS)
        },
        // One more time: a photo of a second phone can come in before their user row is gone (dropOrphan in backup.js).
        afterDelete: async (user) => {
          if (photos) await deleteAll(photos, user.id);
        },
      },
    },
    account: { encryptOAuthTokens: true },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      // Local dev only (DEV_ORIGIN, set by scripts/dev-auth.sh): the e2e suite signs one mock user in more than
      // 10 times a minute. Production keeps 10 sign-ins and 5 deletes per minute.
      customRules: { '/sign-in/social': { window: 60, max: dev ? 200 : 10 }, '/delete-user': { window: 60, max: dev ? 100 : 5 } },
    },
    advanced: {
      useSecureCookies: !dev,
      defaultCookieAttributes: { httpOnly: true, secure: !dev, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
  };
  return opts;
}
