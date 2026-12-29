import { defineConfig, devices } from '@playwright/test';

// Optional: use an already installed Chromium instead of the one Playwright downloads.
const executablePath = process.env['PLAYWRIGHT_CHROMIUM_PATH'];
// Own port and no Vite lock, so tests also run while "npm run preview" is open.
const port = 4174;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'pt-BR',
    // Keeps the service worker away from mocked responses. PWA tests opt in with test.use().
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
  // Tests run against the production build, the only one with a service worker.
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort --bypass-lock`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
