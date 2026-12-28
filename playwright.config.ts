import fs from 'node:fs';
import { defineConfig } from '@playwright/test';
import { speechFile } from './e2e/speech';

const PORT = process.env.E2E_PORT || '3105';
const external = process.env.E2E_BASE_URL;
const baseURL = external || `http://127.0.0.1:${PORT}`;

// Use the system's own Chrome where there is one, to save a large download.
const systemChrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    serviceWorkers: 'block', // install.spec turns it on
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(systemChrome ? { executablePath: systemChrome } : {}),
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-audio-capture=${speechFile()}`,
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  projects: [
    { name: 'phone', use: phone },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, grep: /@desktop/ },
  ],
  // The built app, because that is what people get. Sample answers only: no Sarvam calls, no credits.
  webServer: external
    ? undefined
    : {
        command: `npx next build && npx next start --port ${PORT} --hostname 127.0.0.1`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
        env: {
          ...process.env,
          SARVAM_MOCK_MODE: 'true',
          SARVAM_BURST_RPM: '600',
          SARVAM_SESSION_CALL_CAP: '500',
          SARVAM_DAILY_CALL_CAP: '5000',
        } as Record<string, string>,
      },
});
