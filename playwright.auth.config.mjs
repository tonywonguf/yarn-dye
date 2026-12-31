// E2E for sign-in and sync: local Pages Functions + D1 (wrangler pages dev) and a mocked OAuth provider.
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  testMatch: ['auth.spec.mjs', 'auth-allow.spec.mjs', 'errlog-server.spec.mjs'],
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:8788',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: { command: 'bash scripts/dev-auth.sh', url: 'http://localhost:8788', reuseExistingServer: true, timeout: 120000 },
});
