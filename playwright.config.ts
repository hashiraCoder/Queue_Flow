import { defineConfig, devices } from '@playwright/test';

const fullStack = process.env.E2E_FULL_STACK === '1';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-mobile',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : fullStack
      ? [
          {
            command: 'pnpm dev:api',
            url: 'http://localhost:4000/api/v1/health/ready',
            reuseExistingServer: !process.env.CI,
            timeout: 90_000,
          },
          {
            command: 'pnpm dev:web',
            url: 'http://localhost:5173',
            reuseExistingServer: !process.env.CI,
            timeout: 90_000,
          },
        ]
      : {
          command: 'pnpm --filter @queueflow/web preview --port 5173 --strictPort',
          url: 'http://localhost:5173',
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
        },
});
