# Test results

Run on 2 December 2026, on a Mac with Node 26.8.2 and PostgreSQL 16, against a throwaway database.

| Check | Result |
|---|---|
| `npm test` (Supertest) | 22 of 22 passed |
| `npm run test:browser` (Playwright, Chromium) | 5 of 5 passed |
| `npm run seo:check` | Passed: 9 pages, 8 fixed sitemap addresses |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm run build` | Succeeded; no templates, server code or `.env` in the output |
| `vercel build`, local, on a copy | Succeeded. An earlier build of the same function was run on its own and served 8 of 8 addresses correctly |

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

## Not tested

- Neon, Cloudinary and a real Vercel deployment, including how it handles unknown addresses.
- A real Square payment or webhook, and a real Google Sheets submission.
- Safari, Firefox, physical phones and screen readers.
- Session expiry times (2 and 12 hours).
- Load, and Google's Rich Results Test.
