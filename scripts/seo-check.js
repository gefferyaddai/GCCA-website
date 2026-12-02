/* SEO checks for the static pages. Reads only; never rewrites a page.

     npm run seo:check              check every page, the sitemap and robots.txt
     npm run seo:print -- about     print the head block for one page          */

const fs = require('fs');
const path = require('path');
const { site, pages } = require('../lib/seo/config');
const { absoluteUrl, renderHead } = require('../lib/seo/metadata');
const { sitemapXml } = require('../server/services/seo.service');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

if (process.argv[2] === '--print') {
  const page = pages[process.argv[3]];
  if (!page) {
    console.error('Choose a page: ' + Object.keys(pages).join(', '));
    process.exit(1);
  }
  console.log('  <!-- SEO:START -->\n' + renderHead(page) + '\n  <!-- SEO:END -->');
  process.exit(0);
}

const errors = [];
const fail = (file, message) => errors.push(`${file}: ${message}`);
const withoutComments = (html) => html.replace(/<!--[\s\S]*?-->/g, '');

const files = [...Object.values(pages).map((page) => page.file), '404.html'];
const html = Object.fromEntries(files.map((file) => [file, read(file)]));
const ids = Object.fromEntries(files.map((file) =>
  [file, new Set([...withoutComments(html[file]).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
const fileForPath = Object.fromEntries(Object.values(pages).map((page) => [page.path, page.file]));

// Metadata: present, in step with config.js, unique, and not duplicated.
for (const page of Object.values(pages)) {
  const block = html[page.file].match(/<!-- SEO:START -->\n([\s\S]*?)\n\s*<!-- SEO:END -->/);
  if (!block) fail(page.file, 'SEO block is missing');
  else if (block[1] !== renderHead(page)) fail(page.file, 'SEO block does not match lib/seo/config.js');

  for (const tag of [/<title>/g, /name="description"/g, /rel="canonical"/g, /property="og:title"/g]) {
    const count = (html[page.file].match(tag) || []).length;
    if (count !== 1) fail(page.file, `expected one ${tag.source}, found ${count}`);
  }
  if (!fs.existsSync(path.join(root, page.image.path))) fail(page.file, 'social image is missing');
}
for (const key of ['title', 'description', 'path']) {
  const values = Object.values(pages).map((page) => page[key]);
  if (new Set(values).size !== values.length) fail('lib/seo/config.js', `duplicate ${key}`);
}

for (const file of files) {
  const body = withoutComments(html[file]);

  // Headings: one h1, and no skipped levels.
  const levels = [...body.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  if (levels.filter((level) => level === 1).length !== 1) fail(file, 'should have exactly one h1');
  levels.forEach((level, i) => {
    if (i && level > levels[i - 1] + 1) fail(file, `heading jumps from h${levels[i - 1]} to h${level}`);
  });

  // Images: alt attribute present and local file exists.
  for (const [tag] of body.matchAll(/<img\b[^>]*>/g)) {
    if (!/\salt="/.test(tag)) fail(file, `image without alt: ${tag.slice(0, 90)}`);
    const sources = [(tag.match(/\ssrc="([^"]+)"/) || [])[1],
      ...((tag.match(/\ssrcset="([^"]+)"/) || ['', ''])[1].split(',').map((s) => s.trim().split(' ')[0]))];
    for (const src of sources.filter((s) => s && !/^(https?:|data:)/.test(s))) {
      if (!fs.existsSync(path.join(root, decodeURIComponent(src)))) fail(file, `missing image ${src}`);
    }
  }
}

// Internal links: clean URL, known page, existing #anchor.
for (const [file, text] of Object.entries(html)) {
  for (const [, href] of withoutComments(text).matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    if (/^(https?:|mailto:|tel:|<%)/.test(href) || href === '#') continue;
    const [, linkPath, hash] = href.match(/^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/);
    const target = linkPath === '' ? file : fileForPath[linkPath];
    if (!target) fail(file, `link to unknown or non-canonical path ${href}`);
    else if (hash && ids[target] && !ids[target].has(hash)) fail(file, `link to missing anchor ${href}`);
  }
}

// Sitemap and robots.txt. Published events and articles are added from the database;
// tests/site.test.js covers those.
const listed = [...sitemapXml([], []).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
const expected = Object.values(pages).map((page) => absoluteUrl(page.path)).sort();
if (listed.join() !== expected.join()) fail('sitemap.xml', 'URLs do not match the pages in config.js');
if (!read('robots.txt').includes(`Sitemap: ${site.url}/sitemap.xml`)) fail('robots.txt', 'sitemap line is missing');
if (!/name="robots" content="noindex"/.test(html['404.html'])) fail('404.html', 'should be noindex');

if (errors.length) {
  console.error(errors.join('\n') + `\n\n${errors.length} SEO problem(s) found.`);
  process.exit(1);
}
console.log(`SEO check passed: ${files.length} pages, ${listed.length} sitemap URLs.`);
