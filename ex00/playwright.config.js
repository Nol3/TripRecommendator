// playwright.config.js — e2e del front contra el servidor real (sin mocks)
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.E2E_PORT || 3210);

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: /.*\.e2e\.js/,
  timeout: 30000,
  expect: { timeout: 8000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    locale: 'es-ES',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node server.js',
    url: `http://127.0.0.1:${PORT}/api/cities`,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
    env: {
      PORT: String(PORT),
      SESSION_SECRET: 'e2e-only-secret-0123456789abcdef',
      NODE_ENV: 'test',
    },
  },
});
