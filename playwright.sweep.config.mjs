// The sweep of all controls: a build that tells which handlers ran, in WebKit and Chromium.
import { defineConfig, devices, webkit } from '@playwright/test';

const iphone = devices['iPhone 15'];
const fixtures = new URL('./e2e/fixtures/', import.meta.url).pathname;
export default defineConfig({
  testDir: 'e2e/sweep',
  timeout: 15 * 60000,
  workers: 1,
  retries: 0,
  globalTeardown: './e2e/sweep/report.mjs',
  use: { ...iphone, actionTimeout: 8000, baseURL: 'http://localhost:4175', serviceWorkers: 'block' },
  projects: [
    { name: 'webkit', use: { launchOptions: { executablePath: process.env.WEBKIT_PATH || webkit.executablePath() } } },
    {
      name: 'chromium',
      use: {
        defaultBrowserType: 'chromium',
        permissions: ['camera'],
        viewport: { width: 393, height: 852 }, // the app on the home screen: no bars of the browser
        launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${fixtures}warm-scene.y4m`] },
      },
    },
  ],
  webServer: { command: 'bun scripts/build.mjs --no-analytics --sites --out dist-sweep --serve --port 4175', url: 'http://localhost:4175', reuseExistingServer: false },
});
