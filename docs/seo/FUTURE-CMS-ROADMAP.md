# Next release: CMS

None of this is built yet.

## Why it matters for SEO

Today the event cards, the Event structured data, the stories and the Guyana
headlines are created in the browser. The initial HTML contains none of them.
Google can usually run the script, but many social and AI crawlers do not. Stories
also open in a dialog, so no story has its own URL that could rank.

Fixing this needs server rendering or a build step, which is an architectural
change and was left out of this release.

## Planned scope

- Secure administrator sign-in.
- Dashboards for events and for news and blog posts.
- Pages at `/events/[slug]` and `/news/[slug]`, rendered as HTML on the server.
- Automatic metadata, Event and BlogPosting structured data, and sitemap updates.

## What can be reused

`renderHead()` in `lib/seo/metadata.js` accepts any page-shaped object:

```js
renderHead({
  path: '/news/' + article.slug,
  label: article.title,          // breadcrumb label
  parents: ['news'],             // Home > News > article
  title: article.seoTitle,
  description: article.summary,
  image: { path, width, height, alt },
  type: 'article',
  schema: [blogPostingSchema],   // added to the page's structured data
});
```

It escapes HTML, and escapes `<` in structured data so CMS text cannot close the
script tag. `ORGANIZATION_ID` can be used as the publisher or organizer.

Still to write: `eventSchema()` (move the logic out of `injectEventSchema()` in
`js/script.js`), `blogPostingSchema()` and a sitemap generator.

## Decisions to make first

1. Framework and database, and who hosts and pays for them.
2. Event slugs. They must keep matching `api/create-checkout-session.js` and
   `SEAT_LIMITS` / `GIFT_EVENTS` in `apps-script/Code.gs`.
3. What happens to past event pages. Suggested: keep them and mark them as past.
4. Admin routes need `noindex`, must stay out of the sitemap, and must be
   protected by sign-in, not by robots.txt.
5. `scripts/` is in `.vercelignore`; `lib/` is not, so functions can import it.
