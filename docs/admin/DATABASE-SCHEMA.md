# Database

PostgreSQL. The full definition, with comments, is `database/migrations/001_init.sql`.

| Table | Holds |
|---|---|
| `admins` | Accounts, role, password hash, one-time link hash, session version |
| `admin_sessions` | Signed-in sessions |
| `login_attempts` | Recent sign-in attempts, for rate limiting |
| `media` | Images: addresses, size, alt text, caption. `provider` is `cloudinary`, `local` (development) or `static` (ships with the site) |
| `events`, `event_media` | Events, with their gallery and flyers |
| `articles`, `article_tags`, `tags` | News and blog |
| `categories` | For events and articles. A new name typed in a form is added |
| `redirects` | Old address → new address |
| `settings` | Home page events, stories per page, contact email |
| `activity_log` | Who did what, and when |
| `schema_migrations` | Which migrations have run |

- `status` (draft, published, archived) is separate from an event's `lifecycle` (scheduled, cancelled).
  "Past" is worked out from the dates.
- Times are stored as instants and entered and shown in `America/Edmonton`.
- `adult_price` is in whole dollars. Empty means "to be announced"; 0 means free.
- An image in use cannot be deleted. The database enforces this for covers, galleries, flyers and
  social images; the application also checks text.
- `version` stops two people overwriting each other.

## Commands

```
npm run db:migrate    # apply new migrations; safe to repeat
npm run db:import     # copy in the original 12 events and 9 stories; safe to repeat
```

To change the schema, add `002_something.sql`. Do not edit a migration that has run.
