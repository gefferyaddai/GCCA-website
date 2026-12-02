/* Copies the events and stories that used to live in js/events-data.js and
   js/news-data.js into the database. Safe to run again: anything already there,
   even if since edited, is left alone.   npm run db:import                     */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sharp = require('sharp');
const { pool, transaction } = require('../server/db');
const { cleanHtml, plainText, slugify } = require('../server/utils');

const root = path.join(__dirname, '..');

function seed(file, name) {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'database', 'seed', file), 'utf8'), context);
  return context.window[name];
}

/* A picture that ships with the site, listed once in the media library. */
async function staticMedia(db, src, alt) {
  if (!src) return null;
  const file = path.join(root, src);
  if (!fs.existsSync(file)) {
    console.warn('  no such image, left out: ' + src);
    return null;
  }
  const { width, height } = await sharp(file).metadata();
  const url = '/' + src.split('/').map(encodeURIComponent).join('/');
  const saved = await db.query(
    `INSERT INTO media (provider, url, card_url, social_url, width, height, social_width, social_height, bytes, filename, alt)
     VALUES ('static', $1, $1, $1, $2, $3, $2, $3, $4, $5, $6)
     ON CONFLICT (url) DO UPDATE SET url = media.url RETURNING id`,
    [url, width, height, fs.statSync(file).size, path.basename(src), alt]);
  return saved.rows[0].id;
}

async function importEvent(db, ev) {
  const exists = await db.query('SELECT 1 FROM events WHERE registration_key = $1', [ev.slug]);
  if (exists.rowCount) return false;
  const ages = ev.ages || {};
  const imageId = await staticMedia(db, ev.image, ev.title);
  const midnight = (day) => (day ? day + 'T00:00' : null);
  const made = await db.query(
    `INSERT INTO events (title, slug, registration_key, short_description, image_id, image_alt,
       starts_at, ends_at, time_tbd, time_note, date_tbd, tentative, on_call, venue, address,
       adult_price, youth_price, meal_price, free_under, adult_ages, youth_ages,
       members_only, special, child_gifts, capacity, status, published_at)
     VALUES ($1, $2, $2, $3, $4, $1, $5::timestamp AT TIME ZONE 'America/Edmonton',
       $6::timestamp AT TIME ZONE 'America/Edmonton', true, $7, $8, $9, $10, $11, $12,
       $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, 'published', now()) RETURNING id`,
    [ev.title, ev.slug, ev.blurb, imageId, midnight(ev.date), midnight(ev.endsOn), ev.time || '',
      !!ev.dateTbd, !!ev.tentative, !!ev.onCall, ev.venue || '', ev.address || '',
      ev.adult ?? null, ev.youth ?? null, ev.meal || null, ev.freeUnder || null, ages.adult || '', ages.youth || '',
      !!ev.membersOnly, !!ev.special, !!ev.childGifts, ev.capacity || null]);

  let position = 0;
  for (const flyer of ev.flyers || []) {
    const id = await staticMedia(db, flyer.src, flyer.alt);
    if (id) {
      await db.query("INSERT INTO event_media (event_id, media_id, kind, position) VALUES ($1, $2, 'flyer', $3)",
        [made.rows[0].id, id, position++]);
    }
  }
  return true;
}

async function importStory(db, story) {
  const title = plainText(story.title);
  const slug = slugify(title);
  const exists = await db.query(
    "SELECT 1 FROM articles WHERE slug = $1 UNION ALL SELECT 1 FROM redirects WHERE from_path = '/news/' || $1", [slug]);
  if (exists.rowCount) return false;
  const body = (story.body || [])
    .map((part) => (/^\s*<(ul|ol|blockquote)/i.test(part) ? part : '<p>' + part + '</p>')).join('');
  await db.query(
    `INSERT INTO articles (title, slug, excerpt, content_html, image_id, image_alt, author, category_id, placement,
       status, published_at, first_published_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'GCCA Calgary',
       (SELECT id FROM categories WHERE kind = 'article' AND name = $7), $8, 'published',
       $9::timestamp AT TIME ZONE 'America/Edmonton', now())`,
    [title, slug, plainText(story.blurb), cleanHtml(body), await staticMedia(db, story.image, story.alt || ''),
      story.alt || '', story.category, story.featured ? 'featured' : story.secondary ? 'secondary' : 'normal',
      story.date + 'T12:00']);
  return true;
}

async function importContent() {
  return transaction(async (db) => {
    const count = { events: 0, articles: 0 };
    for (const ev of seed('events-data.js', 'GCCA_EVENTS')) if (await importEvent(db, ev)) count.events++;
    for (const story of seed('news-data.js', 'GCCA_STORIES')) if (await importStory(db, story)) count.articles++;
    return count;
  });
}

module.exports = importContent;

if (require.main === module) {
  importContent()
    .then((count) => console.log(`Imported ${count.events} events and ${count.articles} articles.`))
    .catch((error) => { console.error('Import failed, nothing was saved:', error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
