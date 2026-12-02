/* What events and articles have in common: slugs, redirects, categories,
   publishing rules and the activity log. `db` is always a client or the pool. */

const { one, query, transaction } = require('../db');
const { can } = require('../permissions');
const { HttpError, slugify } = require('../utils');

/* Table and path names come only from this object, never from a request. */
const TYPES = {
  event: { table: 'events', base: '/events/', firstPublished: 'published_at' },
  article: { table: 'articles', base: '/news/', firstPublished: 'first_published_at' },
};

const log = (db, user, action, entityType, entityId, summary) => db.query(
  `INSERT INTO activity_log (admin_id, admin_name, action, entity_type, entity_id, summary)
   VALUES ($1, $2, $3, $4, $5, $6)`,
  [user ? user.id : null, user ? user.name : 'System', action, entityType, entityId, summary]);

async function slugTaken(db, type, slug, id) {
  const { table, base } = TYPES[type];
  const found = await db.query(
    `SELECT 1 FROM ${table} WHERE slug = $1 AND id <> $2
     UNION ALL SELECT 1 FROM redirects WHERE from_path = $3
       AND to_path <> $4 || COALESCE((SELECT slug FROM ${table} WHERE id = $2), '')`,
    [slug, id || 0, base + slug, base]);
  return found.rowCount > 0;
}

/* The slug to store. A typed slug is used exactly or refused; an automatic one
   follows the title until first publication and then never changes by itself. */
async function chooseSlug(db, type, { wanted, title, existing }) {
  const id = existing ? existing.id : null;
  if (wanted) {
    if (await slugTaken(db, type, wanted, id)) {
      throw new HttpError(409, 'That web address is already in use.', { slug: 'Already in use.' });
    }
    return wanted;
  }
  if (existing && existing[TYPES[type].firstPublished]) return existing.slug;

  const base = slugify(title) || type;
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : base.slice(0, 74) + '-' + n;
    if (!(await slugTaken(db, type, slug, id))) return slug;
  }
}

/* After a published address changes: old one forwards, chains are flattened,
   and the new address must not itself be a redirect. */
async function moveRedirects(db, type, oldSlug, newSlug) {
  const { base } = TYPES[type];
  const from = base + oldSlug;
  const to = base + newSlug;
  await db.query('DELETE FROM redirects WHERE from_path = $1', [to]);
  await db.query('UPDATE redirects SET to_path = $2 WHERE to_path = $1', [from, to]);
  await db.query(
    `INSERT INTO redirects (from_path, to_path) VALUES ($1, $2)
     ON CONFLICT (from_path) DO UPDATE SET to_path = EXCLUDED.to_path`, [from, to]);
}

const findRedirect = async (path) => {
  const row = await one('SELECT to_path FROM redirects WHERE from_path = $1', [path]);
  return row ? row.to_path : null;
};

async function categoryId(db, kind, name) {
  if (!name) return null;
  const result = await db.query(
    `INSERT INTO categories (kind, name) VALUES ($1, $2)
     ON CONFLICT (kind, lower(name)) DO UPDATE SET name = categories.name RETURNING id`, [kind, name]);
  return result.rows[0].id;
}

/* Locks the row and checks this person may change it. */
async function lockForEdit(db, type, id, user, version) {
  const { table } = TYPES[type];
  const row = (await db.query(`SELECT * FROM ${table} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!row) throw new HttpError(404, 'That ' + type + ' no longer exists.');
  if (row.status !== 'draft' && !can(user, 'publish')) {
    throw new HttpError(403, 'Editors can only change drafts.');
  }
  if (version && version !== row.version) {
    throw new HttpError(409, 'Someone else saved changes while you were editing. Reload the page to see them.');
  }
  return row;
}

/* Saves a column → value object. Keys are fixed in the services. Calgary times
   are converted by PostgreSQL, so daylight saving is always right. */
async function save(db, table, id, values, localTimes = []) {
  const columns = Object.keys(values);
  const params = Object.values(values);
  const slots = columns.map((column, i) => localTimes.includes(column)
    ? `($${i + 1}::timestamp AT TIME ZONE 'America/Edmonton')` : `$${i + 1}`);
  if (!id) {
    return (await db.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${slots.join(', ')}) RETURNING *`, params)).rows[0];
  }
  return (await db.query(
    `UPDATE ${table} SET ${columns.map((c, i) => `${c} = ${slots[i]}`).join(', ')},
       version = version + 1, updated_at = now()
     WHERE id = $${params.length + 1} RETURNING *`, [...params, id])).rows[0];
}

/* publish / unpublish / archive. `check(row)` returns what is missing, by field. */
const setStatus = (type, id, user, status, check) => transaction(async (db) => {
  const { table } = TYPES[type];
  const row = await lockForEdit(db, type, id, user);
  if (status === 'published') {
    const missing = check(row);
    if (Object.keys(missing).length) {
      throw new HttpError(400, 'Not ready to publish: ' + Object.values(missing).join(' '), missing);
    }
  }
  const dates = status !== 'published' ? ''
    : type === 'event' ? ', published_at = COALESCE(published_at, now())'
      : ', published_at = COALESCE(published_at, now()), first_published_at = COALESCE(first_published_at, now())';
  const updated = await db.query(
    `UPDATE ${table} SET status = $2, version = version + 1, updated_at = now()${dates} WHERE id = $1 RETURNING *`,
    [id, status]);
  const action = { published: 'publish', draft: 'unpublish', archived: 'archive' }[status];
  await log(db, user, action, type, id, row.title);
  return updated.rows[0];
});

const categories = async (kind) => (await query(
  'SELECT name FROM categories WHERE kind = $1 ORDER BY name', [kind])).rows.map((r) => r.name);

module.exports = {
  log, chooseSlug, moveRedirects, findRedirect, categoryId, lockForEdit, save, setStatus, categories,
};
