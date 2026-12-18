/* ==========================================================================
   GCCA Calgary — form endpoint
   --------------------------------------------------------------------------
   One Apps Script web app behind every form on the site, writing into THREE
   separate spreadsheets so each one has a single job:

     1. Membership   — who has joined, what they owe, what they have paid
     2. Events       — one tab per event, printable as the guest list
     3. Inquiries    — contact messages and newsletter signups

   Keeping them apart means the treasurer can share the membership sheet
   without exposing everyone's contact messages, and the door team can print
   an event tab without seeing membership finances.

   SETUP: see README.md in this folder. Short version —
     1. Create the three spreadsheets, paste their IDs below.
     2. Run setup() once from the editor.
     3. Deploy > Manage deployments > New version (keeps the same URL).

   BEFORE GO-LIVE: change TREASURER_EMAIL and hand over the spreadsheets.
   See DEPLOY.md in the repo root.
   ========================================================================== */

/* --------------------------------------------------------------------------
   The three spreadsheets.

   Paste either the whole address bar or just the id — both work:

     https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKv…/edit#gid=0
     1BxiMVs0XRA5nFMdKv…

   -------------------------------------------------------------------------- */
/* Owned by gcca.support.1991@gmail.com — the operational account. Not the
   public gccacalgary address; see DEPLOY.md for why those stay separate. */
const SPREADSHEETS = {
    membership: '1wGVkFM_JKMhyKKY8HhTkIzWfAFRZ4iHrra4ciQR05l0',   // GCCA — Membership
    events:     '1of0F_Mf4MDc1rsoOg7HEK2T8T4wKwmuluUpuE67aYN0',   // GCCA — Event registrations
    inquiries:  '1mFBnf2Gls6wvlFGqMkdea9c2PdiOGsIgaXNVP0fbzmc'    // GCCA — Inquiries
};

/* Bumped whenever the columns or the routing change. Returned by doGet, so
   opening the /exec URL shows which version is actually deployed — editing the
   file changes nothing until "New version" is pushed, and this is the only way
   to tell the two apart from outside. */
const VERSION = '2026-12-17a';

/* Events with limited seating come from the site: fill in **Seats** on the
   event in the dashboard and this script picks it up within a few minutes, no
   redeploy. The site answers with each event's registration key, its seat
   limit, and `tab`, the event's tab in the events spreadsheet. The seats taken
   are added up from that tab's Adults and Children columns, so a row added by
   hand takes seats, and deleting a row or lowering its numbers gives them back. */
const SEAT_LIMITS_URL = 'https://gccacalgary.com/api/seat-limits';

/* How long, in seconds, the list from the site is reused before asking again. */
const SEAT_LIMITS_CACHE_SECONDS = 300;

/* Overrides, by registration key, and only for when the site's answer is wrong:
   say a tab was renamed by hand, or the event's title changed after people had
   registered (the tab name comes from the title, so the count would restart on
   a new tab). An entry here wins over the site. Normally empty. Changing it
   needs a new deployment. */
const SEAT_LIMITS = {
    // 'some-event': { seats: 60, tab: 'Some Event 2027' }
};

/* The same largest party the form allows, so a hand-made request cannot book
   every remaining seat in one go. */
const MAX_PER_BAND = 20;

/* How long, in seconds, the public seat count may be reused before the sheet is
   read again. Every registration clears it, so this only delays hand edits. */
const SEATS_CACHE_SECONDS = 20;

/* Who gets told when money is owed. Used for every alert this project sends:
   new registrations and membership applications here, and in Reminders.gs the
   reply-to on renewal emails, the "could not send" warning, and the address
   members are told to write to if a reminder reaches them in error.

   NOTE: this is who receives. Mail is SENT by whoever owns the script, so the
   from-address only changes when the project itself moves accounts. */
const TREASURER_EMAIL = 'gcca.support.1991@gmail.com';

/* --------------------------------------------------------------------------
   Column layouts. Each is [heading, source], where source is a key from the
   posted payload, a function, or null for a column left blank on purpose so a
   human can fill it in.
   -------------------------------------------------------------------------- */

/* A row with a Square order is written BEFORE the person reaches the payment
   page, so at that moment nothing has been paid. Saying so stops an abandoned
   checkout looking like a sale. The Square webhook (api/square-webhook.js)
   overwrites this with "Paid" once the money actually lands. Cash and cheque
   rows stay blank for the treasurer, as before. */
const AWAITING = 'Awaiting payment';
const PAID = 'Paid';

function awaitingStatus(d) {
    return d.squareOrder ? AWAITING : '';
}

/* EVENTS — column order matters here. The first nine are what the door team
   needs, so printing the first page of a tab gives a working guest list:
   who is coming, how many, whether they have paid, and a box to tick when
   they walk in. Everything else trails behind it. */
const EVENT_COLUMNS = [
    ['Arrived',         null],
    ['Name',            'name'],
    ['Adults',          'adults'],
    ['Children',        'youth'],
    ['Meals',           'meals'],
    ['Total owing',     'total'],
    ['Payment status',  awaitingStatus],
    ['Payment method',  null],
    ['Paid on',         null],
    /* Square's reference for the order, so a payment in the Square dashboard
       can be matched to the person who made it. Blank for cash and cheque. */
    ['Square order',    'squareOrder'],
    ['Processing fee',  'processingFee'],
    ['Notes',           'notes'],
    ['Email',           'email'],
    ['Phone',           'phone'],
    ['Volunteering',    (d) => [].concat(d.volunteer || []).join(', ')],
    ['Registered on',   (d) => new Date()],
    ['Refund tier',     'refundTier'],
    ['Photo consent',   (d) => d.photoConsent === 'yes' ? 'Yes' : 'No'],
    ['Policy accepted', (d) => d.acceptsPolicy === 'yes' ? 'Yes' : 'No'],
    ['Signature',       'signature'],
    ['Signed at',       'signedAt'],
    ['Office notes',    null]
];

/* Events where every child gets a gift, by the slug in js/events-data.js (the
   event also needs `childGifts: true` there). Their tabs get one more column:
   each child's name and whether they are a boy or a girl, as the form sent it.
   It goes on the end so a tab made before this column existed is extended in
   place rather than refused — see sheetFor. */
const GIFT_EVENTS = ['family-christmas-party'];

const GIFT_EVENT_COLUMNS = EVENT_COLUMNS.concat([
    ['Gift list',       'giftList']
]);

function eventColumnsFor(data) {
    return GIFT_EVENTS.indexOf(data.eventSlug) >= 0 ? GIFT_EVENT_COLUMNS : EVENT_COLUMNS;
}

/* MEMBERSHIP — one tab, not one per year. Renewals are the whole point of this
   sheet, and "who has not renewed yet" is impossible to see if last year's
   members are on a different tab. */
const MEMBER_COLUMNS = [
    ['Name',            'name'],
    ['Category',        'categoryLabel'],
    ['Membership year', 'membershipYear'],
    ['Fee',             'fee'],
    ['Payment status',  awaitingStatus],
    ['Payment method',  null],
    ['Paid on',         null],
    /* Square's reference for the order, so a payment in the Square dashboard
       can be matched to the member. Blank for cash and cheque. */
    ['Square order',    'squareOrder'],
    ['Processing fee',  'processingFee'],
    ['Email',           'email'],
    ['Phone',           'phone'],
    ['Household',       'household'],
    /* Ticking a volunteer box is itself permission to be contacted about it,
       which is what the consent line above the boxes says. */
    ['Volunteering for', (d) => [].concat(d.volunteer || []).join(', ')],
    ['Applied on',      (d) => new Date()],
    ['Terms accepted',  (d) => d.acceptsTerms === 'yes' ? 'Yes' : 'No'],
    ['Signature',       'signature'],
    ['Signed at',       'signedAt'],
    ['Year starts',     'membershipYearStart'],
    ['Year ends',       'membershipYearEnd'],
    /* Written by the renewal-reminder script in a later stage so nobody is
       chased twice. Do not fill these in by hand. */
    ['Reminder 1 sent', null],
    ['Reminder 2 sent', null],
    ['Reminder 3 sent', null],
    ['Office notes',    null]
];

const CONTACT_COLUMNS = [
    ['Received',   (d) => new Date()],
    ['First name', 'firstName'],
    ['Last name',  'lastName'],
    ['Email',      'email'],
    ['Phone',      'phone'],
    ['Topic',      'topic'],
    ['Message',    'message'],
    ['Subscribed', (d) => d.subscribe === 'yes' ? 'Yes' : 'No'],
    ['From page',  'source'],
    ['Replied',    null]
];

const NEWSLETTER_COLUMNS = [
    ['Received',  (d) => new Date()],
    ['Email',     'email'],
    ['From page', 'source']
];

/* Where each form type goes. `tab` is a fixed name, or a function that works
   one out from the submission — that is how each event gets its own tab.
   `columns` can be a function too, for events that collect something extra. */
const ROUTES = {
    registration: {
        book: 'events',
        tab: (d) => eventTabName(d),
        columns: (d) => eventColumnsFor(d),
        alert: true
    },
    membership: {
        book: 'membership',
        tab: 'Members',
        columns: MEMBER_COLUMNS,
        alert: true
    },
    contact: {
        book: 'inquiries',
        tab: 'Messages',
        columns: CONTACT_COLUMNS,
        alert: false
    },
    newsletter: {
        book: 'inquiries',
        tab: 'Newsletter',
        columns: NEWSLETTER_COLUMNS,
        alert: false
    }
};

/* ==========================================================================
   RUN THIS FIRST — it is the default in the toolbar dropdown on purpose.

   Confirms all three spreadsheets can be opened and builds the fixed tabs.
   Event tabs are not created here; each appears when its first registration
   arrives.

   It ends by throwing a harmless "success" error. That is deliberate: an Apps
   Script log is easy to miss, but the result of a run is not. Seeing
   "SETUP OK" means every id is right.
   ========================================================================== */
function setup() {
    const found = [];

    Object.keys(SPREADSHEETS).forEach(key => {
        const book = bookFor(key);                   // throws if missing or unreachable
        found.push(key + ' → ' + book.getName());
    });

    sheetFor('membership', 'Members', MEMBER_COLUMNS);
    sheetFor('inquiries', 'Messages', CONTACT_COLUMNS);
    sheetFor('inquiries', 'Newsletter', NEWSLETTER_COLUMNS);

    const summary = 'SETUP OK — connected to:\n  ' + found.join('\n  ')
        + '\n\nTabs created. Event tabs appear as registrations arrive.'
        + '\nThis message is not a failure. Setup worked. Now redeploy:'
        + '\nDeploy > Manage deployments > pencil > Version: New version.';

    console.log(summary);
    throw new Error(summary);     // shown on screen, where the log is not
}

/* Sends one of each alert to TREASURER_EMAIL so you can see what the executive
   will actually receive, without writing anything to a spreadsheet. */
function testAlerts() {
    sendAlert('registration', {
        name: 'Test Person', email: 'test@example.com', phone: '403-555-0134',
        eventName: 'Taste of Guyana', adults: 2, youth: 1, meals: 0,
        total: 75, refundTier: 'special', notes: 'Vegetarian, please.'
    }, 'Taste of Guyana 2026');

    sendAlert('membership', {
        name: 'Test Person', email: 'test@example.com', phone: '403-555-0134',
        categoryLabel: 'Family — $20 / year', fee: 20,
        membershipYear: '1 May 2026 – 30 April 2027', household: 'Two adults, two children'
    }, 'Members');
}

/* Run from the editor after deploying, and whenever a count looks wrong. Lists
   every limited event the script knows about, the tab it counts, and whether
   that tab exists yet. The first run also asks Google for permission to read
   the site, which the live web app needs. Writes nothing. */
function checkSeatLimits() {
    CacheService.getScriptCache().removeAll(['seatLimits', 'seats']);
    const limits = seatLimits();
    const book = bookFor('events');
    const lines = Object.keys(limits).map(slug => {
        const limit = limits[slug];
        const sheet = book.getSheetByName(limit.tab);
        return slug + ': ' + limit.seats + ' seats, tab "' + limit.tab + '" '
            + (sheet ? '— ' + seatsTaken(sheet) + ' taken' : '— NOT FOUND (fine if nobody has registered yet)');
    });
    console.log(lines.length ? lines.join('\n') : 'No events with limited seating.');
}

/* ==========================================================================
   Entry points — these run when the site posts a form, not by hand.
   ========================================================================== */
function doPost(e) {
    /* Two people submitting in the same instant would otherwise race for the
       same row. Thirty seconds is far longer than an append ever takes. */
    const lock = LockService.getScriptLock();
    try {
        lock.waitLock(30000);
    } catch (err) {
        return reply({ ok: false, error: 'Busy, please try again.' });
    }

    try {
        const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
        const type = data.type || 'contact';

        /* Not a form — Square confirming money arrived, relayed by our own
           server. Handled apart because it updates a row rather than adding one. */
        if (type === 'payment') return reply(markPaid(data));

        const route = ROUTES[type];

        if (!route) return reply({ ok: false, error: 'Unknown form type: ' + type });

        const tabName = typeof route.tab === 'function' ? route.tab(data) : route.tab;
        const columns = typeof route.columns === 'function' ? route.columns(data) : route.columns;
        const sheet = sheetFor(route.book, tabName, columns);

        /* Checked here, inside the lock, so two people cannot both be given the
           last seat. */
        const limit = type === 'registration' ? seatLimitFor(data.eventSlug) : null;
        if (limit) {
            const refusal = refuseSeats(limit, sheet, data);
            if (refusal) return reply(refusal);
        }

        sheet.appendRow(columns.map(col => valueFor(col[1], data)));

        if (limit) {
            /* Without the flush the next person's count, once this lock is
               released, may not include this row yet. */
            SpreadsheetApp.flush();
            CacheService.getScriptCache().remove('seats');
        }

        if (route.alert) sendAlert(type, data, tabName);

        return reply({ ok: true });
    } catch (err) {
        console.error('doPost failed:', err);
        return reply({ ok: false, error: String(err) });
    } finally {
        lock.releaseLock();
    }
}

/* A GET is someone checking the deployment is alive and which version of the
   code is really running, or, with ?seats=1, the site asking for seat counts. */
function doGet(e) {
    if (e && e.parameter && e.parameter.seats) {
        return reply({ ok: true, version: VERSION, seats: seatCounts() });
    }
    return reply({ ok: true, service: 'GCCA Calgary forms', version: VERSION });
}

/* ==========================================================================
   Limited seating
   ========================================================================== */
/* Every limited event: the site's list, with SEAT_LIMITS on top.

   If the site cannot be reached, the last list it gave is used, kept in Script
   Properties, so a site outage never lifts a limit. Only before the site has
   answered even once would there be nothing to go on. */
function seatLimits() {
    const cache = CacheService.getScriptCache();
    let fromSite = null;

    const cached = cache.get('seatLimits');
    if (cached) fromSite = JSON.parse(cached);

    if (!fromSite) {
        const props = PropertiesService.getScriptProperties();
        try {
            const response = UrlFetchApp.fetch(SEAT_LIMITS_URL, { muteHttpExceptions: true });
            const body = JSON.parse(response.getContentText());
            if (response.getResponseCode() !== 200 || !body.ok || !body.events) {
                throw new Error('answered ' + response.getResponseCode());
            }
            fromSite = body.events;
            props.setProperty('SEAT_LIMITS_LAST_GOOD', JSON.stringify(fromSite));
            cache.put('seatLimits', JSON.stringify(fromSite), SEAT_LIMITS_CACHE_SECONDS);
        } catch (err) {
            console.warn('Seat limits: could not read ' + SEAT_LIMITS_URL + ', using the last list. ' + err);
            fromSite = JSON.parse(props.getProperty('SEAT_LIMITS_LAST_GOOD') || '{}');
            /* Short, so the site is tried again soon rather than in five minutes. */
            cache.put('seatLimits', JSON.stringify(fromSite), 30);
        }
    }

    const limits = {};
    Object.keys(fromSite).forEach(slug => {
        const limit = fromSite[slug];
        if (limit && limit.seats > 0 && limit.tab) limits[slug] = { seats: Number(limit.seats), tab: String(limit.tab) };
    });
    Object.keys(SEAT_LIMITS).forEach(slug => { limits[slug] = SEAT_LIMITS[slug]; });
    return limits;
}

function seatLimitFor(slug) {
    const limits = seatLimits();
    return Object.prototype.hasOwnProperty.call(limits, slug) ? limits[slug] : null;
}

/* Blank cells and stray text count as nobody, and a negative number cannot hand
   seats back. */
function headCount(value) {
    return Math.max(0, Math.round(Number(value) || 0));
}

function seatsTaken(sheet) {
    if (!sheet || sheet.getLastRow() < 2) return 0;

    const values = sheet.getDataRange().getValues();
    const head = values[0].map(h => String(h).trim());
    const adults = head.indexOf('Adults');
    const children = head.indexOf('Children');

    /* Counting nothing would quietly remove the limit, so refuse instead. */
    if (adults < 0 || children < 0) {
        throw new Error('The "' + sheet.getName() + '" tab has no Adults or Children column.');
    }

    let taken = 0;
    for (let r = 1; r < values.length; r++) {
        taken += headCount(values[r][adults]) + headCount(values[r][children]);
    }
    return taken;
}

/* Returns the reply to send if this registration cannot be seated, or null if
   it can. The posted numbers come from the browser, so they are cleaned up here
   and the cleaned numbers are the ones written to the row. */
function refuseSeats(limit, sheet, data) {
    data.adults = Math.min(MAX_PER_BAND, headCount(data.adults));
    data.youth = Math.min(MAX_PER_BAND, headCount(data.youth));

    const wanted = data.adults + data.youth;
    if (wanted < 1) return { ok: false, error: 'Add at least one ticket before registering.' };

    const remaining = Math.max(0, limit.seats - seatsTaken(sheet));
    if (wanted <= remaining) return null;

    return {
        ok: false,
        code: 'seats',
        remaining: remaining,
        error: remaining > 0
            ? 'Only ' + remaining + (remaining === 1 ? ' seat is' : ' seats are') + ' left. Please lower your numbers and try again.'
            : 'This event is now fully booked.'
    };
}

/* What the site shows. Never used to decide whether someone gets a seat; that
   always reads the sheet itself, in refuseSeats. */
function seatCounts() {
    const cache = CacheService.getScriptCache();
    const cached = cache.get('seats');
    if (cached) return JSON.parse(cached);

    const book = bookFor('events');
    const counts = {};
    const limits = seatLimits();
    Object.keys(limits).forEach(slug => {
        const limit = limits[slug];
        const taken = seatsTaken(book.getSheetByName(limit.tab));
        counts[slug] = {
            capacity: limit.seats,
            taken: taken,
            remaining: Math.max(0, limit.seats - taken)
        };
    });

    cache.put('seats', JSON.stringify(counts), SEATS_CACHE_SECONDS);
    return counts;
}

/* ==========================================================================
   Payment confirmations
   --------------------------------------------------------------------------
   Called by api/square-webhook.js once Square says a payment COMPLETED. Finds
   the row carrying that Square order — on any event tab, or the Members tab —
   and marks it paid.

   The /exec URL is public (it is in the site's JavaScript), so anybody could
   post { type: 'payment' } here. The shared secret is what stops a stranger
   marking their own registration paid. It lives in Script Properties, never in
   this file: Project Settings → Script Properties → PAYMENT_SECRET, set to the
   same value as FORMS_PAYMENT_SECRET in Vercel.

   Safe to run twice for the same order — Square does resend webhooks.
   ========================================================================== */
function markPaid(data) {
    const secret = PropertiesService.getScriptProperties().getProperty('PAYMENT_SECRET');
    if (!secret || data.secret !== secret) return { ok: false, error: 'Not authorised.' };

    const orderId = String(data.orderId || '').trim();
    if (!orderId) return { ok: false, error: 'No order id.' };

    const paidOn = data.paidAt ? new Date(data.paidAt) : new Date();
    const books = [bookFor('events'), bookFor('membership')];

    for (let b = 0; b < books.length; b++) {
        const sheets = books[b].getSheets();
        for (let s = 0; s < sheets.length; s++) {
            const sheet = sheets[s];
            if (sheet.getLastRow() < 2) continue;

            const values = sheet.getDataRange().getValues();
            const head = values[0].map(h => String(h).trim());
            const orderCol = head.indexOf('Square order');
            const statusCol = head.indexOf('Payment status');
            if (orderCol < 0 || statusCol < 0) continue;

            for (let r = 1; r < values.length; r++) {
                if (String(values[r][orderCol]).trim() !== orderId) continue;

                /* Leave alone anything a person has already changed — a refund
                   or a note written over the status is theirs, not ours. */
                const current = String(values[r][statusCol]).trim();
                if (current && current !== AWAITING) {
                    return { ok: true, matched: true, changed: false, tab: sheet.getName() };
                }

                const row = r + 1;
                sheet.getRange(row, statusCol + 1).setValue(PAID);
                const methodCol = head.indexOf('Payment method');
                const paidCol = head.indexOf('Paid on');
                if (methodCol >= 0) sheet.getRange(row, methodCol + 1).setValue('Square (online)');
                if (paidCol >= 0) sheet.getRange(row, paidCol + 1).setValue(paidOn);

                return { ok: true, matched: true, changed: true, tab: sheet.getName() };
            }
        }
    }

    /* Money arrived with no row to put it against. Should never happen, since
       the row is saved before anyone is sent to pay — but if it does, the
       treasurer needs to know rather than find out from a bank statement. */
    try {
        MailApp.sendEmail({
            to: TREASURER_EMAIL,
            subject: 'GCCA — Square payment with no matching registration',
            body: 'Square reports a completed payment that matches no row in the '
                + 'events or membership spreadsheets.\n\n'
                + 'Square order: ' + orderId + '\n'
                + 'Amount: ' + (data.amount || '?') + '\n'
                + 'Paid at: ' + paidOn + '\n\n'
                + 'Look the order up in the Square dashboard to see who paid.'
        });
    } catch (err) {
        console.error('Unmatched-payment email failed:', err);
    }
    return { ok: true, matched: false };
}

/* ==========================================================================
   Helpers
   ========================================================================== */
function reply(payload) {
    return ContentService
        .createTextOutput(JSON.stringify(payload))
        .setMimeType(ContentService.MimeType.JSON);
}

function valueFor(source, data) {
    if (source === null) return '';                  // left blank for humans
    const value = typeof source === 'function' ? source(data) : data[source];
    if (value === undefined || value === null) return '';

    /* Sheets treats text starting with = + - or @ as a formula. A phone number
       like "+1 403 555 0100" then turns into #ERROR!, and a name typed as a
       formula would run when the executive opens the sheet. The leading
       apostrophe is how Sheets is told "this is text"; it is not shown. */
    if (typeof value === 'string' && /^[=+\-@]/.test(value)) return "'" + value;
    return value;
}

/* One tab per event, per year — "Carifest 2026". The year matters because
   these events come round annually, and last year's guest list should not be
   sitting above this year's. */
function eventTabName(data) {
    /* A limited event always lands on the tab its seats are counted from. */
    const limit = seatLimitFor(data.eventSlug);
    if (limit) return limit.tab;

    const name = String(data.eventName || 'Unnamed event');
    const year = String(data.eventDateISO || '').slice(0, 4);
    const label = year ? name + ' ' + year : name;

    /* Google forbids these characters in a tab name, and caps it at 100. */
    return label.replace(/[\[\]\:\*\?\/\\]/g, '').slice(0, 95).trim();
}

/* Accepts a bare id or a pasted address bar, so nobody has to pick the id out
   of a URL by eye. Everything between /d/ and the next slash is the id. */
function idFrom(value) {
    const text = String(value || '').trim();
    const match = text.match(/\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : text;
}

function bookFor(key) {
    const id = idFrom(SPREADSHEETS[key]);
    if (!id) throw new Error('Nothing set for "' + key + '" — see the top of Code.gs.');
    try {
        return SpreadsheetApp.openById(id);
    } catch (err) {
        throw new Error('Could not open the "' + key + '" spreadsheet (id: ' + id + '). '
            + 'Check it was created on this Google account and the link is right.');
    }
}

/* Finds the tab, creating it with headings if this is the first submission of
   that kind. A brand new event therefore makes its own guest list the moment
   somebody registers — nothing to set up in advance. */
function sheetFor(bookKey, tabName, columns) {
    const book = bookFor(bookKey);
    const headings = columns.map(col => col[0]);
    let sheet = book.getSheetByName(tabName);

    if (!sheet) sheet = book.insertSheet(tabName);

    if (sheet.getLastRow() === 0) {
        writeHeadings(sheet, headings);
        return sheet;
    }

    /* The tab already exists. If the columns in this file have changed since it
       was created, appending would quietly write every value under the wrong
       heading — the kind of fault nobody notices until the data is worthless.
       So check, and never write blind. */
    const existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
        .map(h => String(h).trim());

    /* A note typed in a cell off to the right of the last heading stretches
       the row with blank headings. Those are not columns of ours, so they must
       not make the tab look wrongly built and refuse every registration. */
    while (existing.length && existing[existing.length - 1] === '') existing.pop();

    const matches = existing.length === headings.length
        && headings.every((h, i) => existing[i] === h);

    /* The tab matches so far but is missing columns added on the end since it
       was made (the Christmas party's Gift list). Nothing already there moves,
       so add the new headings and carry on; older rows just leave them blank. */
    const isPrefix = existing.length < headings.length
        && existing.every((h, i) => headings[i] === h);

    if (isPrefix) {
        const added = headings.slice(existing.length);
        sheet.getRange(1, existing.length + 1, 1, added.length)
            .setValues([added])
            .setFontWeight('bold')
            .setBackground('#F5F1E1');
        return sheet;
    }

    if (!matches) {
        if (sheet.getLastRow() === 1) {
            writeHeadings(sheet, headings);   // headings only, nothing to lose
            return sheet;
        }
        throw new Error(
            'The "' + tabName + '" tab was built with different columns to the ones '
            + 'this script now writes, so nothing has been saved rather than risk '
            + 'misaligning it.\n\nFix: rename that tab (e.g. "' + tabName + ' (old)") '
            + 'and a fresh one will be created with the right columns on the next '
            + 'submission. Copy anything you need across by hand.'
        );
    }

    return sheet;
}

function writeHeadings(sheet, headings) {
    sheet.getRange(1, 1, 1, headings.length).setValues([headings]);
    sheet.getRange(1, 1, 1, headings.length)
        .setFontWeight('bold')
        .setBackground('#F5F1E1');
    sheet.setFrozenRows(1);

    /* Set up for printing: the guest-list columns stay visible when the page
       breaks, and the heading row repeats on every printed sheet. */
    sheet.setFrozenColumns(Math.min(2, headings.length));
}

function sendAlert(type, data, tabName) {
    try {
        const isMember = type === 'membership';
        const who = data.name || data.email || 'Someone';

        const owing = Number(isMember ? data.fee : data.total) || 0;
        let money = owing > 0 ? '$' + owing.toFixed(2) + ' CAD' : 'nothing to pay';

        /* This email goes out the moment they are sent to Square, before they
           have paid — say so, or every abandoned checkout reads as a sale. */
        if (data.squareOrder) {
            money += ' — NOT YET PAID. They have been sent to Square to pay; the '
                + 'Payment status column changes to "Paid" when the money arrives. '
                + 'If it still says "' + AWAITING + '", they did not finish paying.';
        }

        const lines = isMember
            ? ['Category: ' + (data.categoryLabel || ''),
               'Membership year: ' + (data.membershipYear || ''),
               'Fee: ' + money,
               'Household: ' + (data.household || '—')]
            : ['Event: ' + (data.eventName || ''),
               'Adults: ' + (data.adults || 0) + ', children: ' + (data.youth || 0),
               'Meals: ' + (data.meals || 0)]
            .concat(data.giftList ? ['Gifts for: ' + data.giftList] : [])
            .concat(['Total: ' + money,
               'Refund tier: ' + (data.refundTier || ''),
               'Notes: ' + (data.notes || '—')]);

        const where = isMember
            ? 'The full row is on the "Members" tab of the GCCA membership spreadsheet.'
            : 'The full row is on the "' + tabName + '" tab of the GCCA events spreadsheet.';

        MailApp.sendEmail({
            to: TREASURER_EMAIL,
            subject: isMember
                ? 'New GCCA membership application — ' + who
                : 'New GCCA registration — ' + who + ', ' + (data.eventName || 'an event'),
            body: [
                who + ' has submitted a ' + (isMember ? 'membership application' : 'registration') + '.',
                '',
                'Email: ' + (data.email || ''),
                'Phone: ' + (data.phone || '—'),
                ''
            ].concat(lines).concat(['', where]).join('\n')
        });
    } catch (err) {
        /* An alert that fails must never lose the row that triggered it. */
        console.error('Alert email failed:', err);
    }
}

