# SEO audit (baseline, 2 December 2026)

The baseline is the working tree before this release. It already held uncommitted
work: canonical tags, event structured data, cache headers and a smaller
`news-hero.jpg`. That work was kept and built on.

## Stack

- Static HTML, one file per page, one stylesheet, one script. No framework.
- Vercel serves the repository root. `buildCommand` is empty, so nothing is
  generated at deploy time and `npm run build` does not produce the live site.
- `cleanUrls: true` and `trailingSlash: false` in `vercel.json`.
- `/api` holds three functions: Square checkout, Square webhook, news feed.
- Events come from `js/events-data.js`, stories from `js/news-data.js`. Both are
  turned into HTML in the browser.

## Already correct, left alone

- Canonical tag on every page; `noindex` and a real 404 status on the 404 page.
- robots.txt, and a sitemap with only public clean URLs.
- `.html`, trailing slash, `/index` and HTTP variants all redirect with 308
  (checked on production).
- One h1 per page, no skipped heading levels.
- Alt text on informative images, empty alt on decorative ones, lazy loading
  below the fold, `fetchpriority="high"` on hero images.
- Event structured data that skips unconfirmed dates.

## Issues found

| Issue | Status |
|---|---|
| Titles and h1s did not target the keywords; most h1s were slogans | Fixed |
| No Twitter title, description or image; no social image size or alt | Fixed |
| `og:locale` only on the homepage | Fixed |
| No WebSite or BreadcrumbList structured data | Fixed |
| Internal links used `.html`, so each click went through a 308 | Fixed |
| 157 KB logo shown at 62px on every page | Fixed (11 KB) |
| Heavy hero images | Fixed |
| Sports Day symposium flyer pointed to a file name that does not exist | Fixed |
| Copy said every event is open to all; some are members only | Fixed |
| Events page described the August 2026 parade in the present tense | Fixed ("ran from") |
| `DEPLOY.md` is publicly readable at `gccacalgary.com/DEPLOY.md` | Fixed in `.vercelignore`, effective after the next deploy |

## Outstanding

1. **`www` redirects with 307 (temporary).** It should be 308. This is a domain
   setting in the Vercel dashboard, not in the code.
2. **`/video` returns an empty page with status 200 on production.** The deletion
   of `video.html` was already staged; it becomes a 404 once deployed.
3. **Events and stories need JavaScript** (see FUTURE-CMS-ROADMAP.md).
4. **Unused files are public**, including a 25 MB zip in
   `assets/carifest-page-pics/` and `assets/eventflyers/FirstScript.hs`. Nothing
   was deleted; someone should confirm they are not needed.
5. **Small social images:** `og-culture.jpg` is 650x341 and `og-events.jpg` is
   888x466. 1200x630 is the usual recommendation.
6. **Contact lists** on Home and About use `dt`/`dd` inside `ul`. Lighthouse
   flags this for accessibility.
7. **Event structured data** marks every priced or free event "InStock", even if
   a limited-seat event is full. Event start times are not included.
8. **At least one news story is out of date** against `events-data.js`: the Taste
   of Guyana story says prices are still being set. All stories need a review.
9. **By-laws page layout shift** on mobile. It was there before this release.
