# SEO implementation

## How metadata works now

| File | Purpose |
|---|---|
| `lib/seo/config.js` | Titles, descriptions, social images and organization facts |
| `lib/seo/metadata.js` | Functions that build the head tags and structured data |
| `scripts/seo-check.js` | Compares the pages with the config; never edits them |

Each page has a block between `<!-- SEO:START -->` and `<!-- SEO:END -->`. It is
plain HTML, so crawlers see it without running JavaScript.

To change a title or description:

1. Edit `lib/seo/config.js`.
2. Run `npm run seo:print -- about` and paste the result over the block in
   `about.html`.
3. Run `npm run seo:check`.

`seo:check` also covers unique titles, heading order, image alt text and files,
internal links and their `#anchors`, the sitemap and robots.txt.

## Modified files

| File | Change |
|---|---|
| `index.html`, `about.html`, `events.html`, `culture.html`, `carifest.html`, `news.html`, `bylaws.html`, `policy.html` | SEO block, h1, clean links, small logo; copy, contextual links and images where listed below |
| `404.html` | Clean links, small logo |
| `js/script.js` | One line: homepage event cards link to `/events?event=...` |
| `js/news-data.js` | Clean links inside stories |
| `js/events-data.js` | Flyer file name corrected |
| `sitemap.xml` | `lastmod` dates |
| `package.json` | `seo:check` and `seo:print` scripts; no new dependencies |
| `webpack.config.dev.js` | Local server resolves `/about` to `about.html` |
| `.vercelignore` (new) | Keeps internal files off the public site |
| `.impeccable/config.json` | Ignores a false positive in `scripts/seo-check.js` |
| `lib/seo/`, `scripts/`, `docs/seo/` | New |

`api/`, `apps-script/` and `css/style.css` were not changed. `vercel.json`,
`assets/news-hero.jpg` and the event structured data in `js/script.js` show as
modified in git because of earlier uncommitted work.

**About `.vercelignore`:** when it exists, the Vercel CLI uses it instead of
`.gitignore`. It therefore repeats the `.env` lines. Do not remove them.

## Headings

| Page | Before | After |
|---|---|---|
| Home | Rooted in Guyana. Growing in Calgary. | Guyanese community in Calgary. |
| About | Keeping Guyanese heritage alive in Calgary. | Calgary's Guyanese association, keeping our heritage alive. |
| Events | Gather. Celebrate. Connect. | Guyanese and Caribbean events in Calgary. |
| Culture | A heritage rich in rhythm, flavour, and tradition. | Guyanese culture, rich in rhythm, flavour, and tradition. |
| Carifest | Carifest | Carifest Calgary |
| News | Stories from our community. | News and stories from Calgary's Guyanese community. |
| By-laws | By-laws | GCCA Calgary By-laws |
| Policy | Cancellation & Refund Policy | Event Cancellation & Refund Policy |

The Home and Events slogans now open the paragraph under the heading. Three h2s
also changed: "Experience Guyanese Culture", "Guyanese food, music, festivals and
folklore." and "A look into Carifest Calgary."

## Images

New WebP files with descriptive names were added beside the originals. The
originals stay because social cards, the gallery and older links use them.

| Use | New file | Size |
|---|---|---|
| Logo | `assets/gcca-calgary-logo.webp` | 157 KB to 11 KB |
| Carifest hero | `assets/carifest/gcca-carifest-calgary-band-downtown.webp` | 625 KB to 533 KB (224 KB at 1280px) |
| News hero | `assets/gcca-calgary-community-gathering.webp` | 513 KB to 351 KB (184 KB) |
| About hero | `assets/guyanese-celebrations-collage.webp` | 318 KB to 244 KB (133 KB) |
| Culture hero | `assets/guyana-six-peoples-traditional-dress.webp` | 281 KB to 178 KB (101 KB) |
| Kaieteur banner | `assets/kaieteur-falls-guyana.webp` | 512 KB to 246 KB |

The four heroes use `srcset`, so most phones download the 1280px version.

## Structured data

- Home: NGO (the organization) and WebSite.
- Other pages: BreadcrumbList, using the labels in the site navigation. There is
  no visible breadcrumb trail, because adding one would change the design.
- Events: the existing Event data, still added by JavaScript.

Organization facts come from the About page, the footer and the previous
structured data. Nothing new was added.
