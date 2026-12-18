/* Everything a visitor sees that comes from the database. Only the services'
   public functions are used here, and those return published content only. */

const express = require('express');
const events = require('../services/event.service');
const articles = require('../services/article.service');
const settings = require('../services/settings.service');
const { findRedirect } = require('../services/content.service');
const { eventHead, articleHead, sitemapXml } = require('../services/seo.service');
const { clientEvent, seatLimit, readingTime } =require('../view-helpers');
const { withHeadingIds } = require('../utils');

const router = express.Router();

/* Held by Vercel's CDN for 30 seconds, so a change is public within a minute. */
const cache = (res) => res.set('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=30');

const registrable = (list) => list.filter((ev) => ev.registration_open && !ev.registration_url);

router.get('/', async (req, res) => {
  let data = { upcoming: [], open: [], latest: [], limit: 0 };
  try {
    const [all, options, news] = await Promise.all([
      events.publicList(), settings.get(), articles.publicList({ pageSize: 3 })]);
    data = {
      upcoming: all.filter((ev) => !ev.past && !ev.on_call && ev.lifecycle === 'scheduled').slice(0, options.homeEvents),
      open: registrable(all),
      latest: news.items,
    };
    cache(res);
  } catch (error) {
    /* Membership and contact live on this page; a database fault must not take them down. */
    console.error('[home] shown without events and news:', error.message);
    res.set('Cache-Control', 'no-store');
  }
  res.render('home', { events: data.upcoming, articles: data.latest, clientEvents: data.open.map(clientEvent) });
});

router.get('/events', async (req, res) => {
  const all = await events.publicList();
  const scheduled = all.filter((ev) => !ev.on_call);
  const open = registrable(all);
  cache(res).render('events/index', {
    upcoming: scheduled.filter((ev) => !ev.past),
    past: scheduled.filter((ev) => ev.past).reverse(),
    /* Meetings called as needed go last in the registration form. */
    clientEvents: [...open.filter((ev) => !ev.on_call), ...open.filter((ev) => ev.on_call)].map(clientEvent),
  });
});

/* Read by the Apps Script (seatLimits in apps-script/Code.gs): every upcoming
   event with a seat limit, by registration key, and the tab its seats are
   counted from. Nothing here is not already on the public pages. */
router.get('/api/seat-limits', async (req, res) => {
  const all = await events.publicList();
  const limits = {};
  all.filter((ev) => !ev.past && ev.capacity > 0)
    .forEach((ev) => { limits[ev.registration_key] = seatLimit(ev); });
  cache(res).json({ ok: true, events: limits });
});

async function renderEvent(res, event, preview = false) {
  const [related, options, stories] = await Promise.all([
    events.related(event.id), settings.get(), articles.mentioning('/events/' + event.slug)]);
  const titled = (title, text) => (text && !text.startsWith('<h2>') ? `<h2>${title}</h2>` : '') + text;
  const body = titled('How it went', event.recap_html) + titled('About this event', event.description_html);
  const { html, headings } = withHeadingIds(body);
  res.render('events/detail', {
    event, related, stories, headings, bodyHtml: html, minutes: body ? readingTime(body) : 0,
    preview, contactEmail: options.contactEmail,
    head: eventHead({ ...event, noindex: preview || event.noindex }),
  });
}

async function renderArticle(res, article, preview = false) {
  const { html, headings } = withHeadingIds(article.content_html);
  /* The events a story links to, shown with today's date and status beside its own words. */
  const slugs = [...article.content_html.matchAll(/href="\/events\/([a-z0-9-]+)"/g)].map((match) => match[1]);
  const [related, linked] = await Promise.all([
    articles.related(article), slugs.length ? events.publicBySlugs(slugs) : []]);
  res.render('news/detail', {
    article, headings, bodyHtml: html, preview, related, linked,
    head: articleHead({ ...article, noindex: preview || article.noindex }),
  });
}

/* A page that has moved forwards for good; anything else is a real 404. */
async function movedOr404(req, res, next) {
  const to = await findRedirect(req.path.replace(/\/$/, ''));
  if (to) return res.redirect(301, to);
  next();
}

router.get('/events/:slug', async (req, res, next) => {
  const event = await events.publicBySlug(req.params.slug);
  if (!event) return movedOr404(req, res, next);
  cache(res);
  await renderEvent(res, event);
});

router.get('/news', async (req, res) => {
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 100) : '');
  const category = text(req.query.category);
  const search = text(req.query.q);
  const page = Math.min(1000, Math.max(1, parseInt(req.query.page, 10) || 1));

  const { newsPerPage } = await settings.get();
  const lead = category || search ? { hero: null, side: [] } : await articles.lead();
  const exclude = [lead.hero, ...lead.side].filter(Boolean).map((a) => a.id);
  const [list, categories] = await Promise.all([
    articles.publicList({ category, search, exclude, page, pageSize: newsPerPage }), articles.publicCategories()]);

  cache(res).render('news/index', {
    lead: page === 1 ? lead : { hero: null, side: [] },
    articles: list.items, total: list.total, categories, category, search, page,
    pageCount: Math.ceil(list.total / newsPerPage),
  });
});

router.get('/news/:slug', async (req, res, next) => {
  const article = await articles.publicBySlug(req.params.slug);
  if (!article) return movedOr404(req, res, next);
  cache(res);
  await renderArticle(res, article);
});

router.get('/sitemap.xml', async (req, res) => {
  const [eventRows, articleRows] = await Promise.all([events.sitemap(), articles.sitemap()]);
  cache(res).type('application/xml').send(sitemapXml(eventRows, articleRows));
});

module.exports = router;
module.exports.renderEvent = renderEvent;
module.exports.renderArticle = renderArticle;
