/* The Express app behind /, /events, /news, /admin and /sitemap.xml.
   On Vercel it runs as api/app.js; locally, server.js adds the static files. */

const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.engine('ejs', require('ejs').renderFile);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
Object.assign(app.locals, require('./view-helpers'));

/* The public pages use inline scripts, Google Fonts, YouTube and Square, so their
   policy only covers what cannot break them. /admin sets a strict one. */
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { 'default-src': helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc, 'frame-ancestors': ["'self'"], 'object-src': ["'none'"], 'base-uri': ["'self'"] },
  },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },   // YouTube needs the origin
}));

app.use(['/admin', '/api/admin'], (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});
app.use('/api/admin', require('./routes/admin-api'));
app.use('/admin', require('./routes/admin-pages'));
app.use(require('./routes/public'));

const notFoundPage = fs.readFileSync(path.join(__dirname, '..', '404.html'), 'utf8');
app.use((req, res) => {
  res.set('Cache-Control', 'no-store').status(404);
  if (req.path.startsWith('/api/')) return res.json({ error: 'Not found.' });
  res.type('html').send(notFoundPage);
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  let status = error.status || error.statusCode || 500;
  let message = status < 500 || error.fields ? error.message : 'Something went wrong. Please try again.';
  if (error.code === 'LIMIT_FILE_SIZE') [status, message] = [413, 'That image is over 4 MB.'];
  else if (error.name === 'MulterError') [status, message] = [400, 'That upload was not understood.'];
  /* Class 22: values PostgreSQL cannot hold, such as a null byte or 30 February. For a page, that is a 404. */
  else if (/^22/.test(error.code)) [status, message] = [req.path.startsWith('/api/') ? 400 : 404, 'One of those values is not valid. Check the dates and text.'];
  else if (error.code === '23505') [status, message] = [409, 'That web address was just taken. Please save again.'];
  else if (error.code === '23503') [status, message] = [409, 'One of the chosen images no longer exists.'];
  else if (error.constructor.name === 'HttpError') message = error.message;
  if (status >= 500) console.error('[app]', req.method, req.path, error);

  res.set('Cache-Control', 'no-store').status(status);
  if (req.path.startsWith('/api/')) return res.json({ error: message, fields: error.fields });
  if (status === 404) return res.type('html').send(notFoundPage);
  res.render('error', { message });
});

module.exports = app;
