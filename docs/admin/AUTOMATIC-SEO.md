# Automatic SEO

Each published event and article gets these in the HTML the server sends, with no JavaScript needed:

- Title `[Title] | GCCA Calgary`; description from the short description or excerpt.
- Canonical address, Open Graph and Twitter tags. Uploaded images get a 1200×630 social version;
  images that ship with the site are used as they are.
- Structured data: breadcrumbs, plus `Event`, or `Article`/`BlogPosting`.
- An entry in `/sitemap.xml`, with the date it last changed.

"Search engine settings" on each form overrides the title, description, address and social image,
or hides the page from search engines. The Google preview there is a simulation.

## Addresses

The address comes from the title while an item is an unpublished draft. After publishing, changing the
title leaves it alone. Changing it on purpose creates a 301 from the old one, and chains are
flattened. Two items never share an address; the second gets `-2`.

## Event data that is left out

Members-only events, and those with a tentative, month-only or "as required" date, get no `Event` data, so Google never
shows an uncertain date as firm. Offers are omitted when the price is unannounced or registration is closed.

`Event` data is now on each event's own page and no longer on `/events`, where it used to be
added by JavaScript.

`npm run seo:check` checks the fixed pages. The tests check the generated ones.
