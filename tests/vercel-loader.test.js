/* Vercel's function loader cannot require() ES modules, though plain Node can.
   That difference took the site down on 2 December 2026, so it is checked here. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

for (const file of fs.readdirSync(path.join(root, 'api'))) {
  test(`api/${file} starts without require() of ES modules`, () => {
    execFileSync(process.execPath, ['--no-experimental-require-module', '-e', `require('./api/${file}'); process.exit(0)`], {
      cwd: root, stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: 'postgres://x@127.0.0.1:1/x', SESSION_SECRET: 'x'.repeat(32) },
    });
  });
}

test('the bundled sanitize-html is the installed version', () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/sanitize-html/package.json'), 'utf8'));
  const bundled = fs.readFileSync(path.join(root, 'server/vendor/sanitize-html.js'), 'utf8');
  assert.ok(bundled.includes(`sanitize-html ${version},`), 'Run: npm run vendor:sanitize');
});
