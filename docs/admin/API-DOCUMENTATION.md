# Dashboard API

JSON under `/api/admin`. It serves the dashboard only and is not a public API.

Every request other than GET needs an `Origin` header matching the site and, except for `login`
and `set-password`, an `X-CSRF-Token` header (the value is in each dashboard page's `<meta name="csrf">`).

Errors: `{ "error": "message", "fields": { "title": "message" } }`, with status 400 (invalid),
401 (not signed in), 403 (not allowed), 404, 409 (conflict), 413 or 415 (upload), 429 (too many attempts).

| Method and path | Permission |
|---|---|
| POST `/auth/login` `{email, password}` | none |
| POST `/auth/set-password` `{token, password}` | a valid one-time link |
| POST `/auth/logout`, POST `/auth/password` `{current, password}` | signed in |
| GET, POST `/events` and `/articles` | draft |
| GET, PATCH `/events/:id` and `/articles/:id` | draft (publish, if the item is live) |
| POST `/:kind/:id/publish`, `/unpublish`, `/archive` | publish |
| POST `/events/:id/cancel`, `/reinstate` | publish |
| GET, POST `/media`; PATCH `/media/:id` `{alt, caption}` | upload |
| DELETE `/media/:id` | deleteMedia |
| GET, POST `/users`; PATCH `/users/:id`; POST `/users/:id/reset-link` | users |
| PUT `/settings` `{homeEvents, newsPerPage, contactEmail}` | settings |

Lists accept `search`, `status`, `category`, `sort` and `page`, and return `{items, total, pageSize}`.
Uploads are multipart, with the file in `image`.

A PATCH to an event or article sends the **whole** form. Fields left out return to their defaults.
Include the `version` you loaded; if someone saved in between, the answer is 409.
The accepted fields and limits are in `server/schemas.js`. Dates are `YYYY-MM-DDTHH:MM`, Calgary time.
