/* Page-shaped objects for lib/seo/metadata.js, built from CMS content. */

const { site, images, pages } = require('../../lib/seo/config');
const { ORGANIZATION_ID, absoluteUrl, renderHead } = require('../../lib/seo/metadata');
const { plainText, truncate, localDay, localIso, modifiedAt } = require('../utils');
const { venueKnown } = require('../view-helpers');

const SUFFIX = ' | ' + site.name;

const socialImage = (item, fallback) => {
  const media = item.social_image || item.image;
  return media
    ? { path: media.social_url, width: media.social_width, height: media.social_height, alt: item.image_alt || media.alt || item.title }
    : fallback;
};

const common = (item, { summary, body, base, parent }) => ({
  path: base + item.slug,
  label: item.title,
  parents: [parent],
  title: item.seo_title || item.title + SUFFIX,
  description: item.seo_description ||
    truncate(plainText(summary) || plainText(body) || item.title + SUFFIX, 160),
  image: socialImage(item, parent === 'events' ? images.events : images.home),
  noindex: item.noindex,
});

/* Only a fixed, confirmed day is described: Google would show a placeholder or a
   tentative date as a firm one. Members-only gatherings are left out too, because
   event results are for events the public can attend. */
function eventSchema(event) {
  if (event.members_only || !event.starts_at || event.date_tbd || event.tentative || event.on_call) return null;
  const when = (date) => (event.time_tbd ? localDay(date) : localIso(date));
  const url = absoluteUrl('/events/' + event.slug);
  const picture = event.image && absoluteUrl(event.image.url);
  return {
    '@type': 'Event',
    '@id': url + '#event',
    name: event.title,
    startDate: when(event.starts_at),
    ...(event.ends_at && { endDate: when(event.ends_at) }),
    description: plainText(event.short_description),
    url,
    eventStatus: 'https://schema.org/' + (event.lifecycle === 'cancelled' ? 'EventCancelled' : 'EventScheduled'),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: venueKnown(event) ? event.venue : 'Calgary',
      address: event.address || 'Calgary, AB, Canada',
    },
    ...(picture && { image: [picture] }),
    organizer: { '@type': 'Organization', '@id': ORGANIZATION_ID, name: site.name, url: absoluteUrl('/') },
    /* No offer for "cost TBD", or once registration has closed. */
    ...(event.adult_price !== null && event.registration_open && {
      offers: {
        '@type': 'Offer',
        price: event.adult_price,
        priceCurrency: 'CAD',
        url: event.registration_url || url,
        availability: 'https://schema.org/InStock',
      },
    }),
  };
}

function articleSchema(article) {
  const url = absoluteUrl('/news/' + article.slug);
  return {
    '@type': article.category === 'Blog' ? 'BlogPosting' : 'Article',
    '@id': url + '#article',
    headline: truncate(article.title, 110),
    description: plainText(article.excerpt),
    url,
    mainEntityOfPage: url,
    inLanguage: site.language,
    ...(article.published_at && { datePublished: localIso(article.published_at) }),
    dateModified: localIso(modifiedAt(article) || article.published_at || article.updated_at),
    ...(article.image && { image: [absoluteUrl(article.image.url)] }),
    ...(article.category && { articleSection: article.category }),
    author: article.author
      ? { '@type': article.author === site.name ? 'Organization' : 'Person', name: article.author }
      : { '@id': ORGANIZATION_ID, '@type': 'Organization', name: site.name },
    publisher: { '@type': 'Organization', '@id': ORGANIZATION_ID, name: site.name, url: absoluteUrl('/') },
  };
}

const eventHead = (event) => renderHead({
  ...common(event, { summary: event.short_description, body: event.description_html, base: '/events/', parent: 'events' }),
  schema: [eventSchema(event)].filter(Boolean),
});

const articleHead = (article) => renderHead({
  ...common(article, { summary: article.excerpt, body: article.content_html, base: '/news/', parent: 'news' }),
  type: 'article',
  schema: [articleSchema(article)],
});

function sitemapXml(events, articles) {
  const entry = (path, updated) => '  <url>\n    <loc>' + absoluteUrl(path) + '</loc>\n' +
    (updated ? '    <lastmod>' + localDay(updated) + '</lastmod>\n' : '') + '  </url>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + [
    ...Object.values(pages).map((page) => entry(page.path, site.pagesUpdated + 'T19:00:00Z')),
    ...events.map((e) => entry('/events/' + e.slug, e.updated_at)),
    ...articles.map((a) => entry('/news/' + a.slug, a.updated_at)),
  ].join('\n') + '\n</urlset>\n';
}

module.exports = { eventHead, articleHead, eventSchema, sitemapXml };
