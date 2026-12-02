-- GCCA CMS: initial schema. Run with `npm run db:migrate`, never by hand.

CREATE TABLE admins (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email           text NOT NULL,
    name            text NOT NULL,
    role            text NOT NULL CHECK (role IN ('super', 'content', 'editor')),
    password_hash   text,                           -- null until the set-password link is used
    active          boolean NOT NULL DEFAULT true,
    session_version integer NOT NULL DEFAULT 1,     -- raised to sign the person out everywhere
    reset_hash      text,                           -- SHA-256 of the one-time link's token
    reset_expires   timestamptz,
    last_login_at   timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admins_email_key ON admins (lower(email));
CREATE UNIQUE INDEX admins_reset_key ON admins (reset_hash) WHERE reset_hash IS NOT NULL;

-- Layout expected by connect-pg-simple.
CREATE TABLE admin_sessions (
    sid    varchar NOT NULL PRIMARY KEY,
    sess   json NOT NULL,
    expire timestamp(6) NOT NULL
);
CREATE INDEX admin_sessions_expire_idx ON admin_sessions (expire);

CREATE TABLE login_attempts (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    scope      text NOT NULL,                       -- 'ip:…' or 'email:…'
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_scope_idx ON login_attempts (scope, created_at);

CREATE TABLE media (
    id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider   text NOT NULL CHECK (provider IN ('cloudinary', 'local', 'static')),
    storage_key text,                               -- null for files that ship with the site
    url        text NOT NULL UNIQUE,
    card_url   text NOT NULL,
    social_url text NOT NULL,
    width      integer NOT NULL CHECK (width > 0),
    height     integer NOT NULL CHECK (height > 0),
    social_width  integer NOT NULL DEFAULT 1200,
    social_height integer NOT NULL DEFAULT 630,
    bytes      integer NOT NULL DEFAULT 0,
    filename   text NOT NULL,
    alt        text NOT NULL DEFAULT '',
    caption    text NOT NULL DEFAULT '',
    created_by integer REFERENCES admins (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
    id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('event', 'article')),
    name text NOT NULL
);
CREATE UNIQUE INDEX categories_name_key ON categories (kind, lower(name));

CREATE TABLE tags (
    id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL
);
CREATE UNIQUE INDEX tags_name_key ON tags (lower(name));

CREATE TABLE events (
    id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title             text NOT NULL,
    slug              text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    -- What the registration form, the Apps Script and checkout know the event by.
    -- Fixed at creation, so changing the URL never disturbs registrations.
    registration_key  text NOT NULL UNIQUE,
    short_description text NOT NULL DEFAULT '',
    description_html  text NOT NULL DEFAULT '',
    recap_html        text NOT NULL DEFAULT '',
    category_id       integer REFERENCES categories (id) ON DELETE SET NULL,
    image_id          integer REFERENCES media (id) ON DELETE RESTRICT,
    social_image_id   integer REFERENCES media (id) ON DELETE RESTRICT,
    image_alt         text NOT NULL DEFAULT '',

    starts_at         timestamptz,
    ends_at           timestamptz,
    time_tbd          boolean NOT NULL DEFAULT false,  -- the day is known, the hour is not
    time_note         text NOT NULL DEFAULT '',        -- "Dinner 4:00pm · Dance 7:30pm"
    date_tbd          boolean NOT NULL DEFAULT false,  -- only the month is known
    tentative         boolean NOT NULL DEFAULT false,
    on_call           boolean NOT NULL DEFAULT false,  -- no date; registration form only

    venue             text NOT NULL DEFAULT '',
    address           text NOT NULL DEFAULT '',
    contact           text NOT NULL DEFAULT '',

    adult_price       integer CHECK (adult_price >= 0),  -- whole dollars; null = not announced
    youth_price       integer CHECK (youth_price >= 0),
    meal_price        integer CHECK (meal_price > 0),
    free_under        integer CHECK (free_under BETWEEN 2 AND 18),
    adult_ages        text NOT NULL DEFAULT '',
    youth_ages        text NOT NULL DEFAULT '',
    members_only      boolean NOT NULL DEFAULT false,
    special           boolean NOT NULL DEFAULT false,
    child_gifts       boolean NOT NULL DEFAULT false,
    capacity          integer CHECK (capacity > 0),
    registration_url  text NOT NULL DEFAULT '',
    registration_deadline timestamptz,

    schedule          jsonb NOT NULL DEFAULT '[]',
    faqs              jsonb NOT NULL DEFAULT '[]',

    status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    lifecycle         text NOT NULL DEFAULT 'scheduled' CHECK (lifecycle IN ('scheduled', 'cancelled')),
    seo_title         text NOT NULL DEFAULT '',
    seo_description   text NOT NULL DEFAULT '',
    noindex           boolean NOT NULL DEFAULT false,
    version           integer NOT NULL DEFAULT 1,      -- stops two people overwriting each other
    created_by        integer REFERENCES admins (id) ON DELETE SET NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    published_at      timestamptz,

    CHECK (ends_at IS NULL OR ends_at >= starts_at),
    CHECK (status <> 'published' OR on_call OR starts_at IS NOT NULL)
);
CREATE INDEX events_public_idx ON events (status, starts_at);

CREATE TABLE event_media (
    event_id integer NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    media_id integer NOT NULL REFERENCES media (id) ON DELETE RESTRICT,
    kind     text NOT NULL CHECK (kind IN ('gallery', 'flyer')),
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (event_id, media_id, kind)
);
CREATE INDEX event_media_media_idx ON event_media (media_id);

CREATE TABLE articles (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title           text NOT NULL,
    slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    excerpt         text NOT NULL DEFAULT '',
    content_html    text NOT NULL DEFAULT '',
    image_id        integer REFERENCES media (id) ON DELETE RESTRICT,
    social_image_id integer REFERENCES media (id) ON DELETE RESTRICT,
    image_alt       text NOT NULL DEFAULT '',
    author          text NOT NULL DEFAULT '',
    category_id     integer REFERENCES categories (id) ON DELETE SET NULL,
    placement       text NOT NULL DEFAULT 'normal' CHECK (placement IN ('normal', 'featured', 'secondary')),
    status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    seo_title       text NOT NULL DEFAULT '',
    seo_description text NOT NULL DEFAULT '',
    noindex         boolean NOT NULL DEFAULT false,
    version         integer NOT NULL DEFAULT 1,
    created_by      integer REFERENCES admins (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    published_at    timestamptz,                    -- shown on the article; a future time schedules it
    first_published_at timestamptz,                 -- once set, the URL is kept when the title changes
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX articles_public_idx ON articles (status, published_at DESC);

CREATE TABLE article_tags (
    article_id integer NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    tag_id     integer NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (article_id, tag_id)
);

CREATE TABLE redirects (
    from_path  text PRIMARY KEY,
    to_path    text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (from_path <> to_path)
);

CREATE TABLE settings (
    key   text PRIMARY KEY,
    value jsonb NOT NULL
);

CREATE TABLE activity_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id    integer REFERENCES admins (id) ON DELETE SET NULL,
    admin_name  text NOT NULL DEFAULT '',
    action      text NOT NULL,
    entity_type text NOT NULL,
    entity_id   integer,
    summary     text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_recent_idx ON activity_log (created_at DESC);

INSERT INTO categories (kind, name) VALUES
    ('event', 'Celebration'), ('event', 'Family'), ('event', 'Festival'),
    ('event', 'Food'), ('event', 'Meeting'), ('event', 'Sports'),
    ('article', 'Events'), ('article', 'Community'), ('article', 'Culture'), ('article', 'Governance'),
    ('article', 'Announcement'), ('article', 'News'), ('article', 'Blog'), ('article', 'Event recap');

INSERT INTO settings (key, value) VALUES
    ('homeEvents', '3'), ('newsPerPage', '9'), ('contactEmail', '"gccacalgary@gmail.com"');
