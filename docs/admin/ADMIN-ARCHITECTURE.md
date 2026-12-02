# Architecture

The site is still HTML, CSS, vanilla JavaScript and Node.js. Events and news moved
from two JavaScript files into PostgreSQL, and an Express app renders the pages that use them.

| Address | Served by |
|---|---|
| `/about`, `/culture`, `/carifest`, `/bylaws`, `/policy`, assets | Static files, as before |
| `/`, `/events`, `/events/:slug`, `/news`, `/news/:slug`, `/sitemap.xml` | Express, from the database |
| `/admin/*`, `/api/admin/*` | Express, signed-in people only (except the sign-in and set-password pages) |
| `/api/create-checkout-session`, `/api/square-webhook`, `/api/news` | The existing Vercel functions |

On Vercel, `npm run build` copies a fixed list of public files into `dist-site/`, the
only folder served. Templates, server code and SQL are never in it. Every other
address goes to `api/app.js`. Locally, `server.js` does both jobs on one port.

## Folders

- `server/app.js`: the Express app. `server/routes/`: addresses. `server/services/`: the work and the SQL.
- `server/middleware/auth.js`: sessions, CSRF, permissions. `server/permissions.js`: the roles.
- `server/schemas.js`: Zod checks on everything submitted.
- `views/`: EJS templates. `views/admin/` is the dashboard.
- `js/admin.js`, `css/admin.css`: the dashboard in the browser.
- `database/migrations/`: schema. `database/seed/`: the original events and stories.

## Decisions worth knowing

- **`registration_key`.** Each event keeps a fixed key that the registration form, Apps Script and
  checkout use. The public address can change without disturbing registrations.
- **Checkout prices come from the database**, never from the browser.
- **Caching.** Public pages are cached for 30 seconds, and may be served stale for up to 30 more
  while they refresh. Allow about a minute for a change to show.
- **If the database is down,** the home page still works without events and stories; `/events` and
  `/news` show an error page.
- **Webpack** is no longer used by `npm start` or `npm run build`. Its config files and
  packages were left in place and can be removed.
