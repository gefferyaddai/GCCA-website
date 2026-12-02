/* JSON API for the dashboard. See docs/admin/API-DOCUMENTATION.md. */

const express = require('express');
const multer = require('multer');
const auth = require('../middleware/auth');
const { parse } = require('../schemas');
const { HttpError } = require('../utils');
const events = require('../services/event.service');
const articles = require('../services/article.service');
const media = require('../services/media.service');
const users = require('../services/user.service');
const settings = require('../services/settings.service');

const router = express.Router();
const allow = auth.requirePermission;

router.use(auth.sameOrigin, auth.sessions, express.json({ limit: '1mb' }));

/* ---- before signing in -------------------------------------------------- */
router.post('/auth/login', async (req, res) => {
  const { email, password } = parse('login', req.body);
  const user = await users.login(email, password, req.ip);
  await auth.signIn(req, user);
  res.json({ ok: true });
});

router.post('/auth/set-password', async (req, res) => {
  const { token, password } = parse('setPassword', req.body);
  await users.setPasswordWithToken(token, password, req.ip);
  res.json({ ok: true });
});

/* ---- everything below needs a session and its CSRF token ----------------- */
router.use(auth.loadUser, auth.requireUser, auth.csrf);

router.param('id', (req, res, next, value) => {
  if (!/^[1-9]\d{0,8}$/.test(value)) throw new HttpError(404, 'Not found.');
  req.id = Number(value);
  next();
});

const listQuery = (req) => {
  const text = (name) => (typeof req.query[name] === 'string' ? req.query[name].trim().slice(0, 100) : '');
  return {
    search: text('search'), status: text('status'), category: text('category'), sort: text('sort'),
    page: Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1)),
  };
};

router.post('/auth/logout', async (req, res) => {
  await auth.signOut(req, res);
  res.json({ ok: true });
});

router.post('/auth/password', async (req, res) => {
  const { current, password } = parse('changePassword', req.body);
  const version = await users.changePassword(req.user, current, password);
  await auth.signIn(req, { id: req.user.id, session_version: version });
  res.json({ ok: true });
});

/* Events and articles share their shape. */
for (const [path, schema, service] of [['/events', 'event', events], ['/articles', 'article', articles]]) {
  const brief = (row) => ({ id: row.id, slug: row.slug, status: row.status, version: row.version });

  router.get(path, allow('draft'), async (req, res) => res.json(await service.list(listQuery(req))));
  router.post(path, allow('draft'), async (req, res) =>
    res.status(201).json(brief(await service.save(null, parse(schema, req.body), req.user))));
  router.get(path + '/:id', allow('draft'), async (req, res) => res.json(await service.get(req.id)));
  router.patch(path + '/:id', allow('draft'), async (req, res) =>
    res.json(brief(await service.save(req.id, parse(schema, req.body), req.user))));

  for (const [action, status] of [['publish', 'published'], ['unpublish', 'draft'], ['archive', 'archived']]) {
    router.post(`${path}/:id/${action}`, allow('publish'), async (req, res) =>
      res.json(brief(await service.setStatus(req.id, req.user, status))));
  }
}
for (const [action, lifecycle] of [['cancel', 'cancelled'], ['reinstate', 'scheduled']]) {
  router.post('/events/:id/' + action, allow('publish'), async (req, res) => {
    const { id, lifecycle: now, version } = await events.setLifecycle(req.id, req.user, lifecycle);
    res.json({ id, lifecycle: now, version });
  });
}

/* ---- media --------------------------------------------------------------- */
const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: media.MAX_BYTES, files: 1, fields: 5, fieldSize: 2000 },
}).single('image');

router.get('/media', allow('upload'), async (req, res) => res.json(await media.list(listQuery(req))));
router.post('/media', allow('upload'), receive, async (req, res) =>
  res.status(201).json(await media.upload(req.file, parse('media', req.body), req.user)));
router.patch('/media/:id', allow('upload'), async (req, res) =>
  res.json(await media.update(req.id, parse('media', req.body))));
router.delete('/media/:id', allow('deleteMedia'), async (req, res) => {
  await media.remove(req.id, req.user);
  res.json({ ok: true });
});

/* ---- administrators and settings ----------------------------------------- */
router.get('/users', allow('users'), async (req, res) => res.json(await users.list()));
router.post('/users', allow('users'), async (req, res) =>
  res.status(201).json(await users.create(parse('newUser', req.body), req.user)));
router.patch('/users/:id', allow('users'), async (req, res) => {
  await users.update(req.id, parse('editUser', req.body), req.user);
  res.json({ ok: true });
});
router.post('/users/:id/reset-link', allow('users'), async (req, res) =>
  res.json({ link: await users.resetLink(req.id, req.user) }));
router.put('/settings', allow('settings'), async (req, res) => {
  await settings.save(parse('settings', req.body), req.user);
  res.json({ ok: true });
});

module.exports = router;
