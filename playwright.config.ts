import { defineConfig } from '@playwright/test';

// The app is built against a placeholder Supabase URL and every request to it is mocked in the
// spec, so the suite needs no network, no secrets and no real project.
export default defineConfig({
  testDir: 'e2e',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    env: { VITE_SUPABASE_URL: 'https://mock.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon', VITE_DEMO_MODE: 'false' },
    timeout: 120_000,
  },
});
