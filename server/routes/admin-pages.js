/* The dashboard's HTML pages. Templates live in views/admin, which is never served
   as static files: the only way to one is through these routes. */

const express = require('express');
const helmet = require('helmet');
const auth = require('../middleware/auth');
const { one, rows } = require('../db');
const { can, ROLES } = require('../permissions');
const { HttpError, formatDate, slugify } = require('../utils');
const events = require('../services/event.service');
const articles = require('../services/article.service');
const media = require('../services/media.service');
const users = require('../services/user.service');
const settings = require('../services/settings.service');
const content = require('../services/content.service');
const { renderEvent, renderArticle } = require('./public');

const router = express.Router();

const strictPolicy = helmet.contentSecurityPolicy({
  useDefaults: false,
  directives: {
    'default-src': ["'none'"],
    'script-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],  // Quill sets inline styles
    'font-src': ['https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'connect-src': ["'self'"],
    'frame-src': ['https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://player.vimeo.com'],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'base-uri': ["'none'"],
  },
});

router.use(auth.sessions, auth.loadUser);

router.get('/login', strictPolicy, (req, res) => (req.user ? res.redirect('/admin') : res.render('admin/login')));
router.get('/set-password', strictPolicy, (req, res) => res.render('admin/set-password'));

router.use((req, res, next) => {
  if (!req.user) return res.redirect('/admin/login');
  Object.assign(res.locals, {
    user: req.user, roles: ROLES, csrf: req.session.csrf, can: (permission) => can(req.user, permission),
    stamp: (date) => (date ? formatDate(date, { dateStyle: 'medium', timeStyle: 'short' }) : '—'),
    day: (date) => (date ? formatDate(date, { dateStyle: 'medium' }) : '—'),
  });
  next();
});

router.param('id', (req, res, next, value) => {
  if (!/^[1-9]\d{0,8}$/.test(value)) throw new HttpError(404, 'Not found.');
  req.id = Number(value);
  next();
});

/* Previews use the public templates, so they keep the public policy. */
router.get('/events/:id/preview', async (req, res) => renderEvent(res, await events.get(req.id), true));
router.get('/news/:id/preview', async (req, res) => renderArticle(res, await articles.get(req.id), true));

router.use(strictPolicy);

const listState = (req) => {
  const text = (name) => (typeof req.query[name] === 'string' ? req.query[name].trim().slice(0, 100) : '');
  return {
    search: text('search'), status: text('status'), category: text('category'), sort: text('sort'),
    page: Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1)),
  };
};

router.get('/', async (req, res) => {
  const [stats, activity] = await Promise.all([
    one(`SELECT
      (SELECT count(*)::int FROM events WHERE status = 'published') AS published_events,
      (SELECT count(*)::int FROM events WHERE status = 'published' AND NOT on_call AND lifecycle = 'scheduled'
         AND (COALESCE(ends_at, starts_at) AT TIME ZONE 'America/Edmonton')::date >= (now() AT TIME ZONE 'America/Edmonton')::date) AS upcoming,
      (SELECT count(*)::int FROM events WHERE status = 'published' AND NOT on_call
         AND (COALESCE(ends_at, starts_at) AT TIME ZONE 'America/Edmonton')::date < (now() AT TIME ZONE 'America/Edmonton')::date) AS past,
      (SELECT count(*)::int FROM articles WHERE status = 'published') AS articles,
      (SELECT count(*)::int FROM events WHERE status = 'draft')
        + (SELECT count(*)::int FROM articles WHERE status = 'draft') AS drafts`),
    /* Account changes are for Super Administrators' eyes only. */
    rows(`SELECT * FROM activity_log WHERE $1 OR entity_type IN ('event', 'article', 'media')
          ORDER BY created_at DESC LIMIT 12`, [can(req.user, 'users')]),
  ]);
  res.render('admin/dashboard', { section: 'overview', stats, activity });
});

router.get('/events', async (req, res) => {
  const state = listState(req);
  res.render('admin/events-list', { section: 'events', state, list: await events.list(state) });
});
router.get('/news', async (req, res) => {
  const state = listState(req);
  const [list, categories] = await Promise.all([articles.list(state), content.categories('article')]);
  res.render('admin/news-list', { section: 'news', state, list, categories });
});

/* An address is only shown in the form once it no longer follows the title. */
const fixedSlug = (item, published) => (item.slug && (published || item.slug !== slugify(item.title)) ? item.slug : '');

const eventForm = async (res, event) => res.render('admin/event-form', {
  section: 'events', event, slug: fixedSlug(event, event.published_at), categories: await content.categories('event'),
  locked: Boolean(event.id) && event.status !== 'draft' && !can(res.locals.user, 'publish'),
});
router.get('/events/new', (req, res) => eventForm(res, {
  status: 'draft', lifecycle: 'scheduled', adult_price: 0, schedule: [], faqs: [], gallery: [], flyers: [],
}));
router.get('/events/:id/edit', async (req, res) => eventForm(res, await events.get(req.id)));

const articleForm = async (res, article) => res.render('admin/news-form', {
  section: 'news', article, slug: fixedSlug(article, article.first_published_at), categories: await content.categories('article'),
  locked: Boolean(article.id) && article.status !== 'draft' && !can(res.locals.user, 'publish'),
});
router.get('/news/new', (req, res) => articleForm(res, { status: 'draft', author: req.user.name, tags: [] }));
router.get('/news/:id/edit', async (req, res) => articleForm(res, await articles.get(req.id)));

router.get('/media', async (req, res) => {
  const state = listState(req);
  res.render('admin/media', { section: 'media', state, list: await media.list(state) });
});
router.get('/users', auth.requirePermission('users'), async (req, res) =>
  res.render('admin/users', { section: 'users', people: await users.list() }));
router.get('/settings', async (req, res) =>
  res.render('admin/settings', { section: 'settings', settings: await settings.get() }));

module.exports = router;
