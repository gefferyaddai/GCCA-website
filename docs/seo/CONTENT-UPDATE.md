# Long-form content update

Puts the text of `docs/seo/events.md` (11) and `docs/seo/news.md` (9) into the records that already
exist, matched by address. **It has not been applied to the live database.**

## What changes

- Events: short description, full description, search title, search description. The event's name stays.
- Articles: title, excerpt, text, search title, search description.
- Nothing else: not addresses, dates, prices, places, seats, registration, pictures, status or authors.
  A test compares every column before and after.

Records are never added. One edited in the dashboard is skipped and reported as "needs review".
No database migration is needed.

## Result for each record

`review/DRY-RUN.md` is a read-only comparison with the live database on 2 December 2026:
all 20 matched, 0 need review, 0 unmatched. All 20 were updated in the local test database only.
`special-general-meeting` is live but has no draft, so it stays as it is.

## Differences from the drafts

1. `scripts/content-edits.js` lists every wording change. The drafts for coming events repeated dates, prices
   and venues that the same page shows from the database. Those now point to the event details.
2. Links to `/` became `/#membership`: all of them are about membership.
3. Straight apostrophes became curly ones. Headings moved up one level, under the page title.

News articles keep the dates they state. "Events in this story" below each one shows the current ones.

## Applying it, after approval

Deploy the code first: the old site strips tables from text.

```
npm run content:check                                 # read-only
npm run content:apply -- --host=<host it printed>     # all or nothing
npm run content:apply -- --host=<host> --only=carifest,agm-election
```

The old text is saved in `backups/` (not in git) before anything is written. To put it back:

```
npm run content:restore -- --host=<host> --file=backups/<file>.json
```

Restoring skips anything edited in the dashboard since. Restore the text before rolling back the code.
Pages are cached for up to a minute.

## For GCCA to check before applying

- The season guide says the original announcement listed eight dates. The original had seven, without the February meeting.
- The live AGM record has a $5 meal; the AGM draft does not mention it. The page still shows it in the details.
- The anniversary article refers to original text that it replaces.
- The season guide's table is headed "Status as of December 2, 2026" and will age.
- Three outside links did not answer an automated check and need opening by hand: `travelguyana.gy/story/cuisine/` and two `canada.ca` pages.
- `README.md` and `manifest.json`, named in the brief, were not in `docs/seo`. The word counts inside the two files were used.
