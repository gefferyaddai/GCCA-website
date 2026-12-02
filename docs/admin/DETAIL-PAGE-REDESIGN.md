# Event and article pages

Templates: `views/events/detail.ejs`, `views/news/detail.ejs`, and the partials `cover`, `toc`, `share`
and `join-band`. Styles: the `.cms-*`, `.event-*` and `.article-*` rules in `css/style.css`.
Behaviour: `initDetailPage()` in `js/script.js`; the pages read in full without it.

## Events

- Details and the button are beside the text, and stay in view, from 1000 px. Below that they come right after the title.
- A missing date, time, place or price reads "To be confirmed", never free.
- Past: "This event has ended", no registration. Cancelled: a notice with the refund policy and contact.
- On phones a register bar appears once the main button has scrolled away, and leaves at the footer or when seats run out.
- A past event whose text was last saved before it took place says so, to visitors and in the dashboard.
- "Read more" lists articles that link to the event.

## Articles

- Contents list when there are three or more headings (four for events): open beside the text, closed on phones.
- Reading time is the word count at 200 a minute, rounded up.
- "Updated" appears only if the article was changed on a later day than it was published.
- "Events in this story" lists the events linked in the text, with their current dates and status.
- Share from device, copy link (both use the canonical address) and the existing share links.

## Search engines

Members-only events no longer send `Event` data, since the public cannot attend. An unconfirmed venue is given as "Calgary".

## Measured, 2 December 2026, locally in Chromium

Pages: Family Christmas Party, Taste of Guyana and the season guide, at 1280 px unless stated.

| Check | Result |
|---|---|
| Sideways scrolling, every page in the sitemap's events and news, at 360, 390, 768, 1024, 1440 px | None |
| Text contrast in the main content, computed from CSS colours | None below 4.5:1 (3:1 for large text) |
| Skipped heading levels, images without alt, unnamed links or buttons, duplicate ids | 0 |
| Body text | 18 px, line height 1.75, 68–69 characters a line at 1440 px |
| Keyboard | Contents opens with Enter; the flyer viewer closes with Escape |
| Raw HTML | One H1, full text, canonical and structured data; a missing address returns 404 |

**Not done:** Lighthouse, before or after, so there are no scores. Also no screen reader, Safari, Firefox or real phone.

Screenshots of an upcoming event, a past event and an article are in `docs/seo/review/`.
Two pale labels on the shared cards were darkened on these pages only; other pages still have them.

## Rolling back

No database change is involved. Restore the old text first if it was applied (`docs/seo/CONTENT-UPDATE.md`),
then redeploy the earlier version.
