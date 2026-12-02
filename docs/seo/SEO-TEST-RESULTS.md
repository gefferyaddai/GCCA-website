# SEO test results (2 December 2026)

All "after" results are from a local copy, not production. The local server
imitates Vercel's clean URLs, redirects, 404 page and gzip.

## Verified

| Test | Result |
|---|---|
| `npm run build` | Passes before and after (this is not what Vercel deploys) |
| `npm test` | The repository has no automated tests |
| `npm run seo:check` | Passes: 9 pages, 8 sitemap URLs |
| Titles and descriptions | Unique; titles 44-50 characters, descriptions 129-149 |
| Headings | One h1 per page, no skipped levels in the HTML |
| Structured data | Parses in Chrome with the expected types on every page |
| Sitemap | Well-formed XML; matches the public pages |
| Internal links | Every destination and `#anchor` exists |
| Local status codes | 200 for pages, 308 for `.html` and trailing slash, 404 for unknown |
| Layout at 390, 820 and 1440px | No horizontal overflow on any page |
| Console errors | None on the 8 pages (analytics and news feed were stubbed) |
| `npm start` server | `/about` returns 200 |

### Registration

Two registrations were submitted in headless Chrome, before and after: a free
event, and a meeting with a $5 meal. The data sent was identical, apart from the
timestamp and local port. The homepage event card still preselects its event.

All requests to Google Apps Script and `/api/create-checkout-session` were
intercepted. No real registration was saved and Square was not contacted. The
Christmas party gift list, seat limits, and the membership and contact forms were
not tested.

### Lighthouse

Mobile settings, local server, median of three runs, shown as before > after.

| Page | Performance | LCP (s) | CLS | Page weight (KB) | Accessibility | Best practices | SEO |
|---|---|---|---|---|---|---|---|
| Home | 80 > 82 | 5.2 > 4.9 | 0 > 0 | 1944 > 1530 | 96 > 96 | 96 > 96 | 100 > 100 |
| About | 80 > 91 | 5.2 > 3.4 | 0 > 0 | 845 > 513 | 96 > 96 | 96 > 96 | 100 > 100 |
| Events | 83 > 82 | 4.7 > 4.9 | 0 > 0 | 1899 > 1752 | 100 > 100 | 96 > 96 | 100 > 100 |
| Culture | 78 > 91 | 5.8 > 3.4 | 0 > 0 | 1069 > 742 | 100 > 100 | 100 > 100 | 100 > 100 |
| Carifest | 75 > 77 | 14.4 > 6.5 | 0 > 0 | 4214 > 4292 | 100 > 100 | 100 > 100 | 100 > 100 |
| News | 75 > 80 | 9.1 > 5.3 | 0.03 > 0 | 2214 > 1739 | 100 > 100 | 96 > 96 | 100 > 100 |
| By-laws | 89 > 92 | 1.5 > 1.5 | 0.21 > 0.175 | 408 > 261 | 100 > 100 | 100 > 100 | 100 > 100 |
| Policy | 100 > 100 | 1.5 > 1.5 | 0 > 0 | 373 > 226 | 100 > 100 | 100 > 100 | 100 > 100 |

- The SEO score was already 100. It checks basics, not keywords or rankings.
- Events is flat; its hero image was not changed. The small differences are
  within the variation seen between runs.
- Carifest is 78 KB heavier in total, because the gallery still loads the original
  of the hero photo. The hero itself appears much sooner.
- Most pages still have an LCP above Google's 2.5s target.
- Best practices is 96 on pages that log console errors locally, where the
  Vercel-only scripts and APIs do not exist.

### Visual differences

Longer headings add up to about 75px to some hero sections on phones. On desktop
the hero heights are unchanged except Carifest, which is 49px taller.

## Not verified

- Google's Rich Results Test and social preview tools (they need a public URL).
- Behaviour on Vercel, including `.vercelignore`.
- Real devices, and browsers other than Chrome.

## Estimated, not measured

Better relevance for the target searches, higher click-through from clearer
titles, and better link previews are expected. No ranking or traffic change has
been measured. Compare in Search Console 4 to 8 weeks after the deploy.
