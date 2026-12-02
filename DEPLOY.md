# Handover checklist

The dashboard (database, image storage, first administrator) has its own steps:
see `docs/admin/DEPLOYMENT-GUIDE.md`.

## Two addresses, two jobs — do not merge them

| | |
|---|---|
| **`gccacalgary@gmail.com`** | The public face. This is the address printed on the website — footers, contact page, refund policy, by-laws. Members and the public write here. |
| **`gcca.support.1991@gmail.com`** | The operational account. It owns the three spreadsheets and the Apps Script, receives every form submission alert, and is what automated mail is sent from. |

The website should never be changed to show the support address, and the
scripts should never be pointed back at the public one. If in doubt: anything
a visitor reads is `gccacalgary`; anything a machine sends or stores is
`gcca.support.1991`.

The site is being built and tested on personal accounts, then handed to GCCA
Calgary. **Every value that has to change at that point is listed here.** If a
value is developer-owned, it is in this file.

Work top to bottom on the day of handover. Nothing here is optional — a missed
row means submissions land in the wrong inbox, or money lands in the wrong
account.

---

## 1. The forms spreadsheets

There are **three**, plus the Apps Script project that writes to them.

| What | Now | At handover |
|---|---|---|
| `GCCA — Membership` owner | `dardax86@gmail.com` | `gccacalgary@gmail.com` |
| `GCCA — Event registrations` owner | `dardax86@gmail.com` | `gccacalgary@gmail.com` |
| `GCCA — Inquiries` owner | `dardax86@gmail.com` | `gccacalgary@gmail.com` |
| `SPREADSHEETS` ids in `apps-script/Code.gs` | dev spreadsheet ids | unchanged, *if* ownership is transferred rather than the sheets recreated |
| `TREASURER_EMAIL` in `apps-script/Code.gs` | `gcca.support.1991@gmail.com` | confirm this is the address the treasurer actually reads |
| `SHEET_ENDPOINT` in `js/script.js` | dev deployment `/exec` URL | the GCCA deployment `/exec` URL |

**Transfer ownership rather than recreating.** A transferred spreadsheet keeps
its ID, so the script keeps working and no data is lost. Recreating them means
new IDs, re-pasting all three, and orphaning every registration taken so far.

File → Share → the person's name → **Transfer ownership**, on each of the three.

Then re-deploy the script from the GCCA account, which produces a **new `/exec`
URL** — that is why `SHEET_ENDPOINT` also changes.

- [ ] All three spreadsheets transferred to `gccacalgary@gmail.com`
- [ ] Lorlene given **edit** access to each, not view
- [ ] `TREASURER_EMAIL` changed and a **new version** deployed
- [ ] `SHEET_ENDPOINT` updated in `js/script.js`
- [ ] `SITE_URL` in `apps-script/Reminders.gs` set to the live domain —
      it is the "renew now" link in every reminder email
- [ ] `installRenewalTrigger` re-run **from the GCCA account**. Triggers belong
      to whoever created them, so the dev account's trigger stops working once
      ownership moves, and reminders would silently never send
- [ ] `testAlerts` run from the GCCA account — email arrives at the treasurer
- [ ] A real registration submitted end to end and the tab checked
- [ ] One event tab printed, to confirm it works as a guest list

---

## 2. Square

| What | Now | At handover |
|---|---|---|
| Square account | developer sandbox | GCCA's live Square account |
| `SQUARE_ACCESS_TOKEN` | sandbox token | **production** token |
| `SQUARE_LOCATION_ID` | sandbox location | GCCA's location |
| `SQUARE_ENVIRONMENT` | `sandbox` | `production` |
| `SITE_URL` | preview URL | `https://gccacalgary.com` |

**Keys are set in the Vercel dashboard by GCCA, not pasted into any file and not
sent over email or chat.** Vercel → Project → Settings → Environment Variables.
Anything committed to the repo is public the moment the repo is.

- [ ] GCCA Square account created under `gccacalgary@gmail.com`
- [ ] Production keys entered in Vercel by GCCA
- [ ] `SQUARE_ENVIRONMENT` flipped to `production`
- [ ] Sandbox keys deleted from any local `.env`
- [ ] **One real payment of a few dollars, refunded afterwards** — the only way
      to prove money actually reaches their account

### Payment confirmation webhook

A registration is saved to the sheet *before* the person is sent to Square, so
an abandoned checkout still leaves a row. Those rows now say **Awaiting
payment**, and `api/square-webhook.js` flips them to **Paid** when Square
reports the money arrived. Without this webhook every row stays "Awaiting
payment" forever.

1. Square Developer dashboard → the GCCA application → **Webhooks →
   Subscriptions → Add subscription**. URL:
   `https://gccacalgary.com/api/square-webhook` (or the current site URL).
   Events: **`payment.created`** and **`payment.updated`**. Do this separately
   for sandbox and production — they are different subscriptions with
   different keys.
2. Copy the subscription's **Signature key**.
3. Pick a long random string for the shared secret (`openssl rand -hex 32`).
4. In Vercel, add:

| Variable | Value |
|---|---|
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | the signature key from step 2 |
| `SQUARE_WEBHOOK_URL` | the URL from step 1, **exactly** as entered there |
| `FORMS_ENDPOINT` | the Apps Script `/exec` URL (`SHEET_ENDPOINT` in `js/script.js`) |
| `FORMS_PAYMENT_SECRET` | the string from step 3 |

5. Apps Script → **Project Settings → Script Properties → Add**:
   `PAYMENT_SECRET` = the same string from step 3.
6. Paste in the new `Code.gs` and **Deploy → Manage deployments → New version**.
   Opening the `/exec` URL should show version `2026-10-08a`.
7. Use **Send test event** in the Square dashboard — the Vercel function log
   should show it arrive (a test event has no matching row, which is fine).

- [ ] Webhook subscription created (sandbox now, production at handover)
- [ ] Four Vercel variables set, `PAYMENT_SECRET` set in Apps Script
- [ ] A sandbox payment made end to end and the row turned **Paid**

---

## 3. Domain and email

| What | Now | At handover |
|---|---|---|
| Address | Vercel preview URL | `gccacalgary.com` |
| Contact address on the site | `gccacalgary@gmail.com` | unchanged, or `info@gccacalgary.com` if M365 lands |

The site currently shows `gccacalgary@gmail.com` in the footer of every page, on
the policy page, on the by-laws page and in the membership section. If they move
to Microsoft 365 addresses, all of those change together.

- [ ] `gccacalgary.com` registered and pointed at Vercel
- [ ] `SITE_URL` environment variable updated
- [ ] Redirect from the Vercel URL to the domain
- [ ] Email addresses across the site updated if M365 has landed
- [ ] Share previews checked once live — paste a page URL into Facebook's
      Sharing Debugger. `og:image`, `og:url` and `sitemap.xml` are already
      written against `https://gccacalgary.com`, so they only start resolving
      when the domain does. **If a different domain is ever chosen, all six
      pages plus `sitemap.xml` and `robots.txt` need updating.**

---

## 4. Content still owed by GCCA

Not technical, but the site is not finished without them.

### News stories — needs GCCA's sign-off before launch

The nine stories now in the dashboard (News & Blog) were drafted here, not written by the
association. Most are built from facts already on the site — the event dates
and venues come from the events list, the volunteer areas from the
membership form, and the Carifest piece from the festival's own published
programme and the Calgary Herald's coverage.

But they carry publication dates and are written in GCCA's voice, so the
executives need to read them and confirm each one before the site goes public.
Anything they do not want can be archived in the dashboard; the page adjusts.

Two specifics worth checking with them:

- **The Carifest parade location.** The event page says Cowboys Park.
  carifestcalgary.com lists the parade along **Stephen Avenue**, with Carnival
  in D Park at Cowboys Park. If members are being sent to the wrong place that
  matters more than the website does.
- **Any dated claim about an event that has already happened** — whether it
  actually went the way the story says.

- [ ] Executives have read and approved all nine stories
- [ ] Carifest parade location confirmed against the festival's own listing

- [x] ~~Membership terms wording~~ — received, on the membership form
- [x] ~~Volunteer options list~~ — received, on the membership form
- [x] ~~Contact consent line~~ — received
- [ ] Event photos, replacing the labelled placeholders (11 events)
- [ ] Culture detail images (3)
- [ ] Founding members' names and milestone dates for the About page
- [ ] Executive headshots — most are still initials
- [ ] A GCCA favicon — the current one is the starter template's
- [ ] Confirmation of the refund tiers (see below)
- [ ] Whether the **event registration** form needs its own terms block.
      Everything received so far is membership-specific.

---

## 5. Decisions taken on GCCA's behalf

Assumptions made to keep the build moving. Each is a one-line change. Confirm
them before go-live.

| Decision | Status | Where to change it |
|---|---|---|
| Meal charge, **$5 per person**, adults and children 2 and over | **Confirmed** by Lorlene | `mealCount` in `js/script.js` |
| Renewal reminders on **1 Apr, 23 Apr, 24 May** | **Confirmed** by Lorlene | reminder script |
| Meal at Special General Meeting | Assumed offered, as at the other meetings | Dashboard → the event → Meals, ages and children's gifts |
| Special-tier events | Assumed: Carifest, Taste of Guyana, Christmas Party, Independence Gala | Dashboard → the event → Special event |
| Stampede Golf & BBQ | Assumed standard tier, despite being catered | same |
| Volunteer Appreciation Dinner | Assumed standard tier | same |
| By-laws Article 4(e) | Original text kept, 2013 amendment noted beside it | `bylaws.html` |

---

## 6. Last look before announcing

- [ ] Every form submitted once on the live site, rows checked in the sheet
- [ ] Alert emails arriving at the treasurer, not at a developer address
- [ ] A real payment taken and refunded
- [ ] No developer email address anywhere — search the repo for `dardax86`
- [ ] Sheet shared with Lorlene
