import { defineConfig } from '@playwright/test';
import fs from 'node:fs';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3105';
const isExternalTarget = Boolean(process.env.E2E_BASE_URL);

// Reuse system Chrome when available (e.g., remote CI/devboxes) to avoid heavy browser downloads.
const systemChromePath = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p) => fs.existsSync(p)
);

const launchOptions = {
  ...(systemChromePath ? { executablePath: systemChromePath } : {}),
  // Synthetic mic (test tone, auto-granted) so voice flows run without hardware or prompts.
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions,
  },
  projects: [
    {
      name: 'mobile-390x844',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'desktop-1280x800',
      use: {
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: isExternalTarget
    ? undefined
    : {
        command: 'npx next dev --port 3105 --hostname 127.0.0.1',
        url: 'http://127.0.0.1:3105',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          ...process.env,
          SARVAM_MOCK_MODE: 'true',
          PORT: '3105',
        },
      },
});
