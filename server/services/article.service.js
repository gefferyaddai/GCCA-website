const { one, rows, transaction } = require('../db');
const { HttpError } = require('../utils');
const content = require('./content.service');

const SELECT = `SELECT a.*, c.name AS category, row_to_json(img) AS image, row_to_json(soc) AS social_image,
    to_char(a.published_at AT TIME ZONE 'America/Edmonton', 'YYYY-MM-DD"T"HH24:MI') AS published_local,
    ARRAY(SELECT t.name FROM article_tags x JOIN tags t ON t.id = x.tag_id
          WHERE x.article_id = a.id ORDER BY t.name) AS tags
  FROM articles a
  LEFT JOIN categories c ON c.id = a.category_id
  LEFT JOIN media img ON img.id = a.image_id
  LEFT JOIN media soc ON soc.id = a.social_image_id`;
/* A future publication date keeps an article private until it arrives. */
const LIVE = "a.status = 'published' AND a.published_at <= now()";

/* ---- public: published only ------------------------------------------- */
const publicBySlug = (slug) => one(`${SELECT} WHERE ${LIVE} AND a.slug = $1`, [slug]);

/* The lead block on /news: one featured story and the two beside it. */
async function lead() {
  const found = await rows(`${SELECT} WHERE ${LIVE} AND a.placement <> 'normal' ORDER BY a.published_at DESC, a.id`);
  const hero = found.find((a) => a.placement === 'featured') || null;
  return { hero, side: hero ? found.filter((a) => a.placement === 'secondary').slice(0, 2) : [] };
}

async function publicList({ category = '', search = '', exclude = [], page = 1, pageSize }) {
  const found = await rows(
    `SELECT q.*, count(*) OVER()::int AS total FROM (${SELECT}
       WHERE ${LIVE} AND NOT a.id = ANY($1::int[]) AND ($2 = '' OR c.name = $2)
         AND ($3 = '' OR strpos(lower(a.title || ' ' || a.excerpt || ' ' || COALESCE(c.name, '')), lower($3)) > 0)) q
     ORDER BY q.published_at DESC, q.id LIMIT $4 OFFSET $5`,
    [exclude, category, search, pageSize, (page - 1) * pageSize]);
  return { items: found, total: found.length ? found[0].total : 0 };
}

const publicCategories = async () => (await rows(
  `SELECT c.name, max(a.published_at) AS newest FROM articles a JOIN categories c ON c.id = a.category_id
   WHERE ${LIVE} GROUP BY c.name ORDER BY newest DESC`)).map((r) => r.name);

const related = (article, limit = 3) => rows(
  `${SELECT} WHERE ${LIVE} AND a.id <> $1
   ORDER BY (a.category_id IS NOT DISTINCT FROM $2) DESC, a.published_at DESC LIMIT $3`,
  [article.id, article.category_id, limit]);

/* Stories whose text links to a page, those that link to the fewest events first:
   they are the ones about it. */
const mentioning = (path, limit = 3) => rows(
  `${SELECT} WHERE ${LIVE} AND strpos(a.content_html, $1) > 0
   ORDER BY length(a.content_html) - length(replace(a.content_html, 'href="/events/', 'href="/events')), a.published_at DESC LIMIT $2`,
  ['href="' + path + '"', limit]);

const sitemap = () => rows(
  `SELECT a.slug, a.updated_at FROM articles a WHERE ${LIVE} AND NOT a.noindex ORDER BY a.published_at DESC`);

/* ---- dashboard --------------------------------------------------------- */
const SORTS = {
  published: 'a.published_at DESC NULLS FIRST', title: 'lower(a.title)', updated: 'a.updated_at DESC',
};
const PAGE_SIZE = 20;

async function list({ search = '', status = '', category = '', sort = '', page = 1 }) {
  const found = await rows(
    `SELECT a.id, a.title, a.slug, a.author, a.status, a.published_at, a.updated_at, a.version,
       a.published_at > now() AS scheduled, c.name AS category, m.card_url AS thumb, count(*) OVER()::int AS total
     FROM articles a LEFT JOIN media m ON m.id = a.image_id LEFT JOIN categories c ON c.id = a.category_id
     WHERE ($1 = '' OR strpos(lower(a.title || ' ' || a.author), lower($1)) > 0)
       AND CASE $2 WHEN '' THEN a.status <> 'archived' ELSE a.status = $2 END
       AND ($3 = '' OR c.name = $3)
     ORDER BY ${Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.published}, a.id
     LIMIT ${PAGE_SIZE} OFFSET $4`, [search, status, category, (page - 1) * PAGE_SIZE]);
  return { items: found, total: found.length ? found[0].total : 0, pageSize: PAGE_SIZE };
}

async function get(id) {
  const article = await one(`${SELECT} WHERE a.id = $1`, [id]);
  if (!article) throw new HttpError(404, 'That article does not exist.');
  return article;
}

function missingForPublish(row) {
  const missing = {};
  if (!row.excerpt) missing.excerpt = 'Add a short excerpt.';
  if (!row.content_html) missing.contentHtml = 'Write the article.';
  if (row.image_id && !row.image_alt) missing.imageAlt = 'Describe the featured image.';
  return missing;
}

const save = (id, input, user) => transaction(async (db) => {
  const existing = id ? await content.lockForEdit(db, 'article', id, user, input.version) : null;
  const slug = await content.chooseSlug(db, 'article', { wanted: input.slug, title: input.title, existing });

  const values = {
    title: input.title,
    slug,
    excerpt: input.excerpt,
    content_html: input.contentHtml,
    image_id: input.imageId,
    social_image_id: input.socialImageId,
    image_alt: input.imageAlt,
    author: input.author,
    category_id: await content.categoryId(db, 'article', input.category),
    placement: input.placement,
    published_at: input.publishedAt,
    seo_title: input.seoTitle,
    seo_description: input.seoDescription,
    noindex: input.noindex,
  };
  if (!existing) {
    values.created_by = user.id;
  } else if (existing.status === 'published') {
    /* Clearing the date of a live article keeps the one it has. */
    if (!input.publishedAt) delete values.published_at;
    const missing = missingForPublish(values);
    if (Object.keys(missing).length) throw new HttpError(400, 'This article is live, so these are required.', missing);
  }

  const saved = await content.save(db, 'articles', id, values, ['published_at']);

  await db.query('DELETE FROM article_tags WHERE article_id = $1', [saved.id]);
  for (const tag of input.tags) {
    await db.query(
      `WITH t AS (INSERT INTO tags (name) VALUES ($2)
         ON CONFLICT (lower(name)) DO UPDATE SET name = tags.name RETURNING id)
       INSERT INTO article_tags SELECT $1, id FROM t ON CONFLICT DO NOTHING`, [saved.id, tag]);
  }
  if (existing && existing.first_published_at && existing.slug !== slug) {
    await content.moveRedirects(db, 'article', existing.slug, slug);
  }
  await content.log(db, user, existing ? 'update' : 'create', 'article', saved.id, saved.title);
  return saved;
});

const setStatus = (id, user, status) => content.setStatus('article', id, user, status, missingForPublish);

module.exports = {
  publicBySlug, lead, publicList, publicCategories, related, mentioning, sitemap, list, get, save, setStatus,
};
