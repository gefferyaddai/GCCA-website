/* ==========================================================================
   SEO builders — pure functions, no file or network access.

   renderHead() takes any page-shaped object, not only the entries in config.js,
   so the next release can pass it a CMS event or article:

     renderHead({
       path: '/news/' + article.slug, label: article.title, parents: ['news'],
       title, description, image, type: 'article', schema: [blogPosting],
     })
   ========================================================================== */

const { site, organization, pages } = require('./config');

const ORGANIZATION_ID = site.url + '/#organization';
const WEBSITE_ID = site.url + '/#website';

const absoluteUrl = (path) => new URL(path, site.url).href;

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* "<" is escaped so that CMS text containing </script> cannot close the tag. */
const renderJsonLd = (schema) =>
  '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, '\\u003c') + '</script>';

function organizationSchema() {
  return {
    '@type': 'NGO',
    '@id': ORGANIZATION_ID,
    ...organization,
    url: absoluteUrl('/'),
    logo: absoluteUrl(organization.logo),
    address: { '@type': 'PostalAddress', ...organization.address },
  };
}

function websiteSchema() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: absoluteUrl('/'),
    name: site.name,
    alternateName: organization.name,
    inLanguage: site.language,
    publisher: { '@id': ORGANIZATION_ID },
  };
}

function breadcrumbSchema(page) {
  const trail = [pages.home, ...(page.parents || []).map((key) => pages[key]), page];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: absoluteUrl(item.path),
    })),
  };
}

function pageSchema(page) {
  const graph = page.path === '/'
    ? [organizationSchema(), websiteSchema()]
    : [breadcrumbSchema(page)];
  return { '@context': 'https://schema.org', '@graph': graph.concat(page.schema || []) };
}

function renderHead(page) {
  const url = absoluteUrl(page.path);
  const image = absoluteUrl(page.image.path);
  const meta = (attribute, name, content) =>
    `<meta ${attribute}="${name}" content="${escapeHtml(content)}">`;

  return [
    `<title>${escapeHtml(page.title)}</title>`,
    meta('name', 'description', page.description),
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    ...(page.noindex ? [meta('name', 'robots', 'noindex')] : []),
    meta('property', 'og:type', page.type || 'website'),
    meta('property', 'og:site_name', site.name),
    meta('property', 'og:locale', site.locale),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', page.image.width),
    meta('property', 'og:image:height', page.image.height),
    meta('property', 'og:image:alt', page.image.alt),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', image),
    meta('name', 'twitter:image:alt', page.image.alt),
    renderJsonLd(pageSchema(page)),
  ].map((line) => '  ' + line).join('\n');
}

module.exports = {
  ORGANIZATION_ID, WEBSITE_ID, absoluteUrl, escapeHtml, renderJsonLd,
  organizationSchema, websiteSchema, breadcrumbSchema, pageSchema, renderHead,
};
