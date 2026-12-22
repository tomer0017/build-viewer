import { defineConfig, devices } from '@playwright/test';

/**
 * The tests run against the production build, served with the production
 * headers. BASE_URL points them at a deployed site instead: the files they use
 * are invented, and stay in the test browser like everyone else's.
 */
const live = process.env.BASE_URL;
const port = Number(process.env.PORT ?? 4183);
const graphics = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const chromium = { channel: 'chromium', launchOptions: { args: graphics } };
/** Everything depends on the shape of the screen and on touch, except what these files test. */
const once = ['**/files.spec.ts', '**/offline.spec.ts', '**/real-models.spec.ts'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: live ?? `http://localhost:${port}`, actionTimeout: 10_000, trace: 'retain-on-failure' },
  webServer: live ? undefined : { command: 'node scripts/serve.mjs', url: `http://localhost:${port}`, reuseExistingServer: true },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...chromium, viewport: { width: 1440, height: 900 }, locale: 'en-US' } },
    { name: 'ipad', use: { ...devices['iPad Pro 11 landscape'], locale: 'he-IL' }, testIgnore: '**/files.spec.ts' },
    { name: 'android-tablet', use: { ...devices['Galaxy Tab S9'], ...chromium, locale: 'he-IL' }, testIgnore: once },
    { name: 'phone', use: { ...devices['Pixel 7'], ...chromium, locale: 'ru-RU' }, testIgnore: once },
  ],
});
