/* Sessions, sign-in checks, permissions and CSRF for /admin and /api/admin. */

const crypto = require('crypto');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { pool } = require('../db');
const users = require('../services/user.service');
const { can, ROLES } = require('../permissions');
const { HttpError } = require('../utils');

const IDLE_MS = 2 * 60 * 60 * 1000;        // signed out after 2 quiet hours
const ABSOLUTE_MS = 12 * 60 * 60 * 1000;   // and after 12 hours regardless
const secure = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
const COOKIE = secure ? '__Host-gcca-admin' : 'gcca-admin';
const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };

/* Built on first use, so the public site runs even before SESSION_SECRET is set. */
let handler;
function sessions(req, res, next) {
  if (!handler) {
    if ((process.env.SESSION_SECRET || '').length < 32) {
      throw new HttpError(503, 'The dashboard is not set up yet: SESSION_SECRET is missing or too short.');
    }
    handler = session({
      name: COOKIE,
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: { ...cookieOptions, maxAge: IDLE_MS },
      store: new PgSession({ pool, tableName: 'admin_sessions', pruneSessionInterval: false }),
    });
  }
  handler(req, res, next);
}

/* Looks the account up on every request, so switching one off, changing a role or
   resetting a password takes effect immediately. */
async function loadUser(req, res, next) {
  const { adminId, version, startedAt } = req.session;
  if (adminId && Date.now() - startedAt < ABSOLUTE_MS) {
    const user = await users.active(adminId);
    if (user && user.session_version === version) req.user = user;
  }
  next();
}

const regenerate = (req) => new Promise((resolve, reject) =>
  req.session.regenerate((error) => (error ? reject(error) : resolve())));

/* A new session id at sign-in, so one planted beforehand is worthless. */
async function signIn(req, user) {
  await regenerate(req);
  Object.assign(req.session, {
    adminId: user.id, version: user.session_version, startedAt: Date.now(),
    csrf: crypto.randomBytes(24).toString('base64url'),
  });
  await pool.query('DELETE FROM admin_sessions WHERE expire < now()');
}

const signOut = (req, res) => new Promise((resolve, reject) => req.session.destroy((error) => {
  if (error) return reject(error);
  res.clearCookie(COOKIE, cookieOptions);
  resolve();
}));

/* Every change must come from a page on this site… */
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== req.get('host')) {
    throw new HttpError(403, 'This request did not come from the dashboard.');
  }
  next();
}

/* …and carry the token that only this session's pages contain. */
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = Buffer.from(req.get('x-csrf-token') || '');
  const expected = Buffer.from(req.session.csrf || '');
  if (!expected.length || sent.length !== expected.length || !crypto.timingSafeEqual(sent, expected)) {
    throw new HttpError(403, 'Your session has changed. Reload the page and try again.');
  }
  next();
}

const requireUser = (req, res, next) => {
  if (!req.user) throw new HttpError(401, 'Please sign in again.');
  next();
};

const requirePermission = (permission) => (req, res, next) => {
  if (!can(req.user, permission)) {
    throw new HttpError(403, `${ROLES[req.user.role].label} accounts cannot do that.`);
  }
  next();
};

module.exports = {
  sessions, loadUser, signIn, signOut, sameOrigin, csrf, requireUser, requirePermission,
};
