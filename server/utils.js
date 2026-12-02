const sanitizeHtml = require('./vendor/sanitize-html');   // why: scripts/vendor-sanitize.js

const TIMEZONE = 'America/Edmonton';

/* An error whose message is safe to show to the person using the dashboard. */
class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const slugify = (text) => String(text || '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/['’]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

const decode = (text) => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const plainText = (html) => decode(sanitizeHtml(
  String(html || '').replace(/<\/(p|li|h[1-6]|blockquote|td|th)>|<br\s*\/?>/gi, ' '),
  { allowedTags: [], allowedAttributes: {} })).replace(/\s+/g, ' ').trim();

/* Cuts at a word boundary, never through a word. */
function truncate(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, '') + '…';
}

/* The editor only knows plain cells, so a table's first row is always its headings. */
const tidyTables = (html) => html.replace(/<table>((?:(?!<table>)[\s\S])*?)<\/table>/g, (match, inner) => {
  const [head, ...body] = inner.match(/<tr>[\s\S]*?<\/tr>/g) || [];
  if (!head) return '';
  const cells = (row, open, close) => row.replace(/<t[dh]\b[^>]*>/g, open).replace(/<\/t[dh]>/g, close);
  return '<table><thead>' + cells(head, '<th scope="col">', '</th>') + '</thead><tbody>' +
    body.map((row) => cells(row, '<td>', '</td>')).join('') + '</tbody></table>';
});

/* The only markup the rich-text editor may store. Scripts, styles, event
   handlers and frames from anywhere but YouTube and Vimeo are dropped. */
const cleanHtml = (html) => tidyTables(sanitizeHtml(
  /* Quill's exporter turns every space into &nbsp;, which would stop lines wrapping. */
  String(html || '').replace(/&nbsp;| /g, ' '), {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'u', 'ul', 'ol', 'li',
      'a', 'img', 'blockquote', 'iframe', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'loading'],
      iframe: ['src', 'title', 'loading', 'allowfullscreen', 'referrerpolicy'],
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['https'], iframe: ['https'] },
    allowProtocolRelative: false,
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
    transformTags: {
      b: 'strong',
      i: 'em',
      h1: 'h2',
      a: (tagName, { href = '' }) => ({
        tagName,
        attribs: /^https?:/i.test(href)
          ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href },
      }),
      img: (tagName, { src = '', alt = '', width, height }) => ({
        tagName,
        attribs: {
          src, alt, loading: 'lazy',
          ...(/^\d+$/.test(width) && { width }), ...(/^\d+$/.test(height) && { height }),
        },
      }),
      iframe: (tagName, { src = '' }) => ({
        tagName,
        attribs: {
          src, title: 'Video', loading: 'lazy', allowfullscreen: 'true',
          referrerpolicy: 'strict-origin-when-cross-origin',
        },
      }),
    },
    exclusiveFilter: (frame) => frame.tag === 'iframe' && !frame.attribs.src,
  }).replace(/(<p>(\s|<br \/>)*<\/p>)+$/, '').trim());

/* Adds ids to the h2s of a page and lists them, for its table of contents, and lets
   a wide table scroll by itself on a phone. */
function withHeadingIds(html) {
  const headings = [];
  const used = new Set();
  const out = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (match, inner) => {
    const text = plainText(inner);
    if (!text) return '';
    const base = 'section-' + (slugify(text) || 'part');
    let id = base;
    for (let n = 2; used.has(id); n++) id = base + '-' + n;
    used.add(id);
    headings.push({ id, text });
    return `<h2 id="${id}">${inner}</h2>`;
  }).replace(/<table>/g, '<div class="table-scroll" role="region" aria-label="Table" tabindex="0"><table>')
    .replace(/<\/table>/g, '</table></div>');
  return { html: out, headings };
}

/* Formatters are slow to build and were half the cost of a long events page, so
   each is kept. The options are always written in the code, so there are few. */
const formatters = new Map();
const formatDate = (date, options) => {
  const key = JSON.stringify(options);
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, ...options }));
  return formatters.get(key).format(new Date(date));
};

/* Calendar day in Calgary, as YYYY-MM-DD. */
const localDay = (date) => formatDate(date, { year: 'numeric', month: '2-digit', day: '2-digit' });

/* ISO time with Calgary's offset on that day, as structured data expects. */
function localIso(date) {
  const at = new Date(date);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', timeZoneName: 'longOffset',
  }).formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00` +
    parts.timeZoneName.replace('GMT', '');
}

/* When an article was last changed after it came out, or null. Version 1 is a row
   as first imported, whose updated_at is only the day of the import. */
const modifiedAt = (article) => (article.version > 1 && article.published_at &&
  localDay(article.updated_at) > localDay(article.published_at) ? article.updated_at : null);

module.exports = {
  modifiedAt, TIMEZONE, HttpError, slugify, plainText, truncate, cleanHtml, withHeadingIds,
  formatDate, localDay, localIso,
};
