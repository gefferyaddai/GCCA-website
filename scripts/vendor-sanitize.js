/* Bundles sanitize-html and its parser into server/vendor/sanitize-html.js.

   The parser is published as an ES module only, and Vercel's function loader cannot
   require() those (ERR_REQUIRE_ESM), which stops the whole app from starting. Older
   sanitize-html versions load but have known holes, so the current one is bundled.

     npm run vendor:sanitize      after every sanitize-html upgrade; commit the result */

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/sanitize-html/package.json'), 'utf8'));

esbuild.buildSync({
  entryPoints: [require.resolve('sanitize-html')],
  outfile: path.join(root, 'server', 'vendor', 'sanitize-html.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  legalComments: 'inline',
  banner: { js: `/* sanitize-html ${version}, bundled by scripts/vendor-sanitize.js. Do not edit. */` },
});
console.log('Bundled sanitize-html ' + version);
