/* Puts the long-form text of docs/seo/events.md and docs/seo/news.md into records that
   already exist, matched by address. It never adds a record, and changes only:

     events    short description, full description, search title and description
     articles  title, excerpt, text, search title and description

   Dates, prices, places, seats, registration, pictures, addresses, publication dates
   and status are never touched. A record someone has edited in the dashboard is left
   alone and listed for review.

     npm run content:check                       reads only, and reports
     npm run content:check -- --report=file.md   and saves the report
     npm run content:apply -- --host=<database host> [--only=slug,slug]
     npm run content:restore -- --host=<database host> --file=<backup.json>

   --apply saves the old text to backups/ first, and saves everything or nothing. */

const fs = require('fs');
const path = require('path');
const { pool, transaction } = require('../server/db');
const content = require('../server/services/content.service');
const { cleanHtml, plainText } = require('../server/utils');
const edits = require('./content-edits');

const root = path.join(__dirname, '..');
const ACTION = 'content update';
const TABLES = { event: 'events', article: 'articles' };
const COLUMNS = {
  event: ['short_description', 'description_html', 'seo_title', 'seo_description'],
  article: ['title', 'excerpt', 'content_html', 'seo_title', 'seo_description'],
};

/* ---- Markdown: only what the two files use. Anything else stops the import. ------ */
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (text) => escape(text)
  /* Every link to the home page in the drafts is about membership, which has its own anchor. */
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => `<a href="${href === '/' ? '/#membership' : href}">${label}</a>`)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

function toHtml(markdown) {
  return markdown.trim().split(/\n\s*\n/).map((block) => {
    const heading = block.match(/^(#{3,4}) (.+)$/);
    if (heading) return `<h${heading[1].length - 1}>${inline(heading[2])}</h${heading[1].length - 1}>`;
    if (block.startsWith('|')) {
      const rows = block.split('\n').filter((row) => !/^\|[\s|:-]+\|$/.test(row));
      return '<table>' + rows.map((row) => '<tr>' +
        row.trim().slice(1, -1).split('|').map((cell) => `<td>${inline(cell.trim())}</td>`).join('') + '</tr>').join('') + '</table>';
    }
    if (block.includes('\n') || /^([#>*+-]|\d+\.)\s|`|!\[/.test(block)) throw new Error('Markdown not understood: ' + block.slice(0, 80));
    return `<p>${inline(block)}</p>`;
  }).join('');
}

function parse(type, text) {
  return text.split(/^## /m).slice(1).map((section) => {
    const [title, ...rest] = section.split('\n');
    const start = rest.findIndex((line) => line.startsWith('### '));
    const meta = {};
    for (const line of rest.slice(0, start)) {
      const pair = line.match(/^([A-Z][A-Za-z ]+): (.+)$/);
      if (pair) meta[pair[1]] = pair[2].trim();
    }
    const slug = meta.Slug && meta.Slug.replace(/`/g, '');
    for (const field of ['Slug', 'SEO title', 'Meta description', 'Excerpt']) {
      if (!meta[field]) throw new Error(`${title}: no "${field}".`);
    }
    let body = rest.slice(start).join('\n');
    let excerpt = meta.Excerpt;
    const changes = type === 'event' ? edits[slug] || [] : [];
    for (const [from, to] of changes) {
      const found = body.split(from).length - 1 + excerpt.split(from).length - 1;
      if (found !== 1) throw new Error(`${slug}: this edit matches ${found} places, not 1: ${from}`);
      body = body.replace(from, () => to);
      excerpt = excerpt.replace(from, () => to);
    }
    /* The site's own typography. No link in the drafts has an apostrophe in it. */
    const curly = (text) => text.replace(/'/g, '’');
    const html = cleanHtml(toHtml(curly(body)));
    const values = type === 'event'
      ? { short_description: curly(excerpt), description_html: html }
      : { title: curly(title.trim()), excerpt: curly(excerpt), content_html: html };
    return {
      type, slug, changes: changes.length, stated: Number((meta['Body word count'] || '').replace(',', '')),
      words: plainText(html).split(' ').length,
      values: { ...values, seo_title: meta['SEO title'], seo_description: meta['Meta description'] },
    };
  });
}

const drafts = () => [
  ...parse('event', fs.readFileSync(path.join(root, 'docs/seo/events.md'), 'utf8')),
  ...parse('article', fs.readFileSync(path.join(root, 'docs/seo/news.md'), 'utf8')),
];

/* ---- Comparing with the database -------------------------------------------------- */
/* The last person or tool to change the text. Imported rows have no entry at all. */
async function editedBy(db, type, id) {
  const last = (await db.query(
    `SELECT admin_name, action FROM activity_log
     WHERE entity_type = $1 AND entity_id = $2 AND action IN ('create', 'update', $3) ORDER BY id DESC LIMIT 1`,
    [type, id, ACTION])).rows[0];
  return last && last.action !== ACTION ? last.admin_name || 'an administrator' : '';
}

async function compare(db, lock = '') {
  const found = [];
  const list = drafts();
  for (const draft of list) {
    const row = (await db.query(`SELECT * FROM ${TABLES[draft.type]} WHERE slug = $1${lock}`, [draft.slug])).rows[0];
    if (!row) { found.push({ ...draft, state: 'unmatched' }); continue; }
    const changed = COLUMNS[draft.type].filter((column) => row[column] !== draft.values[column]);
    const editor = await editedBy(db, draft.type, row.id);
    found.push({ ...draft, row, changed, editor, state: !changed.length ? 'current' : editor ? 'review' : 'update' });
  }
  const extra = [];
  for (const type of ['event', 'article']) {
    const known = list.filter((draft) => draft.type === type).map((draft) => draft.slug);
    extra.push(...(await db.query(
      `SELECT '${type}' AS type, slug, title, status FROM ${TABLES[type]} WHERE NOT slug = ANY($1::text[]) ORDER BY id`, [known])).rows);
  }
  return { found, extra };
}

const WORDS = { update: 'will be updated', current: 'already has this text', review: 'needs review', unmatched: 'NO MATCHING RECORD' };

function report({ found, extra }) {
  const count = (state) => found.filter((item) => item.state === state).length;
  return [
    `Drafts: ${found.length}. To update: ${count('update')}. Already current: ${count('current')}. Needs review: ${count('review')}. Unmatched: ${count('unmatched')}.`,
    '',
    '| Record | Result | Words: draft → imported | Minutes | Edits to the draft | Fields |',
    '|---|---|---|---|---|---|',
    ...found.map((item) => `| ${item.type} \`${item.slug}\` | ${WORDS[item.state]}${item.editor ? ' (last edited by ' + item.editor + ')' : ''} | ` +
      `${item.stated} → ${item.words} | ${Math.ceil(item.words / 200)} | ${item.changes} | ${(item.changed || []).join(', ') || '-'} |`),
    '',
    'In the database with no draft, so left as they are:',
    ...(extra.length ? extra.map((item) => `- ${item.type} \`${item.slug}\` (${item.title}, ${item.status})`) : ['- none']),
  ].join('\n');
}

/* ---- Saving ------------------------------------------------------------------------ */
async function apply({ only, backupDir = path.join(root, 'backups') } = {}) {
  return transaction(async (db) => {
    const result = await compare(db, ' FOR UPDATE');
    const due = result.found.filter((item) => item.state === 'update' && (!only || only.includes(item.slug)));
    if (!due.length) return { ...result, saved: [], file: null };

    fs.mkdirSync(backupDir, { recursive: true });
    const file = path.join(backupDir, 'content-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
    fs.writeFileSync(file, JSON.stringify(due.map(({ type, slug, row }) => ({
      type, id: row.id, slug, values: Object.fromEntries(COLUMNS[type].map((column) => [column, row[column]])),
    })), null, 2));

    for (const item of due) {
      await content.save(db, TABLES[item.type], item.row.id, item.values);
      await content.log(db, null, ACTION, item.type, item.row.id, item.row.title);
    }
    return { ...result, saved: due.map((item) => item.slug), file };
  });
}

/* Puts back the text in a backup, except where someone has edited it since. */
async function restore(file) {
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  return transaction(async (db) => {
    const done = { restored: [], skipped: [] };
    for (const { type, id, slug, values } of items) {
      if (await editedBy(db, type, id)) { done.skipped.push(slug); continue; }
      const allowed = Object.fromEntries(COLUMNS[type].map((column) => [column, values[column]]));
      await content.save(db, TABLES[type], id, allowed);
      await content.log(db, null, ACTION, type, id, 'Restored: ' + slug);
      done.restored.push(slug);
    }
    return done;
  });
}

module.exports = { drafts, compare, report, apply, restore };

if (require.main === module) {
  const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split(/=(.*)/s)));
  const { hostname } = new URL(process.env.DATABASE_URL);
  (async () => {
    console.log('Database host: ' + hostname);
    if ('apply' in args || 'restore' in args) {
      /* .env may point at the live database, so writing means naming it. */
      if (args.host !== hostname) throw new Error('To write to this database, add --host=' + hostname);
      if ('restore' in args) return console.log(await restore(args.file));
      const result = await apply({ only: args.only && args.only.split(',') });
      console.log(report(result) + `\n\nSaved ${result.saved.length}. ${result.file ? 'Old text: ' + result.file : ''}`);
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const text = report(await compare(client));
      console.log(text);
      if (args.report) fs.writeFileSync(args.report, text + '\n');
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  })()
    .catch((error) => { console.error('Stopped, nothing was saved:', error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
