import { defineConfig, devices } from '@playwright/test'

/**
 * Real Playwright test-runner configuration — previously `playwright` was only listed as a raw
 * library dependency with no config at all, meaning nothing had actually run it as an automated
 * test suite (see the engineering report for the full finding). This project targets Android only
 * (Capacitor WebView, no desktop build), so the default device profile emulates a real phone
 * (touch input, mobile viewport) rather than a desktop browser — the same class of interaction
 * (`.tap()`, touch event synthesis) that already caught one confirmed production bug this session.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    ...devices['Pixel 7'],
  },
  projects: [{ name: 'android-chrome', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npm run dev -- --port 5173',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
})
