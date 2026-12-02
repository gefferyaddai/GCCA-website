const { one, rows, transaction } = require('../db');
const { HttpError } = require('../utils');
const content = require('./content.service');

const TZ = "AT TIME ZONE 'America/Edmonton'";
/* Upcoming until the end of its last day in Calgary. */
const PAST = `(NOT e.on_call AND e.starts_at IS NOT NULL AND
  (COALESCE(e.ends_at, e.starts_at) ${TZ})::date < (now() ${TZ})::date)`;
const mediaList = (kind) => `(SELECT COALESCE(json_agg(json_build_object(
    'id', m.id, 'url', m.url, 'card_url', m.card_url, 'alt', m.alt, 'caption', m.caption,
    'width', m.width, 'height', m.height) ORDER BY em.position), '[]')
  FROM event_media em JOIN media m ON m.id = em.media_id
  WHERE em.event_id = e.id AND em.kind = '${kind}')`;

const SELECT = `SELECT e.*, c.name AS category, row_to_json(img) AS image, row_to_json(soc) AS social_image,
    ${PAST} AS past,
    to_char(e.starts_at ${TZ}, 'YYYY-MM-DD"T"HH24:MI') AS starts_local,
    to_char(e.ends_at ${TZ}, 'YYYY-MM-DD"T"HH24:MI') AS ends_local,
    to_char(e.registration_deadline ${TZ}, 'YYYY-MM-DD"T"HH24:MI') AS deadline_local,
    (e.status = 'published' AND e.lifecycle = 'scheduled' AND NOT ${PAST}
      AND (e.registration_deadline IS NULL OR e.registration_deadline > now())) AS registration_open,
    ${mediaList('gallery')} AS gallery, ${mediaList('flyer')} AS flyers
  FROM events e
  LEFT JOIN categories c ON c.id = e.category_id
  LEFT JOIN media img ON img.id = e.image_id
  LEFT JOIN media soc ON soc.id = e.social_image_id`;

/* ---- public: published only ------------------------------------------- */
const publicList = () => rows(`${SELECT} WHERE e.status = 'published' ORDER BY e.starts_at, e.id`);
const publicBySlug = (slug) => one(`${SELECT} WHERE e.status = 'published' AND e.slug = $1`, [slug]);
const related = (id, limit = 3) => rows(
  `${SELECT} WHERE e.status = 'published' AND e.lifecycle = 'scheduled' AND NOT e.on_call AND NOT ${PAST}
     AND e.id <> $1 ORDER BY e.starts_at LIMIT $2`, [id, limit]);
const publicBySlugs = (slugs) => rows(
  `${SELECT} WHERE e.status = 'published' AND e.slug = ANY($1::text[]) ORDER BY e.starts_at, e.id`, [slugs]);
const forCheckout =(key) => one(`${SELECT} WHERE e.status = 'published' AND e.registration_key = $1`, [key]);
const sitemap = () => rows(
  "SELECT slug, updated_at FROM events WHERE status = 'published' AND NOT noindex AND NOT on_call ORDER BY starts_at");

/* ---- dashboard --------------------------------------------------------- */
const SORTS = {
  date: 'e.starts_at DESC NULLS FIRST', title: 'lower(e.title)', updated: 'e.updated_at DESC',
};
const PAGE_SIZE = 20;

async function list({ search = '', status = '', sort = '', page = 1 }) {
  const found = await rows(
    `SELECT e.id, e.title, e.slug, e.venue, e.status, e.lifecycle, e.starts_at, e.date_tbd, e.on_call,
       e.updated_at, e.version, m.card_url AS thumb, ${PAST} AS past, count(*) OVER()::int AS total
     FROM events e LEFT JOIN media m ON m.id = e.image_id
     WHERE ($1 = '' OR strpos(lower(e.title || ' ' || e.venue), lower($1)) > 0)
       AND CASE $2 WHEN '' THEN e.status <> 'archived'
             WHEN 'upcoming' THEN e.status = 'published' AND NOT ${PAST}
             WHEN 'past' THEN e.status = 'published' AND ${PAST}
             WHEN 'cancelled' THEN e.lifecycle = 'cancelled'
             ELSE e.status = $2 END
     ORDER BY ${Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.date}, e.id
     LIMIT ${PAGE_SIZE} OFFSET $3`, [search, status, (page - 1) * PAGE_SIZE]);
  return { items: found, total: found.length ? found[0].total : 0, pageSize: PAGE_SIZE };
}

async function get(id) {
  const event = await one(`${SELECT} WHERE e.id = $1`, [id]);
  if (!event) throw new HttpError(404, 'That event does not exist.');
  return event;
}

/* Everything a visitor needs before a page goes live, by form field. */
function missingForPublish(row) {
  const missing = {};
  if (!row.short_description) missing.shortDescription = 'Add a short description.';
  if (!row.on_call && !row.starts_at) missing.startsAt = 'Add the start date.';
  if (row.image_id && !row.image_alt) missing.imageAlt = 'Describe the cover image.';
  return missing;
}

const save = (id, input, user) => transaction(async (db) => {
  const existing = id ? await content.lockForEdit(db, 'event', id, user, input.version) : null;
  const slug = await content.chooseSlug(db, 'event', { wanted: input.slug, title: input.title, existing });

  const values = {
    title: input.title,
    slug,
    short_description: input.shortDescription,
    description_html: input.descriptionHtml,
    recap_html: input.recapHtml,
    category_id: await content.categoryId(db, 'event', input.category),
    image_id: input.imageId,
    social_image_id: input.socialImageId,
    image_alt: input.imageAlt,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    time_tbd: input.timeTbd,
    time_note: input.timeNote,
    date_tbd: input.dateTbd,
    tentative: input.tentative,
    on_call: input.onCall,
    venue: input.venue,
    address: input.address,
    contact: input.contact,
    adult_price: input.adultPrice,
    youth_price: input.youthPrice,
    meal_price: input.mealPrice,
    free_under: input.freeUnder,
    adult_ages: input.adultAges,
    youth_ages: input.youthAges,
    members_only: input.membersOnly,
    special: input.special,
    child_gifts: input.childGifts,
    capacity: input.capacity,
    registration_url: input.registrationUrl,
    registration_deadline: input.registrationDeadline,
    schedule: JSON.stringify(input.schedule),
    faqs: JSON.stringify(input.faqs),
    seo_title: input.seoTitle,
    seo_description: input.seoDescription,
    noindex: input.noindex,
  };
  if (!existing) {
    /* Unique for ever: an old event may have given up this slug but not its key. */
    const clash = await db.query('SELECT 1 FROM events WHERE registration_key = $1', [slug]);
    values.registration_key = clash.rowCount ? slug + '-' + Date.now().toString(36) : slug;
    values.created_by = user.id;
  } else if (existing.status === 'published') {
    const missing = missingForPublish(values);
    if (Object.keys(missing).length) throw new HttpError(400, 'This event is live, so these are required.', missing);
  }

  const saved = await content.save(db, 'events', id, values, ['starts_at', 'ends_at', 'registration_deadline']);

  await db.query('DELETE FROM event_media WHERE event_id = $1', [saved.id]);
  for (const kind of ['gallery', 'flyer']) {
    const ids = kind === 'gallery' ? input.gallery : input.flyers;
    await db.query(
      `INSERT INTO event_media (event_id, media_id, kind, position)
       SELECT $1, media_id, $2, position FROM unnest($3::int[]) WITH ORDINALITY AS t(media_id, position)`,
      [saved.id, kind, ids]);
  }
  if (existing && existing.published_at && existing.slug !== slug) {
    await content.moveRedirects(db, 'event', existing.slug, slug);
  }
  await content.log(db, user, existing ? 'update' : 'create', 'event', saved.id, saved.title);
  return saved;
});

const setStatus = (id, user, status) => content.setStatus('event', id, user, status, missingForPublish);

const setLifecycle = (id, user, lifecycle) => transaction(async (db) => {
  const row = await content.lockForEdit(db, 'event', id, user);
  const updated = await db.query(
    'UPDATE events SET lifecycle = $2, version = version + 1, updated_at = now() WHERE id = $1 RETURNING *', [id, lifecycle]);
  await content.log(db, user, lifecycle === 'cancelled' ? 'cancel' : 'reinstate', 'event', id, row.title);
  return updated.rows[0];
});

module.exports = {
  publicList, publicBySlug, publicBySlugs, related, forCheckout, sitemap, list, get, save, setStatus, setLifecycle,
};
