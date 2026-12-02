/* Images. Each upload is decoded and re-encoded by Sharp, which proves it really
   is an image and drops anything hidden inside the file, camera location included.
   Three copies are stored: full size, card size, and one shaped for social media. */

const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { one, rows, transaction } = require('../db');
const { HttpError, slugify } = require('../utils');
const content = require('./content.service');

const MAX_BYTES = 4 * 1024 * 1024;      // Vercel refuses request bodies over 4.5 MB
const MAX_PIXELS = 50e6;
const MIN_SIDE = 200;
const FORMATS = ['jpeg', 'png', 'webp', 'heif'];
const UPLOADS = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');

const cloudinary = () => {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  return cloud && key && secret ? { cloud, key, secret } : null;
};

/* Cloudinary's signed REST API, with fetch rather than an SDK. */
async function cloudinaryCall(action, params, file) {
  const { cloud, key, secret } = cloudinary();
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const toSign = Object.keys(signed).sort().map((k) => `${k}=${signed[k]}`).join('&');
  const form = new FormData();
  for (const [name, value] of Object.entries(signed)) form.append(name, String(value));
  form.append('api_key', key);
  form.append('signature', crypto.createHash('sha1').update(toSign + secret).digest('hex'));
  if (file) form.append('file', new Blob([file]));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/${action}`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(25000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('[media] cloudinary', action, response.status, data.error && data.error.message);
    throw new HttpError(502, 'The image service did not respond. Please try again.');
  }
  return data;
}

async function store(provider, key, buffer, ext) {
  if (provider === 'cloudinary') {
    return (await cloudinaryCall('upload', { public_id: key }, buffer)).secure_url;
  }
  const file = key.replace(/\//g, '-') + '.' + ext;
  await fs.mkdir(UPLOADS, { recursive: true });
  await fs.writeFile(path.join(UPLOADS, file), buffer);
  return '/uploads/' + file;
}

async function removeFiles(provider, key) {
  const variants = ['full', 'card', 'social'];
  if (provider === 'cloudinary') {
    await Promise.all(variants.map((v) => cloudinaryCall('destroy', { public_id: `${key}-${v}`, invalidate: true })));
  } else if (provider === 'local') {
    await Promise.all(variants.map((v) => fs.rm(
      path.join(UPLOADS, `${key.replace(/\//g, '-')}-${v}.${v === 'social' ? 'jpg' : 'webp'}`), { force: true })));
  }
}

async function upload(file, { alt, caption }, user) {
  if (!file) throw new HttpError(400, 'Choose an image to upload.');
  const provider = cloudinary() ? 'cloudinary' : 'local';
  if (provider === 'local' && (process.env.VERCEL || process.env.NODE_ENV === 'production')) {
    throw new HttpError(503, 'Image storage is not set up yet. See docs/admin/DEPLOYMENT-GUIDE.md.');
  }

  let full, card, social;
  try {
    const open = () => sharp(file.buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const info = await open().metadata();
    if (!FORMATS.includes(info.format)) throw new HttpError(415, 'Use a JPG, PNG, WebP or AVIF image.');
    if (Math.min(info.width, info.height) < MIN_SIDE) {
      throw new HttpError(400, `That image is too small. Both sides must be at least ${MIN_SIDE} pixels.`);
    }
    const webp = (size) => open().rotate()
      .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 });
    [full, card, social] = await Promise.all([
      webp(2000).toBuffer({ resolveWithObject: true }),
      webp(900).toBuffer(),
      open().rotate().flatten({ background: '#FBF8EE' })
        .resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer(),
    ]);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(415, 'That file could not be read as an image.');
  }

  const name = slugify(path.parse(file.originalname || '').name).slice(0, 50) || 'image';
  const key = `gcca/${name}-${crypto.randomBytes(8).toString('hex')}`;
  try {
    const [url, cardUrl, socialUrl] = await Promise.all([
      store(provider, key + '-full', full.data, 'webp'),
      store(provider, key + '-card', card, 'webp'),
      store(provider, key + '-social', social, 'jpg'),
    ]);
    return await transaction(async (db) => {
      const saved = (await db.query(
        `INSERT INTO media (provider, storage_key, url, card_url, social_url, width, height, bytes, filename, alt, caption, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
        [provider, key, url, cardUrl, socialUrl, full.info.width, full.info.height, full.data.length,
          name, alt, caption, user.id])).rows[0];
      await content.log(db, user, 'upload', 'media', saved.id, name);
      return saved;
    });
  } catch (error) {
    await removeFiles(provider, key).catch(() => {});
    throw error;
  }
}

const PAGE_SIZE = 24;
async function list({ search = '', page = 1 }) {
  const found = await rows(
    `SELECT m.*, count(*) OVER()::int AS total FROM media m
     WHERE $1 = '' OR strpos(lower(m.filename || ' ' || m.alt || ' ' || m.caption), lower($1)) > 0
     ORDER BY m.created_at DESC, m.id DESC LIMIT ${PAGE_SIZE} OFFSET $2`, [search, (page - 1) * PAGE_SIZE]);
  return { items: found, total: found.length ? found[0].total : 0, pageSize: PAGE_SIZE };
}

async function update(id, { alt, caption }) {
  const saved = await one('UPDATE media SET alt = $2, caption = $3 WHERE id = $1 RETURNING *', [id, alt, caption]);
  if (!saved) throw new HttpError(404, 'That image no longer exists.');
  return saved;
}

async function remove(id, user) {
  const gone = await transaction(async (db) => {
    const media = (await db.query('SELECT * FROM media WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!media) throw new HttpError(404, 'That image no longer exists.');
    if (media.provider === 'static') throw new HttpError(409, 'This image is part of the website itself and cannot be deleted here.');

    /* Drafts and archived content count too, so nothing is ever left broken. */
    const used = (await db.query(
      `SELECT title FROM events e WHERE image_id = $1 OR social_image_id = $1
         OR EXISTS (SELECT 1 FROM event_media WHERE event_id = e.id AND media_id = $1)
         OR strpos(description_html || recap_html, $2) > 0 OR strpos(description_html || recap_html, $3) > 0
       UNION ALL
       SELECT title FROM articles WHERE image_id = $1 OR social_image_id = $1
         OR strpos(content_html, $2) > 0 OR strpos(content_html, $3) > 0`,
      [id, media.url, media.card_url])).rows;
    if (used.length) {
      throw new HttpError(409, 'This image is in use by: ' + used.map((r) => r.title).join(', ') + '.');
    }
    await db.query('DELETE FROM media WHERE id = $1', [id]);
    await content.log(db, user, 'delete', 'media', id, media.filename);
    return media;
  });
  await removeFiles(gone.provider, gone.storage_key)
    .catch((error) => console.error('[media] left behind in storage:', gone.storage_key, error.message));
}

module.exports = { MAX_BYTES, UPLOADS, upload, list, update, remove };
