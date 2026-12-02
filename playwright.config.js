const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  timeout: 45000,
  use: { baseURL: 'http://localhost:3222', screenshot: 'only-on-failure' },
  webServer: {
    command: 'node tests/browser/server.js',
    url: 'http://localhost:3222/admin/login',
    reuseExistingServer: false,
  },
});
