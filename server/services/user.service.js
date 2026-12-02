const crypto = require('crypto');
const argon2 = require('@node-rs/argon2');
const { one, query, rows, transaction } = require('../db');
const { HttpError } = require('../utils');
const { ROLES } = require('../permissions');
const content = require('./content.service');

/* Argon2id is this library's default algorithm; costs follow OWASP's guidance. */
const COST = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const hash = (password) => argon2.hash(password, COST);
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

/* Compared against when the email is unknown, so both failures take as long. */
const decoy = hash(crypto.randomBytes(16).toString('hex'));

const WINDOW = "interval '15 minutes'";
const LIMITS = { email: 5, ip: 20 };

/* Counted in the database, because each serverless instance has its own memory. */
async function checkRate(scopes) {
  await query(`DELETE FROM login_attempts WHERE created_at < now() - ${WINDOW}`);
  for (const scope of scopes) {
    const found = await one('SELECT count(*)::int AS n FROM login_attempts WHERE scope = $1', [scope]);
    if (found.n > LIMITS[scope.split(':')[0]]) {
      throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
    }
  }
}

/* Recorded before the password is checked, so parallel guesses all count. */
const recordAttempts = (scopes) => query(
  'INSERT INTO login_attempts (scope) SELECT unnest($1::text[])', [scopes]);

async function login(email, password, ip) {
  const scopes = ['ip:' + ip, 'email:' + email];
  await recordAttempts(scopes);
  await checkRate(scopes);

  const admin = await one('SELECT * FROM admins WHERE lower(email) = $1', [email]);
  const usable = admin && admin.active && admin.password_hash;
  const ok = await argon2.verify(usable ? admin.password_hash : await decoy, password);
  if (!usable || !ok) throw new HttpError(401, 'That email and password do not match.');

  await query('DELETE FROM login_attempts WHERE scope = $1', ['email:' + email]);
  await query('UPDATE admins SET last_login_at = now() WHERE id = $1', [admin.id]);
  await content.log({ query }, admin, 'login', 'user', admin.id, admin.name);
  return admin;
}

const active = (id) => one(
  'SELECT id, email, name, role, session_version FROM admins WHERE id = $1 AND active', [id]);

async function createResetLink(id, db = { query }) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    "UPDATE admins SET reset_hash = $2, reset_expires = now() + interval '24 hours' WHERE id = $1", [id, sha256(token)]);
  /* After the # so the token never reaches a server log. */
  const base = (process.env.ADMIN_URL || process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return base + '/admin/set-password#' + token;
}

async function setPasswordWithToken(token, password, ip) {
  const scopes = ['ip:' + ip];
  await recordAttempts(scopes);
  await checkRate(scopes);
  const passwordHash = await hash(password);
  return transaction(async (db) => {
    const admin = (await db.query(
      `UPDATE admins SET password_hash = $2, reset_hash = NULL, reset_expires = NULL,
         session_version = session_version + 1, updated_at = now()
       WHERE reset_hash = $1 AND reset_expires > now() AND active RETURNING *`, [sha256(token), passwordHash])).rows[0];
    if (!admin) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.');
    await content.log(db, admin, 'set password', 'user', admin.id, admin.name);
  });
}

async function changePassword(user, current, password) {
  const admin = await one('SELECT password_hash FROM admins WHERE id = $1', [user.id]);
  const scopes = ['email:' + user.email];
  await recordAttempts(scopes);
  await checkRate(scopes);
  if (!(await argon2.verify(admin.password_hash, current))) {
    throw new HttpError(400, 'Your current password is not right.', { current: 'Not right.' });
  }
  const updated = await one(
    `UPDATE admins SET password_hash = $2, session_version = session_version + 1, updated_at = now()
     WHERE id = $1 RETURNING session_version`, [user.id, await hash(password)]);
  await query('DELETE FROM login_attempts WHERE scope = $1', scopes);
  await content.log({ query }, user, 'change password', 'user', user.id, user.name);
  return updated.session_version;
}

const list = () => rows(
  `SELECT id, email, name, role, active, last_login_at, password_hash IS NOT NULL AS ready
   FROM admins ORDER BY active DESC, lower(name)`);

const create = (input, by) => transaction(async (db) => {
  const made = await db.query(
    `INSERT INTO admins (email, name, role) VALUES ($1, $2, $3)
     ON CONFLICT (lower(email)) DO NOTHING RETURNING id, name`, [input.email, input.name, input.role]);
  if (!made.rowCount) throw new HttpError(409, 'Someone with that email already has an account.', { email: 'Already in use.' });
  await content.log(db, by, 'create', 'user', made.rows[0].id, input.name + ' as ' + ROLES[input.role].label);
  return { id: made.rows[0].id, link: await createResetLink(made.rows[0].id, db) };
});

const update = (id, input, by) => transaction(async (db) => {
  /* Locking every super admin stops two of them demoting each other at once. */
  const supers = (await db.query("SELECT id FROM admins WHERE role = 'super' AND active ORDER BY id FOR UPDATE")).rows;
  const admin = (await db.query('SELECT * FROM admins WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!admin) throw new HttpError(404, 'That account does not exist.');

  const next = { name: admin.name, role: admin.role, active: admin.active, ...input };
  const losesSuper = admin.role === 'super' && admin.active && (next.role !== 'super' || !next.active);
  if (losesSuper && supers.length === 1) throw new HttpError(409, 'This is the only active Super Administrator.');
  if (id === by.id && !next.active) throw new HttpError(409, 'You cannot turn off your own account.');

  const revoke = next.role !== admin.role || next.active !== admin.active;
  await db.query(
    `UPDATE admins SET name = $2, role = $3, active = $4, updated_at = now(),
       session_version = session_version + $5,
       reset_hash = CASE WHEN $4 THEN reset_hash END WHERE id = $1`,
    [id, next.name, next.role, next.active, revoke && id !== by.id ? 1 : 0]);

  const changes = [
    next.role !== admin.role && 'role changed to ' + ROLES[next.role].label,
    next.active !== admin.active && (next.active ? 'account turned on' : 'account turned off'),
    next.name !== admin.name && 'renamed',
  ].filter(Boolean);
  if (changes.length) await content.log(db, by, 'update', 'user', id, next.name + ': ' + changes.join(', '));
});

const resetLink = (id, by) => transaction(async (db) => {
  const admin = (await db.query('SELECT name FROM admins WHERE id = $1 AND active', [id])).rows[0];
  if (!admin) throw new HttpError(404, 'That account is not active.');
  await content.log(db, by, 'password link', 'user', id, admin.name);
  return createResetLink(id, db);
});

module.exports = {
  login, active, createResetLink, setPasswordWithToken, changePassword, list, create, update, resetLink,
};
