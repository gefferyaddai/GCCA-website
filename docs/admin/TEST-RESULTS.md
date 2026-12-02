# Test results

Run on 2 December 2026, on a Mac with Node 26.8.2 and PostgreSQL 16, against a throwaway database.

| Check | Result |
|---|---|
| `npm test` (Supertest) | 32 of 32 passed, five of them for the Vercel loader problem below |
| `npm run test:browser` (Playwright, Chromium) | 7 of 7 passed |
| `npm run seo:check` | Passed: 9 pages, 8 fixed sitemap addresses |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm run build` | Succeeded; no templates, server code or `.env` in the output |
| `vercel build`, local, on a copy | Succeeded. The built function, run on its own with `--no-experimental-require-module`, served 8 of 8 addresses correctly |

To repeat (this **erases** the database named):

```
export TEST_DATABASE_URL=postgres://localhost/gcca_test
npm test
npm run test:browser
```

## Covered

- **Sign-in:** login, logout, cookie flags, rate limit, CSRF and origin checks, one-time links, revocation, roles.
- **Events and articles:** create, edit, publish, unpublish, archive, cancel, reinstate, past events, settings, future-dated articles, previews, validation, edit conflicts.
- **Addresses and SEO:** unique slugs, redirects, titles, descriptions, canonical, structured data, noindex, sitemap. All read from the raw HTML.
- **Editor and uploads:** formatting, undo and redo, word count, large, pasted, fake, tiny and oversized images, images in use.
- **Existing features:** all 21 imported pages; checkout amounts, fee and closed events, with Square **stubbed**; what the registration form sends, with the Google script **stubbed**.
- **Layout:** no sideways scrolling at 390 px on the dashboard and five public pages, or at 1280 px on those public pages.

The old and new event cards and registration choices were also compared once: the wording was the same, apart from spacing.

- **Long pages and content update:** reading time, contents, tables through the editor, pending details, all 20 pages with the new text,
  five widths, copy link, flyer viewer, register bar; the update's skip, repeat and restore. See `DETAIL-PAGE-REDESIGN.md`.

`npm audit` and `vercel build` were last run before the detail-page redesign.

## First production deployment, 2 December 2026: failed and rolled back

Commit 79ba7da returned 500 for every page the app serves, because Vercel's loader cannot `require()`
the ES-module-only parser used by sanitize-html. Local tests ran under plain Node, which can. Production
was rolled back to the previous deployment. The library is now bundled (`scripts/vendor-sanitize.js`)
and `tests/vercel-loader.test.js` checks for the problem. The fixed build (59b9be7) went live the same day:
all 28 sitemap pages returned 200.

## Stress test, 2 December 2026

Run locally against a throwaway database, with template caching on as in production. The final run had no failed checks:
9,000 page requests with up to 300 at once; simultaneous saves, status changes, demotions, password guesses and
one-time link uses; 884 junk form values and 18 hostile addresses; 12 large uploads at once and bad files;
5,000 articles; 300 events; and the database killed during traffic.

It found two faults, both fixed: values PostgreSQL cannot hold (null bytes, 30 February, oversized ids) returned 500, and
long event lists were slow because a date formatter was rebuilt for every date.

The live site had about 200 read-only requests and no server errors. Its maximum load was not measured.

## Not tested

- Cloudinary uploads, and creating or publishing content on the live site.
- A real Square payment or webhook, and a real Google Sheets submission.
- Safari, Firefox, physical phones and screen readers.
- Session expiry times (2 and 12 hours).
- Google's Rich Results Test.
