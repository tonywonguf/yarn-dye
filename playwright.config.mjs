import { defineConfig, devices, webkit } from '@playwright/test';

const iphone = devices['iPhone 15'];
// CHROMIUM_PATH and WEBKIT_PATH: another browser than the one that Playwright installs.
const webkitPath = process.env.WEBKIT_PATH || webkit.executablePath();

const live = process.env.BASE_URL;
const fixtures = new URL('./e2e/fixtures/', import.meta.url).pathname;
export default defineConfig({
  testDir: 'e2e',
  // Their own configs: the first three need Pages Functions (playwright.auth.config.mjs), then the sweep (playwright.sweep.config.mjs).
  testIgnore: ['auth.spec.mjs', 'auth-allow.spec.mjs', 'errlog-server.spec.mjs', 'sweep/**'],
  timeout: 30000,
  workers: 2,
  globalSetup: './e2e/global-setup.mjs',
  use: {
    baseURL: live || 'http://localhost:4174',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    permissions: ['camera'],
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${fixtures}warm-scene.y4m`],
    },
  },
  projects: [
    { name: 'phone-390' },
    // iPhone 15 Safari size, user agent and toolbar-visible viewport, on the Chromium engine.
    { name: 'iphone-15', use: { viewport: iphone.viewport, screen: iphone.screen, userAgent: iphone.userAgent, deviceScaleFactor: 3 } },
    // Desktop size for the modern web guide checks (two columns from 900 px).
    { name: 'desktop-1280', testMatch: /(modern-web|colorway|layout|colors|recipes|colors-colorway|colors-batch|bin-mix|guide|recipe-jar|mix-pick|mix-steady|dye-help)\.spec/, use: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } },
    // Real WebKit for the recipe card, the sheets over the keyboard and the photo store. The project is always in the list: where WebKit is not there, its tests fail with the path. A run without them says --project phone-390 or another name.
    { name: 'webkit-iphone-15', testMatch: /(recipe-jar|mix-pick|mix-steady|dye-help|no-jitter|keyboard-sheet|sheet-facts|yarn-preview|knitted-safe|knitted-switch|photo-save|photo-follow|in-place|safe-update|soft-lists|bin-drop)\.spec/, use: { ...iphone, launchOptions: { executablePath: webkitPath }, permissions: [] } },
  ],
  webServer: live ? undefined : {
    command: 'bun scripts/build.mjs --no-analytics --serve --port 4174',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
});
