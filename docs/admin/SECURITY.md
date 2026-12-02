# Security

Sign-in, sessions and roles are in [AUTHENTICATION.md](AUTHENTICATION.md).

| Risk | Protection |
|---|---|
| SQL injection | Values are parameters; sort orders come from fixed lists |
| Script injection | EJS escapes output; rich text is sanitised on the server; data inside `<script>` is escaped |
| Forged requests | Origin check, CSRF token and SameSite cookie |
| Dashboard scripts | `/admin` allows scripts from this site only, none inline, and cannot be framed |
| Bad uploads | 4 MB, 50 megapixels, at least 200 px a side; decoded and re-encoded by Sharp, which drops metadata such as GPS; random names; SVG refused |
| Exposed files | Only `dist-site/` is public, filled from a list |
| Price tampering | Checkout reads prices from the database |
| Leaked errors | Visitors see a general message; details go to the server log |

Secrets are environment variables. `.env` is ignored by Git and by Vercel uploads.

## Known limits

- No two-factor sign-in.
- The public pages keep their inline scripts, so their content policy is light.
- Quill is pinned to 2.0.2, because 2.0.3 has a published advisory (GHSA-v3m3-f69x-jf25). Check it before upgrading.
- sanitize-html runs from the bundled copy in `server/vendor/`. After upgrading it, run `npm run vendor:sanitize` and commit the result; a test fails if the versions differ.
- Anyone who knows an administrator's email can trigger the 15-minute sign-in pause for it.
- The activity log is not pruned.
- No independent security review has been done.
