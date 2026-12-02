# Deployment

Nothing has been deployed. Do a preview first, then production.

## 1. Accounts

- **Neon:** create a PostgreSQL database. Use a separate branch or database for previews.
- **Cloudinary:** create an account for images.

Both should belong to GCCA, not to a developer.

## 2. Environment variables (Vercel → Settings → Environment Variables)

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon's **pooled** connection string |
| `SESSION_SECRET` | `openssl rand -hex 32`; different for preview and production |
| `ADMIN_URL` | `https://gccacalgary.com` (the preview address on previews) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | From Cloudinary |

The Square and forms variables stay as they are; see `DEPLOY.md`.

In Vercel's project settings, make sure nothing overrides the build command or output directory in `vercel.json`.

## 3. Database, before the first deployment

On a computer, with `DATABASE_URL` and `ADMIN_URL` set to the target's values:

```
npm ci
npm run db:migrate
npm run db:import
npm run admin:create -- person@example.com "Full Name"
```

Open the printed link once the site is up, within 24 hours. Run the last command again if it expires.

Running the new code without a database breaks `/events`, `/news` and paid checkout, so this step comes first.

## 4. Preview checks

- [ ] `/`, `/events`, an event page, `/news`, a story and `/sitemap.xml` load
- [ ] `/about` loads, `/events.html` redirects, and a made-up address such as `/nothing-here` shows the 404 page **with status 404**
- [ ] `/.env`, `/server/app.js` and `/views/home.ejs` are 404
- [ ] Sign in, upload an image (first real use of Cloudinary), publish and unpublish a test article
- [ ] A free registration reaches the sheet; a Square **sandbox** payment shows the right total and turns the row Paid
- [ ] One event page passes Google's Rich Results Test

## 5. Afterwards

- Submit `https://gccacalgary.com/sitemap.xml` in Search Console.
- Check that Neon's backup and restore window suits GCCA.

**Going back:** redeploy the previous version in Vercel. It does not use the database, so it returns
to the events and stories in its own files. Dashboard changes stay in the database.

## Working locally

Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `SESSION_SECRET`. Run the commands in step 3,
then `npm start`. Without Cloudinary, uploads go to `./uploads`; production refuses to do that.
