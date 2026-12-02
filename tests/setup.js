/* A clean database and a few signed-in people. It erases the database it is given,
   so it refuses any whose name does not end in _test.

     TEST_DATABASE_URL=postgres://localhost/gcca_test npm test                  */

const os = require('os');
const path = require('path');
const fs = require('fs');

const url = process.env.TEST_DATABASE_URL || '';
if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error('Set TEST_DATABASE_URL to a database whose name ends in _test. It will be erased.');
}
process.env.DATABASE_URL = url;
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret';
process.env.ADMIN_URL = 'http://localhost';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gcca-uploads-'));
for (const name of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'VERCEL']) delete process.env[name];

const request = require('supertest');
const { pool } = require('../server/db');
const users = require('../server/services/user.service');
const site = require('../server');

const PASSWORD = 'correct horse battery';

async function reset() {
  console.log = () => {};
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await require('../scripts/db-migrate')();
}

async function addAdmin(email, role) {
  const { rows } = await pool.query(
    'INSERT INTO admins (email, name, role) VALUES ($1, $2, $3) RETURNING id', [email, role + ' person', role]);
  const link = await users.createResetLink(rows[0].id);
  await users.setPasswordWithToken(link.split('#')[1], PASSWORD, 'setup');
  await pool.query('DELETE FROM login_attempts');
  return rows[0].id;
}

/* A browser-like client: keeps cookies, sends Origin and the CSRF token. */
async function signIn(email) {
  const agent = request.agent(site);
  const call = (method, path) => agent[method](path).set('Host', 'localhost').set('Origin', 'http://localhost');
  await call('post', '/api/admin/auth/login').send({ email, password: PASSWORD }).expect(200);
  const page = await call('get', '/admin').expect(200);
  const token = page.text.match(/name="csrf" content="([^"]+)"/)[1];
  const api = (method, path, body) => {
    const req = call(method, '/api/admin' + path).set('X-CSRF-Token', token);
    return body ? req.send(body) : req;
  };
  return { agent, call, api, token };
}

module.exports = { site, pool, request, reset, addAdmin, signIn, PASSWORD };
