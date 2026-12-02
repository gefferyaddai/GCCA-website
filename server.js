/* Local server: what Vercel does in production, on one port.   npm start
   Static files come straight from the folders scripts/build-public.js publishes. */

const path = require('path');
const express = require('express');

const root = __dirname;
const site = express();

for (const folder of ['assets', 'css', 'js']) site.use('/' + folder, express.static(path.join(root, folder)));
site.use('/js/vendor/quill', express.static(path.join(root, 'node_modules', 'quill', 'dist')));
site.use('/uploads', express.static(require('./server/services/media.service').UPLOADS));

const pages = ['about', 'bylaws', 'carifest', 'culture', 'policy'];
site.get(pages.map((page) => '/' + page), (req, res) => res.sendFile(path.join(root, req.path + '.html')));
const files = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'GCCA-logo-nobg.png', 'robots.txt', 'site.webmanifest'];
site.get(files.map((file) => '/' + file), (req, res) => res.sendFile(path.join(root, req.path)));
site.get(/^\/(.*)\.html$/, (req, res) => {
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect(308, '/' + (req.params[0] === 'index' ? '' : req.params[0]) + query);
});

for (const name of ['news', 'create-checkout-session']) {
  site.all('/api/' + name, express.json(), require('./api/' + name));
}
site.all('/api/square-webhook', require('./api/square-webhook'));
site.use(require('./server/app'));

module.exports = site;

if (require.main === module) {
  const port = process.env.PORT || 3000;
  site.listen(port, () => console.log(`GCCA website: http://localhost:${port}   dashboard: /admin`));
}
