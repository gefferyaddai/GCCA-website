/* ==========================================================================
   GCCA Calgary — script.js
   --------------------------------------------------------------------------
   Everything the site needs, in one file. Start by filling in CONFIG below.
   ========================================================================== */

/* The deployed Google Apps Script web app that receives every form on the site.
   Paste the /exec URL between the quotes and all four forms start working.
   Leave it empty and each form says so rather than silently losing anything.

   Deploying it: apps-script/README.md
   Changing it at handover: DEPLOY.md in the repo root. */
const SHEET_ENDPOINT = 'https://script.google.com/macros/s/AKfycbyJh6JlucMfV0gcQySAczG-amHNfcPOgkQpjnRNyGsxObzlTuWyhpoSi0H_hVzpmss/exec';

const CONFIG = {
    /* ---------------------------------------------------------------------
       1. Where forms post to. Leave a value empty and that form will tell you
          it isn't connected yet instead of silently swallowing submissions.

          All four form endpoints are the SAME Google Apps Script web app —
          it routes on the `type` field in the payload and writes each kind to
          its own tab. See apps-script/README.md for how to deploy it and get
          the URL, which ends in /exec.

          Paste it into SHEET_ENDPOINT below and every form comes alive at once.
       --------------------------------------------------------------------- */
    api: {
        contact:      SHEET_ENDPOINT,
        newsletter:   SHEET_ENDPOINT,
        registration: SHEET_ENDPOINT,
        membership:   SHEET_ENDPOINT,
        /* Square-hosted payment links. The keys live in Vercel's environment
           variables, never here — see api/create-checkout-session.js. */
        checkout:     '/api/create-checkout-session'
    },

    /* ---------------------------------------------------------------------
       2. Taking payment for tickets.

          The association has no payment processor connected yet. Until one
          is, leave api.checkout and paymentLinks empty: paid events collect
          the registration and tell the person the executive will be in touch
          about payment. Nothing is charged and no card details are handled.

          When a processor is chosen, either set api.checkout to a Checkout
          Session endpoint, or paste one hosted payment link per event slug
          below (the slug must match events-data.js).
       --------------------------------------------------------------------- */
    payments: {
        paymentLinks: {
            'carifest': ''
        }
    },

    /* ---------------------------------------------------------------------
       3. Optional external links.
          survey — a Google Form / SurveyMonkey URL for community feedback.
          Leave it empty and the "Tell us how we are doing" button drops
          people into the contact form with the feedback topic pre-selected.
       --------------------------------------------------------------------- */
    links: {
        survey: ''
    },

    currency: 'CAD',
    currencySymbol: '$'
};

/* ==========================================================================
   Small helpers
   ========================================================================== */
const $  = (sel, scope = document) => scope.querySelector(sel);
const $$ = (sel, scope = document) => Array.from(scope.querySelectorAll(sel));

const money = (value) => {
    const rounded = Math.round(Number(value) || 0);
    return CONFIG.currencySymbol + rounded.toLocaleString('en-CA');
};

function setStatus(el, message, state) {
    if (!el) return;
    el.textContent = message || '';
    if (state) el.setAttribute('data-state', state);
    else el.removeAttribute('data-state');
}

/* The membership year runs 1 May to 30 April. An application sent in, say,
   February belongs to the year that began the previous May — so the treasurer
   sees which year every payment covers without having to work it out. */
function membershipYear(today) {
    const now = today || new Date();
    const startYear = now.getMonth() >= 4 ? now.getFullYear() : now.getFullYear() - 1;
    return {
        label: '1 May ' + startYear + ' – 30 April ' + (startYear + 1),
        short: startYear + '/' + String(startYear + 1).slice(2),
        start: startYear + '-05-01',
        end:   (startYear + 1) + '-04-30'
    };
}

const longDay = (date) => date.toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric' });

/* ==========================================================================
   Header, navigation, footer year
   ========================================================================== */
function initChrome() {
    $$('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });

    const header = $('#siteHeader');
    if (header) {
        const onScroll = () => header.classList.toggle('is-stuck', window.scrollY > 12);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
    }

    const toggle = $('#navToggle');
    const nav = $('#primaryNav');
    if (!toggle || !nav) return;

    /* The menu covers the whole viewport on mobile, so the page behind it must
       stop scrolling — otherwise a swipe over the panel scrolls the article
       underneath and the visitor lands somewhere else on closing. */
    const setNav = (open) => {
        nav.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('nav-open', open);
    };

    const closeNav = () => setNav(false);

    toggle.addEventListener('click', () => {
        setNav(!nav.classList.contains('is-open'));
    });

    nav.addEventListener('click', (e) => {
        if (e.target.closest('a')) closeNav();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && nav.classList.contains('is-open')) {
            closeNav();
            toggle.focus();
        }
    });

    document.addEventListener('click', (e) => {
        if (!nav.classList.contains('is-open')) return;
        if (e.target.closest('#primaryNav') || e.target.closest('#navToggle')) return;
        closeNav();
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth > 940) closeNav();
    });
}

/* ==========================================================================
   Scroll reveal
   ========================================================================== */
/* Held at module scope so content rendered later — the news headlines arrive
   after a network round trip, long after this has run — can still be handed to
   the same observer. Anything with .reveal that nobody observes stays at
   opacity 0 forever, which is a far worse bug than no animation. */
let revealObserver = null;

function initReveal() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!reduced && 'IntersectionObserver' in window) {
        revealObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                revealObserver.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    }

    observeReveals();
}

/* Call after inserting markup that contains .reveal. With no observer — reduced
   motion, or a browser without IntersectionObserver — everything is simply
   shown. */
function observeReveals(root) {
    const items = $$('.reveal:not(.is-visible)', root || document);
    if (!revealObserver) {
        items.forEach(el => el.classList.add('is-visible'));
        return;
    }
    items.forEach(el => revealObserver.observe(el));
}

/* ==========================================================================
   Missing photos degrade into a labelled placeholder instead of a broken icon
   ========================================================================== */
function markImageMissing(img) {
    if (!(img instanceof HTMLImageElement) || img.dataset.failed) return;

    /* An <img> with no src at all is an empty slot waiting to be filled by
       script — the lightbox works exactly that way — not a file that failed
       to load. Marking those hides them permanently, because this function
       sets visibility: hidden and never unsets it. */
    const src = img.getAttribute('src');
    if (!src) return;

    img.dataset.failed = 'true';

    const file = src.split('/').pop() || 'image';
    const holder = img.parentElement;
    if (!holder) return;

    holder.classList.add('media-fallback');
    holder.setAttribute('data-file', 'Add ' + file);
    img.style.visibility = 'hidden';
    if (!holder.style.minHeight && holder.offsetHeight < 80) holder.style.minHeight = '220px';
}

function initImageFallbacks() {
    // Images that fail later (including lazy-loaded ones).
    document.addEventListener('error', (event) => markImageMissing(event.target), true);

    // Images that already failed before this deferred script ran.
    $$('img').forEach(img => {
        if (img.complete && img.naturalWidth === 0) markImageMissing(img);
    });
}

/* ==========================================================================
   Form validation
   ========================================================================== */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function fieldError(form, field, message) {
    const slot = $('[data-error-for="' + field.id + '"]', form);
    if (slot) slot.textContent = message || '';
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
}

function validateForm(form) {
    let firstBad = null;

    $$('input, select, textarea', form).forEach(field => {
        if (!field.hasAttribute('required')) return;

        let message = '';
        const value = (field.value || '').trim();

        // A required tick-box carries its value whether or not it is ticked,
        // so it has to be checked for `checked`, not for a value.
        if (field.type === 'checkbox') {
            message = field.checked ? '' : 'Please tick this box to continue.';
        } else if (!value) {
            message = field.tagName === 'SELECT' ? 'Please choose an option.' : 'This field is required.';
        } else if (field.type === 'email' && !EMAIL_RE.test(value)) {
            message = 'Enter a valid email address, like name@example.com.';
        }

        fieldError(form, field, message);
        if (message && !firstBad) firstBad = field;
    });

    if (firstBad) {
        firstBad.focus();
        firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return !firstBad;
}

/* A signature that isn't the person's own name isn't a signature. Compared
   loosely — case and extra spacing shouldn't trip anybody up. Used by both the
   membership application and the event registration. */
function signatureIsValid(form, signature, nameField) {
    if (!signature || !nameField) return true;

    const tidy = (value) => (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (tidy(signature.value) === tidy(nameField.value)) return true;

    fieldError(form, signature, 'Please type your name exactly as you entered it above.');
    signature.focus();
    signature.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return false;
}

function clearErrorOnInput(form) {
    form.addEventListener('input', (e) => {
        const field = e.target;
        if (field.matches('input, select, textarea') && field.getAttribute('aria-invalid') === 'true') {
            fieldError(form, field, '');
        }
    });
}

/* ==========================================================================
   Confirmation dialog

   Every form ends here on success. An inline line of green text under a long
   form is easy to miss — especially after scrolling — so a submission that
   worked says so unmistakably.

   Errors deliberately do NOT come through here. They stay inline next to the
   field, where the thing needing fixing is.

   Built in JavaScript rather than markup so it exists on every page without
   repeating it in seven files. Uses a native <dialog>, which brings the focus
   trap, Escape-to-close and the backdrop with it.
   ========================================================================== */
let confirmDialog = null;

function buildConfirmDialog() {
    const el = document.createElement('dialog');
    el.className = 'modal';
    el.setAttribute('aria-labelledby', 'modalTitle');
    el.innerHTML =
        '<div class="modal__inner">' +
        '<span class="modal__tick" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
        'stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.6 4.6 4.5L19 7"/></svg>' +
        '</span>' +
        '<h2 class="modal__title" id="modalTitle"></h2>' +
        '<p class="modal__text"></p>' +
        '<dl class="modal__detail"></dl>' +
        '<button class="btn btn--primary btn--block" type="button" data-modal-close>Done</button>' +
        '</div>';

    $('[data-modal-close]', el).addEventListener('click', () => el.close());
    /* Clicking the backdrop closes it too. The backdrop is the dialog itself,
       so a click that lands on the panel inside must not count. */
    el.addEventListener('click', (event) => { if (event.target === el) el.close(); });

    document.body.appendChild(el);
    return el;
}

/* detail is an optional list of [label, value] pairs — the event and the total,
   the membership year and fee — so people can check what they just sent. */
function showConfirmation(title, message, detail) {
    if (!confirmDialog) confirmDialog = buildConfirmDialog();

    $('.modal__title', confirmDialog).textContent = title;
    $('.modal__text', confirmDialog).textContent = message;

    const list = $('.modal__detail', confirmDialog);
    list.innerHTML = (detail || [])
        .filter(row => row && row[1])
        .map(row => '<div><dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1]) + '</dd></div>')
        .join('');
    list.hidden = !list.children.length;

    /* Older browsers without showModal fall back to the inline status message,
       which every caller sets anyway. */
    if (typeof confirmDialog.showModal !== 'function') return false;
    confirmDialog.showModal();
    return true;
}

function formData(form) {
    const data = {};
    new FormData(form).forEach((value, key) => {
        // Tick-box groups (volunteering) send one entry per box ticked. Collect
        // them into a list instead of letting the last one overwrite the rest.
        if (Object.prototype.hasOwnProperty.call(data, key)) {
            data[key] = [].concat(data[key], value);
        } else {
            data[key] = value;
        }
    });
    return data;
}

async function postJSON(url, payload) {
    /* Cross-origin posts go out as text/plain. It looks wrong — the body is
       JSON either way — but any other content type makes the browser send a
       CORS preflight, and a Google Apps Script web app cannot answer one. The
       request would fail before it ever reached the sheet. Our own /api routes
       are same-origin, so they keep the honest content type. */
    const sameOrigin = url.charAt(0) === '/';
    const headers = sameOrigin
        ? { 'Content-Type': 'application/json', 'Accept': 'application/json' }
        : { 'Content-Type': 'text/plain;charset=utf-8' };

    const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error('Request failed with status ' + response.status);

    const result = await response.json().catch(() => ({}));
    /* Apps Script answers 200 even when it could not save the row, so the
       failure is in the body rather than the status code. */
    if (result && result.ok === false) {
        const refused = new Error(result.error || 'The server rejected that.');
        refused.code = result.code;
        throw refused;
    }
    return result;
}

const NOT_WIRED = 'This form isn\'t connected to an inbox yet. Add the endpoint in script.js → CONFIG.api.';

/* ==========================================================================
   Contact forms (home + about)
   ========================================================================== */
function initContactForms() {
    $$('#contactForm, #contactFormAbout').forEach(form => {
        const status = $('[data-status]', form);
        clearErrorOnInput(form);

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (!validateForm(form)) return;

            const submit = $('button[type="submit"]', form);
            const payload = Object.assign(formData(form), {
                type: 'contact',
                source: document.title,
                submittedAt: new Date().toISOString()
            });

            if (!CONFIG.api.contact) {
                console.info('[GCCA] Contact form payload:', payload);
                setStatus(status, NOT_WIRED + 'contact — your message was logged to the console instead.', 'notice');
                return;
            }

            submit && submit.setAttribute('disabled', 'true');
            setStatus(status, 'Sending your message…', 'working');

            try {
                await postJSON(CONFIG.api.contact, payload);
                form.reset();
                setStatus(status, 'Thanks — your message is on its way. Someone from the executive will reply soon.', 'success');
                showConfirmation('Message sent',
                    'Thanks for getting in touch. Someone from the executive will reply soon.',
                    [['Topic', payload.topic], ['We\'ll reply to', payload.email]]);
            } catch (error) {
                console.error(error);
                setStatus(status, 'That didn\'t go through. Please try again, or email gccacalgary@gmail.com directly.', 'error');
            } finally {
                submit && submit.removeAttribute('disabled');
            }
        });
    });
}

/* ==========================================================================
   Newsletter signups (every page)
   ========================================================================== */
function initNewsletter() {
    $$('[data-newsletter]').forEach(form => {
        const status = form.parentElement ? $('[data-status]', form.parentElement) : null;
        const input = $('input[type="email"]', form);

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const email = (input.value || '').trim();

            if (!EMAIL_RE.test(email)) {
                setStatus(status, 'Enter a valid email address so we know where to send it.', 'error');
                input.focus();
                return;
            }

            if (!CONFIG.api.newsletter) {
                console.info('[GCCA] Newsletter signup:', email);
                setStatus(status, NOT_WIRED + 'newsletter.', 'notice');
                return;
            }

            const submit = $('button[type="submit"]', form);
            submit && submit.setAttribute('disabled', 'true');
            setStatus(status, 'Adding you to the list…', 'working');

            try {
                await postJSON(CONFIG.api.newsletter, {
                    type: 'newsletter', email, source: document.title
                });
                form.reset();
                setStatus(status, 'You\'re on the list. See you at the next celebration.', 'success');
                showConfirmation('You\'re on the list',
                    'We\'ll email you when there is something worth turning up for.',
                    [['Address', email]]);
            } catch (error) {
                console.error(error);
                setStatus(status, 'We couldn\'t add you just now. Please try again in a moment.', 'error');
            } finally {
                submit && submit.removeAttribute('disabled');
            }
        });
    });
}

/* ==========================================================================
   Checkout — only used once a payment processor is configured.
   Returns false when there is nothing to hand off to, so the caller can fall
   back to recording the registration and settling up offline.
   ========================================================================== */
/* Asks the server for a Square payment link. Returns { url, orderId, total,
   fee } or null if there is nothing to pay or checkout could not be started.

   It deliberately does NOT redirect. The caller records the submission first —
   otherwise a completed payment could leave no trace on this side, and the
   treasurer would see money arrive in Square with no idea who from. */
async function createCheckout(payload, status) {
    if (!CONFIG.api.checkout) return null;

    setStatus(status, 'Opening secure checkout…', 'working');
    try {
        const data = await postJSON(CONFIG.api.checkout, payload);
        if (data && data.url) return data;
        throw new Error('No checkout URL returned');
    } catch (error) {
        console.error(error);
        setStatus(status, 'Checkout couldn\'t start, so we\'ve saved your details instead — '
            + 'the executive will be in touch about paying.', 'notice');
        return null;
    }
}

/* ==========================================================================
   Membership applications
   ========================================================================== */
function initMembership() {
    const form = $('#membershipForm');
    if (!form) return;

    const category  = $('#memberCategory');
    const feeEl     = $('#memberFee');
    const feeLabel  = $('#memberFeeLabel');
    const btnLabel  = $('#memberBtnLabel');
    const submitBtn = $('#memberBtn');
    const status    = $('[data-status]', form);

    const nameField = $('#memberName');
    const signature = $('#memberSignature');

    const year = membershipYear();
    $$('[data-membership-year]').forEach(el => { el.textContent = year.label; });
    $$('[data-signature-date]', form).forEach(el => { el.textContent = longDay(new Date()); });

    clearErrorOnInput(form);

    function selectedFee() {
        const option = category.selectedOptions[0];
        return option && category.value ? Number(option.dataset.fee || 0) : null;
    }

    function render() {
        const fee = selectedFee();
        if (fee === null) {
            feeLabel.textContent = 'Yearly membership fee';
            feeEl.textContent = '—';
            btnLabel.textContent = 'Apply for membership';
            return;
        }
        feeLabel.textContent = 'Yearly membership fee';
        feeEl.textContent = money(fee);
        btnLabel.textContent = 'Apply — ' + money(fee) + ' a year';
    }

    category.addEventListener('change', () => { setStatus(status, ''); render(); });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!validateForm(form)) return;

        if (!signatureIsValid(form, signature, nameField)) return;

        const option = category.selectedOptions[0];
        const payload = Object.assign(formData(form), {
            type: 'membership',
            categoryLabel: option ? option.textContent.trim() : '',
            fee: selectedFee(),
            signedAt: new Date().toISOString(),
            membershipYear: year.label,
            membershipYearStart: year.start,
            membershipYearEnd: year.end,
            currency: CONFIG.currency,
            submittedAt: new Date().toISOString()
        });

        if (!CONFIG.api.membership) {
            console.info('[GCCA] Membership application:', payload);
            setStatus(status, NOT_WIRED + 'membership — your application was logged to the console instead.', 'notice');
            return;
        }

        submitBtn && submitBtn.setAttribute('disabled', 'true');

        /* Same order as event registration: get the payment link, save the
           application with its Square reference, then send them off to pay.
           An abandoned payment still leaves the treasurer an application. */
        let checkout = null;
        if (selectedFee() > 0) {
            checkout = await createCheckout(payload, status);
            if (checkout) {
                payload.squareOrder = checkout.orderId || '';
                payload.processingFee = checkout.fee || 0;
                payload.totalCharged = checkout.total;
            }
        }

        setStatus(status, 'Sending your application…', 'working');

        try {
            await postJSON(CONFIG.api.membership, payload);

            if (checkout) {
                setStatus(status, 'Taking you to secure checkout…', 'working');
                window.location.assign(checkout.url);
                return;
            }

            form.reset();
            render();
            setStatus(status, 'Thank you — your application is in. The treasurer will confirm your membership and how to pay.', 'success');
            showConfirmation('Application received',
                'Welcome. The treasurer will confirm your membership and how to pay.',
                [['Category', payload.categoryLabel],
                 ['Membership year', year.label],
                 ['Fee', payload.fee ? money(payload.fee) : '']]);
        } catch (error) {
            console.error(error);
            setStatus(status, 'We couldn\'t send that. Please try again, or email gccacalgary@gmail.com.', 'error');
        } finally {
            submitBtn && submitBtn.removeAttribute('disabled');
        }
    });

    render();
}

/* ==========================================================================
   "Tell us how we are doing" — jumps to the contact form with the feedback
   topic pre-selected, or straight out to a survey if one is configured.
   ========================================================================== */
function initFeedbackButton() {
    const buttons = $$('[data-feedback-btn]');
    if (!buttons.length) return;

    const survey = (CONFIG.links && CONFIG.links.survey) || '';

    buttons.forEach(btn => {
        if (survey) {
            btn.href = survey;
            btn.target = '_blank';
            btn.rel = 'noopener';
            return;
        }

        btn.addEventListener('click', (event) => {
            const form = $('#contactForm') || $('#contactFormAbout');
            if (!form) return;
            event.preventDefault();

            const topic = $('select[name="topic"]', form);
            if (topic) {
                const match = $$('option', topic).find(o => /feedback/i.test(o.textContent));
                if (match) topic.value = match.value || match.textContent;
            }

            form.scrollIntoView({ block: 'center', behavior: 'smooth' });
            const message = $('textarea[name="message"]', form);
            window.setTimeout(() => message && message.focus({ preventScroll: true }), 450);
        });
    });
}

/* ==========================================================================
   The schedule — builds the upcoming list, the past archive, the home page
   preview and the registration dropdown from events-data.js
   ========================================================================== */
const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function parseDay(iso) {
    const parts = String(iso || '').split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
}

function eventPricing(ev) {
    if (ev.adult === null || ev.adult === undefined) return 'tba';
    return Number(ev.adult) > 0 ? 'paid' : 'free';
}

// An event stays "upcoming" until the end of its last day.
// Meetings called as needed (onCall) never expire and never appear as past.
function hasPassed(ev) {
    if (ev.onCall) return false;
    const last = parseDay(ev.endsOn || ev.date);
    last.setHours(23, 59, 59, 999);
    return last < new Date();
}

function shortDate(ev) {
    if (ev.onCall) return 'date TBA';
    const date = parseDay(ev.date);
    const month = date.toLocaleDateString('en-CA', { month: 'short' });
    if (ev.dateTbd) return month + ' TBD';
    return month + ' ' + date.getDate() + (ev.tentative ? '?' : '');
}

function longDate(ev) {
    if (ev.onCall) return 'Called as required · date to be announced';
    const date = parseDay(ev.date);
    if (ev.dateTbd) {
        return date.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) + ' · date to be confirmed';
    }
    const full = date.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    /* A date the executive has picked but not yet locked in. Different from
       dateTbd, where there is no day to show at all — here we show the day and
       say plainly that it could still move. */
    return full + (ev.tentative ? ' · tentative' : '');
}

const CTA_LABEL = { paid: 'Get tickets', free: 'Reserve a spot', tba: 'Register your interest' };

// Events restricted to members carry the note in their name, so it travels with
// the title everywhere it is shown — card, dropdown, and registration summary.
const eventTitle = (ev) => ev.title + (ev.membersOnly ? ' (Members only)' : '');

function eventTag(ev, past) {
    if (past) return '<span class="tag tag--muted">Held</span>';
    const pricing = eventPricing(ev);
    if (pricing === 'paid') return '<span class="tag">Tickets ' + money(ev.adult) + '</span>';
    if (pricing === 'free') return '<span class="tag tag--free">Free · RSVP</span>';
    return '<span class="tag tag--gold">Cost TBD</span>';
}

/* The row of flyer thumbnails on a card.

   Sized small on purpose. A letter-size flyer at card width is far too small
   to read, so the thumbnail's job is only to say "there is a flyer here, open
   it" — the reading happens in the viewer. It shows the flyer whole rather
   than cropped to fill, because the top and bottom of a flyer are where the
   title and the contact details live.

   Each card is its own `data-lightbox` gallery, so the arrows in the viewer
   page through one event's flyers rather than every flyer on the page. */
/* A flyer that has not been uploaded yet, or whose file was renamed, takes its
   own tile out of the row rather than leaving a broken image on a public page.
   When the last tile goes the whole strip goes with it, heading and all —
   otherwise the card is left with a "Flyers" label over nothing. */
function flyerFailed(img) {
    const tile = img.closest('.flyer-tile');
    const strip = img.closest('[data-flyer-strip]');
    if (tile) tile.remove();
    if (strip && !strip.querySelector('.flyer-tile')) strip.remove();
}

function eventFlyersHTML(ev) {
    const flyers = Array.isArray(ev.flyers) ? ev.flyers.filter(f => f && f.src) : [];
    if (!flyers.length) return '';

    const tiles = flyers.map(flyer =>
        '<button class="flyer-tile" type="button" data-lightbox-tile>' +
        '<img src="' + esc(flyer.src) + '" alt="' + esc(flyer.alt || (ev.title + ' flyer')) + '" loading="lazy"' +
        ' onerror="flyerFailed(this)">' +
        '<span class="flyer-tile__zoom" aria-hidden="true"><svg width="15" height="15"><use href="#i-expand"/></svg></span>' +
        '</button>').join('');

    return '<div class="event-flyers" data-lightbox data-flyer-strip>' +
        '<p class="event-flyers__label">' + (flyers.length > 1 ? 'Flyers' : 'Flyer') + '</p>' +
        '<div class="event-flyers__row">' + tiles + '</div>' +
        '</div>';
}

/* The line on a card for events that feed the little ones free. Only the meal
   at a meeting needs its price said out loud here — the ticket price of a
   ticketed event is already on the card as a tag — so the meal is named when
   there is one and left out when there is not. */
function eventFreeUnderNote(ev) {
    const under = Number(ev.freeUnder) || 0;
    if (under < 2) return '';
    const note = (under - 1) + ' and under eat free';
    return Number(ev.meal) > 0 ? 'Meal ' + money(ev.meal) + ' · ' + note : note;
}

function eventCardHTML(ev, options) {
    const opts = options || {};
    const past = !!opts.past;
    const date = parseDay(ev.date);
    const where = [ev.venue, ev.address].filter(Boolean).join(', ');
    // Nobody needs the price of a meal already eaten.
    const freeNote = past ? '' : eventFreeUnderNote(ev);
    const when = past
        ? 'Held ' + longDate(ev)
        : longDate(ev) + (ev.time ? ' · ' + ev.time : '');

    const cta = past
        ? '<p class="event-card__past-note">Thanks to everyone who came out.</p>'
        : '<a class="link-arrow" href="' + esc(opts.href || '#register') + '" data-event-select="' + esc(ev.slug) + '" data-seats-cta="' + esc(ev.slug) + '">' +
        esc(CTA_LABEL[eventPricing(ev)]) +
        ' <svg width="17" height="17" aria-hidden="true"><use href="#i-arrow"/></svg></a>';

    return '' +
        /* Cards are built in JS, so they never picked up the data-delay that the
           hand-written markup uses. Without it a row of three fades in as one
           block. Cycling 0–2 across the row staggers them the way the rest of
           the site does. */
        '<article class="card event-card reveal' + (past ? ' event-card--past' : '') + '"' +
        ' data-delay="' + ((opts.index || 0) % 3) + '"' +
        (opts.hidden ? ' hidden' : '') + ' id="event-' + esc(ev.slug) + '">' +
        '<div class="event-card__media">' +
        '<span class="date-badge">' +
        '<span class="date-badge__month">' + esc(date.toLocaleDateString('en-CA', { month: 'short' })) + '</span>' +
        '<span class="date-badge__day' + (ev.dateTbd ? ' date-badge__day--tbd' : '') + '">' +
        (ev.dateTbd ? 'TBD' : date.getDate()) + '</span>' +
        '</span>' +
        (ev.image
            ? '<img src="' + esc(ev.image) + '" alt="' + esc(ev.title) + '" width="1200" height="800" loading="lazy">'
            : '') +
        '</div>' +
        '<div class="event-card__body">' +
        eventTag(ev, past) +
        '<h3 class="event-card__title" style="margin-top:.6rem">' + esc(eventTitle(ev)) + '</h3>' +
        '<p class="event-card__meta"><svg aria-hidden="true"><use href="#i-calendar"/></svg> ' + esc(when) + '</p>' +
        (where ? '<p class="event-card__meta"><svg aria-hidden="true"><use href="#i-pin"/></svg> ' + esc(where) + '</p>' : '') +
        (freeNote ? '<p class="event-card__meta"><svg aria-hidden="true"><use href="#i-ticket"/></svg> ' + esc(freeNote) + '</p>' : '') +
        (!past && ev.capacity
            ? '<p class="event-card__meta event-seats"><svg aria-hidden="true"><use href="#i-ticket"/></svg> ' +
              '<span data-seats-for="' + esc(ev.slug) + '">Limited to ' + esc(ev.capacity) + ' seats</span></p>'
            : '') +
        '<p class="event-card__text">' + esc(ev.blurb) + '</p>' +
        /* Flyers advertise something still to come, so they stay off the past
           archive — nobody needs the poster for an event already held. */
        (past ? '' : eventFlyersHTML(ev)) +
        cta +
        '</div>' +
        '</article>';
}

function populateEventSelect(upcoming) {
    const select = document.getElementById('eventChoice');
    if (!select) return;

    const options = upcoming.map(ev => {
        const pricing = eventPricing(ev);
        let suffix = '';
        if (pricing === 'free') {
            suffix = ev.meal > 0 ? ' (free, meal ' + money(ev.meal) + ')' : ' (free)';
        } else if (pricing === 'tba') {
            suffix = ' (cost TBD)';
        }
        const ages = ev.ages || {};
        return '<option value="' + esc(ev.slug) + '"' +
            ' data-pricing="' + pricing + '"' +
            ' data-adult="' + (Number(ev.adult) || 0) + '"' +
            ' data-youth="' + (Number(ev.youth) || 0) + '"' +
            ' data-adult-ages="' + esc(ages.adult || '') + '"' +
            ' data-youth-ages="' + esc(ages.youth || '') + '"' +
            ' data-meal="' + (Number(ev.meal) || 0) + '"' +
            ' data-free-under="' + (Number(ev.freeUnder) || 0) + '"' +
            ' data-child-gifts="' + (ev.childGifts ? 'yes' : '') + '"' +
            ' data-tier="' + (ev.special ? 'special' : 'standard') + '"' +
            ' data-iso="' + esc(ev.date || '') + '"' +
            ' data-name="' + esc(eventTitle(ev)) + '"' +
            ' data-date="' + esc(shortDate(ev)) + '"' +
            ' data-label="' + esc(eventTitle(ev) + ' — ' + shortDate(ev) + suffix) + '">' +
            esc(eventTitle(ev) + ' — ' + shortDate(ev) + suffix) + '</option>';
    }).join('');

    select.innerHTML = '<option value="">Choose an event</option>' + options;
}

/* Event listings for Google, which can show them as rich results ("Events in
   Calgary"). Only events with a fixed, confirmed day are described: a month
   placeholder (dateTbd) or an unconfirmed day (tentative) would be shown by
   Google as a firm date, and a meeting called as needed has no date at all. */
function injectEventSchema(upcoming) {
    const site = 'https://gccacalgary.com/';
    const listed = upcoming.filter(ev => ev.date && !ev.dateTbd && !ev.tentative && !ev.onCall);
    if (!listed.length) return;

    const events = listed.map(ev => {
        const pricing = eventPricing(ev);
        const item = {
            '@type': 'Event',
            name: eventTitle(ev),
            startDate: ev.date,
            endDate: ev.endsOn || ev.date,
            description: ev.blurb,
            url: site + 'events',
            eventStatus: 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
            location: {
                '@type': 'Place',
                name: ev.venue || 'Calgary',
                address: ev.address || 'Calgary, AB, Canada'
            },
            organizer: { '@type': 'Organization', name: 'GCCA Calgary', url: site }
        };
        if (ev.image) item.image = [site + ev.image];
        /* A price only once one is set; "cost TBD" events carry no offer. */
        if (pricing !== 'tba') {
            item.offers = {
                '@type': 'Offer',
                price: Number(ev.adult) || 0,
                priceCurrency: 'CAD',
                url: site + 'events#register',
                availability: 'https://schema.org/InStock'
            };
        }
        return item;
    });

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': events });
    document.head.appendChild(script);
}

function initEvents() {
    const all = Array.isArray(window.GCCA_EVENTS) ? window.GCCA_EVENTS.slice() : [];
    if (!all.length) return;

    const byDateAsc  = (a, b) => parseDay(a.date) - parseDay(b.date);
    const byDateDesc = (a, b) => parseDay(b.date) - parseDay(a.date);

    // Meetings called as needed sit outside the calendar — they are offered in
    // the registration dropdown but never take up a card on the schedule.
    const onCall    = all.filter(ev => ev.onCall);
    const scheduled = all.filter(ev => !ev.onCall);

    const upcoming = scheduled.filter(ev => !hasPassed(ev)).sort(byDateAsc);
    const past     = scheduled.filter(hasPassed).sort(byDateDesc);

    // Home page — the next three.
    const preview = document.getElementById('eventPreview');
    if (preview) {
        preview.innerHTML = upcoming.length
            ? upcoming.slice(0, 3).map((ev, index) =>
                eventCardHTML(ev, { index, href: '/events?event=' + encodeURIComponent(ev.slug) + '#register' })).join('')
            : '<p class="events-empty">Next season\'s schedule is on its way. Join the mailing list below to hear it first.</p>';
    }

    // Events page — everything.
    const list = document.getElementById('upcomingList');
    if (list) {
        list.innerHTML = upcoming.map((ev, index) => eventCardHTML(ev, { index, href: '#register' })).join('');

        const empty = document.getElementById('upcomingEmpty');
        if (empty) empty.hidden = upcoming.length > 0;

        const pastList = document.getElementById('pastList');
        const pastSection = document.getElementById('past');
        const toggle = document.getElementById('pastToggle');
        const VISIBLE = 3;

        if (pastList && pastSection && past.length) {
            pastSection.hidden = false;
            pastList.innerHTML = past.map((ev, index) =>
                eventCardHTML(ev, { index, past: true, hidden: index >= VISIBLE })).join('');

            if (toggle && past.length > VISIBLE) {
                toggle.hidden = false;
                toggle.textContent = 'Show all ' + past.length + ' past events';
                toggle.addEventListener('click', () => {
                    const hiddenCards = $$('#pastList .event-card[hidden]');
                    if (hiddenCards.length) {
                        hiddenCards.forEach(card => { card.hidden = false; card.classList.add('is-visible'); });
                        toggle.textContent = 'Show fewer';
                    } else {
                        $$('#pastList .event-card').forEach((card, index) => { card.hidden = index >= VISIBLE; });
                        toggle.textContent = 'Show all ' + past.length + ' past events';
                        pastSection.scrollIntoView({ block: 'start', behavior: 'smooth' });
                    }
                });
            }
        }

        populateEventSelect(upcoming.concat(onCall));
        injectEventSchema(upcoming);
    }
}

/* ==========================================================================
   Live seat counts, for events with a `capacity`
   --------------------------------------------------------------------------
   The count comes from the same Apps Script that saves registrations, and that
   script is what actually refuses a booking when the event is full. Everything
   here is display, so if the count cannot be fetched the page falls back to
   "Limited to 80 seats" and the form still works.
   ========================================================================== */
const SEATS_POLL_MS = 30000;
const seatState = {};

function seatsLabel(seats) {
    if (seats.remaining <= 0) return 'Fully booked';
    return seats.remaining + ' of ' + seats.capacity + ' seats left';
}

function paintSeats() {
    $$('[data-seats-for]').forEach(el => {
        const seats = seatState[el.dataset.seatsFor];
        if (!seats) return;
        el.textContent = seatsLabel(seats);
        el.closest('.event-seats').dataset.state = seats.remaining <= 0 ? 'full' : 'open';
    });

    $$('[data-seats-cta]').forEach(link => {
        const seats = seatState[link.dataset.seatsCta];
        if (seats) link.hidden = seats.remaining <= 0;
    });

    const select = document.getElementById('eventChoice');
    if (select) {
        $$('option', select).forEach(option => {
            const seats = seatState[option.value];
            if (!seats) return;
            option.disabled = seats.remaining <= 0;
            option.textContent = option.dataset.label + ' — ' + seatsLabel(seats).toLowerCase();
        });
    }

    document.dispatchEvent(new CustomEvent('gcca:seats'));
}

async function refreshSeats() {
    try {
        const response = await fetch(CONFIG.api.registration + '?seats=1');
        const data = await response.json();
        if (!data || !data.seats) return;
        Object.assign(seatState, data.seats);
        paintSeats();
    } catch (error) {
        console.warn('[GCCA] Could not fetch seat counts:', error);
    }
}

function initSeats() {
    const all = Array.isArray(window.GCCA_EVENTS) ? window.GCCA_EVENTS : [];
    if (!CONFIG.api.registration || !all.some(ev => ev.capacity && !hasPassed(ev))) return;

    refreshSeats();
    window.setInterval(() => { if (!document.hidden) refreshSeats(); }, SEATS_POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSeats(); });
}

/* ==========================================================================
   Event registration and ticketing
   ========================================================================== */

/* Meals at general meetings are charged for everyone sitting down to eat,
   children included — except the very young, where the event sets `freeUnder`.
   Those are counted on the form so the kitchen knows the real number, and left
   out of the charge here. If the executive decides it should be one flat charge
   per household instead, change this to `() => 1` — nothing else moves. */
const mealCount = (adults, youth) => adults + youth;

/* Which cancellation terms apply, in the words of the policy page. Shown on the
   registration form so nobody agrees to a refund window they never saw. */
const REFUND_TERMS = {
    standard: 'Standard event: full refund if you cancel 7 or more days before, '
        + 'no refund within 48 hours of the event.',
    special: 'Special event: full refund 14 or more days before, 50% from 7 to 13 days, '
        + 'no refund within 7 days of the event.'
};

function initRegistration() {
    const form = $('#registrationForm');
    if (!form) return;

    const select    = $('#eventChoice');
    const adultQty  = $('#adultQty');
    const youthQty  = $('#youthQty');
    const littleQty = $('#littleQty');
    const littleField = $('#littleField');
    const littleHint  = $('[data-little-hint]');
    const orderEvent = $('#orderEvent');
    const totalEl   = $('#orderTotal');
    const totalLabel = $('#orderTotalLabel');
    const btnLabel  = $('#registerBtnLabel');
    const status    = $('[data-status]', form);
    const submitBtn = $('#registerBtn');

    const mealField = $('#mealField');
    const mealPriceEl = $('[data-meal-price]', form);
    const mealLineRow = $('[data-line-row="meal"]');
    const refundTerms = $('[data-refund-terms]');
    const nameField = $('#regName');
    const signature = $('#regSignature');
    const seatsNotice = $('#seatsNotice');
    const giftField = $('#giftField');
    const giftRows = $('#giftRows');

    /* The button is held off for two separate reasons: a save in progress, and
       not enough seats. A seat count arriving mid-save must not re-enable it. */
    let saving = false;
    let seatsBlocked = false;
    const syncSubmit = () => { if (submitBtn) submitBtn.disabled = saving || seatsBlocked; };
    const setSaving = (value) => { saving = value; syncSubmit(); };

    /* The age bands beside the two quantity boxes. Most events use the standard
       wording written into events.html, which is what we keep here to fall back
       to; an event carrying `ages` in events-data.js replaces it while chosen. */
    const ageHints = {};
    $$('[data-age-hint]', form).forEach(el => {
        ageHints[el.dataset.ageHint] = { el: el, standard: el.textContent };
    });

    // The signature is dated the day it is typed.
    $$('[data-signature-date]', form).forEach(el => { el.textContent = longDay(new Date()); });

    clearErrorOnInput(form);

    function clampQty(input) {
        const min = Number(input.min || 0);
        const max = Number(input.max || 20);
        let value = Math.round(Number(input.value) || 0);
        value = Math.min(max, Math.max(min, value));
        input.value = String(value);
        return value;
    }

    /* One name and boy/girl row per child, for events that give every child a
       gift. Rows are only added or taken off the end, so lowering the count by
       one does not wipe what was typed for the others. The inputs carry no
       `name`, so formData skips them; the submit handler collects them into a
       single list instead. They only exist while shown, which keeps their
       `required` from blocking every other event's form. */
    function giftRowHTML(n) {
        return '<div class="gift-row">' +
            '<div class="field">' +
            '<label for="giftName' + n + '">Child ' + n + '’s name <span class="req" aria-hidden="true">*</span></label>' +
            '<input type="text" id="giftName' + n + '" data-gift-name autocomplete="off" required>' +
            '<p class="field__error" data-error-for="giftName' + n + '"></p>' +
            '</div>' +
            '<div class="field">' +
            /* Every row's label reads the same on screen, so a screen reader is
               also told which child it belongs to. */
            '<label for="giftGender' + n + '"><span class="visually-hidden">Child ' + n + ': </span>Boy or girl? <span class="req" aria-hidden="true">*</span></label>' +
            '<select id="giftGender' + n + '" data-gift-gender required>' +
            '<option value="">Choose</option><option value="Boy">Boy</option><option value="Girl">Girl</option>' +
            '</select>' +
            '<p class="field__error" data-error-for="giftGender' + n + '"></p>' +
            '</div>' +
            '</div>';
    }

    function syncGiftRows(count) {
        if (!giftField || !giftRows) return;
        giftField.hidden = count < 1;
        while (giftRows.children.length > count) giftRows.lastElementChild.remove();
        while (giftRows.children.length < count) {
            giftRows.insertAdjacentHTML('beforeend', giftRowHTML(giftRows.children.length + 1));
        }
    }

    /* "Liam (Boy); Ava (Girl)" — one cell on the sheet, read by whoever buys
       and labels the gifts. */
    function giftList() {
        if (!giftRows) return '';
        return $$('.gift-row', giftRows).map(row => {
            const name = ($('[data-gift-name]', row).value || '').trim().replace(/[;()]/g, ' ').replace(/\s+/g, ' ');
            const gender = $('[data-gift-gender]', row).value;
            return name + ' (' + gender + ')';
        }).join('; ');
    }

    function currentOrder() {
        const option = select.selectedOptions[0];
        const pricing = option && select.value ? (option.dataset.pricing || 'free') : '';
        const adultPrice = option ? Number(option.dataset.adult || 0) : 0;
        const youthPrice = option ? Number(option.dataset.youth || 0) : 0;
        const mealPrice  = option ? Number(option.dataset.meal || 0) : 0;
        const tier = option && select.value ? (option.dataset.tier || 'standard') : '';
        const freeUnder = option ? Number(option.dataset.freeUnder || 0) : 0;
        const childGifts = !!option && !!select.value && option.dataset.childGifts === 'yes';
        const adults = clampQty(adultQty);
        const youth  = clampQty(youthQty);
        // Only counted where the event actually offers it, so a stale number
        // left in the box cannot follow the visitor to the next event.
        const littles = littleQty && freeUnder > 0 ? clampQty(littleQty) : 0;

        const mealChoice = $('input[name="meal"]:checked', form);
        const wantsMeal = mealPrice > 0 && !!mealChoice && mealChoice.value === 'yes';
        const meals = wantsMeal ? mealCount(adults, youth) : 0;

        return {
            slug: select.value,
            name: option ? (option.dataset.name || '') : '',
            date: option ? (option.dataset.date || '') : '',
            iso:  option ? (option.dataset.iso || '') : '',
            pricing, adults, youth, adultPrice, youthPrice, tier,
            mealPrice, wantsMeal, meals, littles, freeUnder, childGifts,
            ages: {
                adult: option ? (option.dataset.adultAges || '') : '',
                youth: option ? (option.dataset.youthAges || '') : ''
            },
            total: adults * adultPrice + youth * youthPrice + meals * mealPrice
        };
    }

    function render() {
        const order = currentOrder();
        const lineAdults = $('[data-line="adults"]');
        const lineYouth  = $('[data-line="youth"]');
        const lineMeal   = $('[data-line="meal"]');

        const seats = order.slug ? seatState[order.slug] : null;
        const isFull = !!seats && seats.remaining <= 0;
        const tooMany = !!seats && !isFull && order.adults + order.youth > seats.remaining;
        seatsBlocked = isFull || tooMany;
        syncSubmit();
        if (seatsNotice) {
            seatsNotice.hidden = !seatsBlocked;
            seatsNotice.textContent = isFull
                ? 'This event is fully booked, so registration is closed.'
                : tooMany
                    ? 'Only ' + seats.remaining + (seats.remaining === 1 ? ' seat is' : ' seats are') + ' left. Please lower your numbers.'
                    : '';
        }

        // Age bands for the event in hand, standard wording for everything else.
        Object.keys(ageHints).forEach(key => {
            const hint = ageHints[key];
            const band = order.slug ? order.ages[key] : '';
            hint.el.textContent = band ? '(' + band + ')' : hint.standard;
        });

        /* The under-age box only belongs on screen for events that feed the
           little ones free, and it names the age the event actually sets. */
        if (littleField) {
            littleField.hidden = !(order.freeUnder > 0);
            if (littleField.hidden) {
                if (littleQty) littleQty.value = '0';
            } else if (littleHint) {
                littleHint.textContent = (order.freeUnder - 1) + ' and under';
            }
        }

        // A gift row per child, only for events that give gifts.
        syncGiftRows(order.childGifts ? order.youth : 0);

        // The meal choice only belongs on screen for events that offer one.
        if (mealField) {
            mealField.hidden = !(order.mealPrice > 0);
            if (mealField.hidden) {
                const off = $('input[name="meal"][value="no"]', form);
                if (off) off.checked = true;
            } else if (mealPriceEl) {
                mealPriceEl.textContent = money(order.mealPrice);
            }
            /* Say it where the charge is agreed to, not only beside the box. */
            const freeNote = $('[data-meal-free-note]', form);
            if (freeNote) {
                freeNote.hidden = !(order.freeUnder > 0);
                freeNote.textContent = order.freeUnder > 0
                    ? ' — ' + (order.freeUnder - 1) + ' and under eat free'
                    : '';
            }
        }
        // Which refund window this booking falls under.
        if (refundTerms) {
            refundTerms.textContent = REFUND_TERMS[order.tier] || '';
            refundTerms.hidden = !order.tier;
        }

        /* Worth a line of its own even at no charge: it is the only place the
           registration shows the little ones were counted. */
        const littleLineRow = $('[data-line-row="little"]');
        const lineLittle = $('[data-line="little"]');
        if (littleLineRow) littleLineRow.hidden = order.littles < 1;
        if (lineLittle && order.littles > 0) {
            lineLittle.textContent = order.littles + ' eating free';
        }

        if (mealLineRow) mealLineRow.hidden = !order.wantsMeal;
        if (lineMeal && order.wantsMeal) {
            lineMeal.textContent = order.meals + ' × ' + money(order.mealPrice)
                + ' = ' + money(order.meals * order.mealPrice);
        }

        if (!order.slug) {
            orderEvent.textContent = 'No event selected yet.';
            lineAdults.textContent = '—';
            lineYouth.textContent = '—';
            totalLabel.textContent = 'Total';
            totalEl.textContent = money(0);
            btnLabel.textContent = 'Complete registration';
            return;
        }

        orderEvent.textContent = order.name + (order.date ? ' · ' + order.date : '');

        const priced = order.pricing === 'paid';
        lineAdults.textContent = priced
            ? order.adults + ' × ' + money(order.adultPrice) + ' = ' + money(order.adults * order.adultPrice)
            : order.adults + ' attending';

        lineYouth.textContent = priced
            ? order.youth + ' × ' + money(order.youthPrice) + ' = ' + money(order.youth * order.youthPrice)
            : order.youth + ' attending';

        // A free meeting stops being free once meals are added to it.
        if (order.pricing === 'free' && order.total === 0) {
            totalLabel.textContent = 'This event is free';
            totalEl.textContent = 'Free';
            btnLabel.textContent = 'Confirm your RSVP';
        } else if (order.pricing === 'tba') {
            totalLabel.textContent = 'Cost';
            totalEl.textContent = 'TBD';
            btnLabel.textContent = 'Register your interest';
        } else {
            totalLabel.textContent = 'Total (' + CONFIG.currency + ')';
            totalEl.textContent = money(order.total);
            btnLabel.textContent = order.total > 0 ? 'Pay ' + money(order.total) : 'Add at least one ticket';
        }

        if (isFull) btnLabel.textContent = 'Fully booked';
        else if (tooMany) btnLabel.textContent = 'Not enough seats left';
    }

    document.addEventListener('gcca:seats', render);
    select.addEventListener('change', () => { setStatus(status, ''); render(); });
    [adultQty, youthQty, littleQty].filter(Boolean).forEach(input => input.addEventListener('input', render));
    $$('input[name="meal"]', form).forEach(input => input.addEventListener('change', render));

    $$('.qty button').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input) return;
            input.value = String(Number(input.value || 0) + Number(btn.dataset.step));
            clampQty(input);
            render();
        });
    });

    // Pre-select an event from ?event=slug or from a card link
    const requested = new URLSearchParams(window.location.search).get('event');
    if (requested && $$('option', select).some(o => o.value === requested)) {
        select.value = requested;
    }

    document.addEventListener('click', (event) => {
        const link = event.target.closest('[data-event-select]');
        if (!link) return;
        select.value = link.dataset.eventSelect;
        setStatus(status, '');
        render();
        window.setTimeout(() => select.focus({ preventScroll: true }), 400);
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (seatsBlocked || !validateForm(form)) return;

        const order = currentOrder();
        if (order.adults + order.youth < 1) {
            setStatus(status, 'Add at least one ticket before registering.', 'error');
            return;
        }

        if (!signatureIsValid(form, signature, nameField)) return;

        const payload = Object.assign(formData(form), {
            type: 'registration',
            eventSlug: order.slug,
            eventName: order.name,
            eventDate: order.date,
            eventDateISO: order.iso,
            adults: order.adults,
            youth: order.youth,
            /* Not charged for, but the kitchen needs the number. */
            littles: order.littles,
            giftList: order.childGifts ? giftList() : '',
            meals: order.meals,
            mealPrice: order.mealPrice,
            mealTotal: order.meals * order.mealPrice,
            refundTier: order.tier,
            total: order.total,
            signedAt: new Date().toISOString(),
            currency: CONFIG.currency,
            paymentLink: CONFIG.payments.paymentLinks[order.slug] || '',
            successUrl: window.location.origin + window.location.pathname + '?registration=success',
            cancelUrl:  window.location.origin + window.location.pathname + '?registration=cancelled#register'
        });

        /* Anything with money on it — tickets, or a free meeting with meals
           added — gets a Square payment link. The link is fetched BEFORE the
           registration is saved so the Square order reference can be saved
           with it, and the registration is saved BEFORE anyone is sent off to
           pay. Do it the other way round and a completed payment can leave no
           record on this side at all. */
        let checkout = null;
        if (order.total > 0) {
            setSaving(true);
            checkout = await createCheckout(payload, status);
            setSaving(false);
            if (checkout) {
                payload.squareOrder = checkout.orderId || '';
                payload.processingFee = checkout.fee || 0;
                payload.total = checkout.total;      // what they actually pay, fee included
            }
        }

        // Free event, price not announced, or paid-but-offline → record the RSVP.
        if (!CONFIG.api.registration) {
            console.info('[GCCA] Registration payload:', payload);
            setStatus(status, NOT_WIRED + 'registration — your RSVP was logged to the console instead.', 'notice');
            return;
        }

        setSaving(true);
        setStatus(status, 'Saving your spot…', 'working');

        try {
            await postJSON(CONFIG.api.registration, payload);
            if (seatState[order.slug]) refreshSeats();

            /* Saved. Now — and only now — hand them to Square to pay. */
            if (checkout) {
                setStatus(status, 'Taking you to secure checkout…', 'working');
                window.location.assign(checkout.url);
                return;
            }

            form.reset();
            render();
            let message = 'You\'re registered. Check your email for confirmation — see you there.';
            let title = 'You\'re registered';
            if (order.pricing === 'tba') {
                title = 'Interest registered';
                message = 'We\'ll email you as soon as tickets go on sale.';
            } else if (order.total > 0) {
                title = 'Registration received';
                message = 'The executive will be in touch to confirm your spot and how to pay '
                    + money(order.total) + '.';
            }
            setStatus(status, message, 'success');
            showConfirmation(title, message, [
                ['Event', order.name],
                ['Date', order.date],
                ['Attending', order.adults + ' adult' + (order.adults === 1 ? '' : 's')
                    + (order.youth ? ', ' + order.youth + ' child' + (order.youth === 1 ? '' : 'ren') : '')
                    + (order.littles ? ', ' + order.littles + ' eating free' : '')],
                ['Meals', order.meals ? String(order.meals) : ''],
                ['Gifts for', payload.giftList],
                ['Total', order.total > 0 ? money(order.total) : 'Free']
            ]);
        } catch (error) {
            console.error(error);
            /* Someone else took the seats between the last count and this save.
               Nothing was saved, and no payment was started. */
            if (error.code === 'seats') {
                setStatus(status, error.message, 'error');
                refreshSeats();
            } else {
                setStatus(status, 'We couldn\'t save that. Please try again, or email gccacalgary@gmail.com.', 'error');
            }
        } finally {
            setSaving(false);
        }
    });

    render();
}

/* ==========================================================================
   Messages after returning from a hosted checkout
   ========================================================================== */
function initReturnMessages() {
    const params = new URLSearchParams(window.location.search);

    const cases = [
        { key: 'registration', target: '#registrationForm [data-status]',
            title: 'Payment received',
            success: 'You\'re registered and paid. Square has emailed your receipt.',
            cancelled: 'Checkout was cancelled and nothing was charged. Your registration is saved, so the executive can still take payment another way.' },
        { key: 'membership', target: '#membershipForm [data-status]',
            title: 'Membership paid',
            success: 'Your membership is paid. Square has emailed your receipt, and the treasurer will confirm shortly.',
            cancelled: 'Checkout was cancelled and nothing was charged. Your application is saved, so the treasurer can still take payment another way.' }
    ];

    cases.forEach(item => {
        const value = params.get(item.key);
        if (!value) return;
        const el = $(item.target);
        if (!el) return;

        setStatus(el, value === 'success' ? item.success : item.cancelled,
            value === 'success' ? 'success' : 'notice');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });

        /* Coming back from a payment page, a popup is the clearest possible
           signal that the money went through. A cancellation stays inline —
           it is not something to celebrate with a dialog. */
        if (value === 'success') {
            showConfirmation(item.title, item.success);
        }
    });
}

/* ==========================================================================
   Culture page tabs
   ========================================================================== */
function initTabs() {
    $$('[data-tabs]').forEach(group => {
        const tabs = $$('[role="tab"]', group);
        if (!tabs.length) return;

        function activate(tab, setFocus = true) {
            tabs.forEach(item => {
                const selected = item === tab;
                item.setAttribute('aria-selected', String(selected));
                item.tabIndex = selected ? 0 : -1;
                const panel = document.getElementById(item.getAttribute('aria-controls'));
                if (panel) panel.hidden = !selected;
            });
            if (setFocus) tab.focus();
        }

        tabs.forEach(tab => {
            tab.addEventListener('click', () => activate(tab, false));
            tab.addEventListener('keydown', (event) => {
                const index = tabs.indexOf(tab);
                let next = null;

                if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
                else if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
                else if (event.key === 'Home') next = tabs[0];
                else if (event.key === 'End') next = tabs[tabs.length - 1];

                if (next) {
                    event.preventDefault();
                    activate(next);
                }
            });
        });

        // Deep links: culture.html#music opens the matching tab.
        const hash = window.location.hash.replace('#', '');
        if (hash) {
            const match = tabs.find(tab => tab.id === 'tab-' + hash);
            if (match) activate(match, false);
        }

        // Tiles at the top of the page link to #food, #music, and so on.
        $$('a[href^="#"]').forEach(link => {
            const target = link.getAttribute('href').slice(1);
            const match = tabs.find(tab => tab.id === 'tab-' + target);
            if (!match) return;
            link.addEventListener('click', () => activate(match, false));
        });
    });
}

/* ==========================================================================
   Photo lightbox

   Every tile inside [data-lightbox] opens the same <dialog> full screen.
   The picture shown is the tile's own <img> at full size — the gallery files
   are already the full-resolution copies, scaled down by CSS in the grid, so
   opening one costs no extra download.

   Native <dialog> with showModal(): the browser handles the backdrop, the
   focus trap and Escape, which is a great deal less to get wrong than a
   hand-built modal.
   ========================================================================== */
function initLightbox() {
    /* One viewer, any number of galleries. The Carifest page has a single grid
       of photographs; the events pages have one flyer strip per event card.
       Each gallery pages within itself, so the arrows never wander from one
       event's flyers into another's. */
    const TILES = '.cf-tile, [data-lightbox-tile]';
    const galleries = $$('[data-lightbox]');
    const box = $('#lightbox');
    if (!galleries.length || !box || typeof box.showModal !== 'function') return;

    const view = $('.lightbox__img', box);
    // Only on the events pages; the Carifest viewer has no such link.
    const openFull = $('[data-lightbox-open]', box);

    let tiles = [];
    let current = 0;

    const show = (index) => {
        if (!tiles.length) return;
        /* Wraps both ways, so the arrows never dead-end. */
        current = (index + tiles.length) % tiles.length;
        const img = tiles[current].querySelector('img');
        if (!img) return;
        view.src = img.currentSrc || img.src;
        view.alt = img.alt || '';
        if (openFull) openFull.href = view.src;
    };

    galleries.forEach(gallery => {
        const own = $$(TILES, gallery);
        own.forEach(tile => {
            tile.addEventListener('click', () => {
                /* Read the gallery again rather than trusting the set captured
                   at startup: a flyer whose file is missing takes its own tile
                   out of the row, and paging must not walk onto a tile that is
                   no longer in the page. */
                tiles = $$(TILES, gallery);
                syncNav();
                show(tiles.indexOf(tile));
                box.showModal();
            });
        });
    });

    /* A gallery down to a single image has nothing to page through. */
    const syncNav = () => {
        $$('.lightbox__nav', box).forEach(btn => { btn.hidden = tiles.length < 2; });
    };

    /* True full screen — the dialog already covers the viewport, this takes
       the browser's own chrome out of the way as well. Feature-detected:
       iOS Safari has no Element.requestFullscreen, so there the button is
       simply not shown and the viewer behaves exactly as before. */
    const fullBtn = $('[data-lightbox-full]', box);
    const canFullscreen = !!(box.requestFullscreen || box.webkitRequestFullscreen);

    if (!canFullscreen) {
        fullBtn.hidden = true;
    } else {
        const icon = fullBtn.querySelector('use');

        const syncFullBtn = () => {
            const on = document.fullscreenElement === box;
            icon.setAttribute('href', on ? '#i-collapse' : '#i-expand');
            fullBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'View full screen');
        };

        fullBtn.addEventListener('click', () => {
            if (document.fullscreenElement === box) document.exitFullscreen();
            else (box.requestFullscreen || box.webkitRequestFullscreen).call(box);
        });

        document.addEventListener('fullscreenchange', syncFullBtn);

        /* Closing while still full screen would leave the browser stuck there
           with the page behind it. */
        box.addEventListener('close', () => {
            if (document.fullscreenElement === box) document.exitFullscreen();
        });
    }

    $('[data-lightbox-close]', box).addEventListener('click', () => box.close());
    $('[data-lightbox-prev]', box).addEventListener('click', () => show(current - 1));
    $('[data-lightbox-next]', box).addEventListener('click', () => show(current + 1));

    box.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); show(current - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); show(current + 1); }
    });

    /* Clicking the empty space around the photo closes it. The photo itself
       and the three buttons are excluded, or the viewer would shut whenever
       someone reached for Next. */
    box.addEventListener('click', (e) => {
        if (e.target.closest('.lightbox__img, .lightbox__close, .lightbox__nav, .lightbox__full, .lightbox__open')) return;
        box.close();
    });

    /* Send focus back to the tile the visitor opened, not to the top of the
       page — otherwise closing the viewer loses their place in the grid. */
    /* The blank the viewer rests on. Restoring this rather than removing the
       attribute frees the previous photograph without ever leaving the
       element src-less. */
    const BLANK = view.getAttribute('src');

    box.addEventListener('close', () => {
        if (BLANK) view.setAttribute('src', BLANK);
        else view.removeAttribute('src');
        if (tiles[current]) tiles[current].focus();
    });
}

/* ==========================================================================
   Click-to-load video

   The page ships a poster and a play button. Only when someone presses it do
   we build the YouTube iframe — so a visitor who never watches the video
   never talks to Google at all, and the page keeps its own load time.

   youtube-nocookie.com, and rel=0 so the panel of suggestions at the end
   stays inside the channel rather than offering whatever YouTube likes.
   ========================================================================== */
function initVideoFacades() {
    $$('.vidfacade').forEach(facade => {
        facade.addEventListener('click', () => {
            const id = facade.getAttribute('data-video');
            if (!id) return;

            const frame = document.createElement('iframe');
            /* enablejsapi lets us post a pause command to the player when it
               scrolls out of view. It costs nothing — no YouTube script is
               loaded, we just talk to the iframe that is already here. */
            /* playsinline so iOS plays the video in the frame it was tapped in
               rather than throwing it into the native fullscreen player. */
            frame.src = 'https://www.youtube-nocookie.com/embed/'
                + encodeURIComponent(id) + '?autoplay=1&rel=0&playsinline=1&enablejsapi=1';
            frame.title = facade.getAttribute('aria-label') || 'Video';
            frame.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
            frame.allowFullscreen = true;
            frame.referrerPolicy = 'strict-origin-when-cross-origin';

            /* The button is replaced outright rather than filled: a button
               that still wrapped the player would swallow the clicks meant
               for YouTube's own controls. */
            facade.replaceWith(frame);
            frame.focus();
            watchVideo(frame);
        }, { once: true });
    });
}

/* ==========================================================================
   Hear it said — Creolese pronunciation

   One shared Audio object rather than one per word. Two reasons: pressing a
   second button should interrupt the first rather than talk over it, and a
   page with eight <audio> elements pre-loads eight files nobody asked for.
   Nothing is fetched until a button is pressed.
   ========================================================================== */
function initSayIt() {
    const buttons = $$('[data-say]');
    if (!buttons.length) return;

    const SLOW = 0.7;
    const VOL_KEY = 'gcca.say.volume';
    const MUTE_KEY = 'gcca.say.muted';

    const player = new Audio();
    const players = $$('.say-player');      /* the browser's own players */
    let current = null;                     /* button driving the shared player */
    let stallTimer = null;
    let frame = null;

    /* ---- volume, shared by the compact buttons and the full players ---- */
    const store = (key, value) => {
        try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
    };
    const recall = (key) => {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    };

    /* Clips start at a third of full volume. Someone reading a glossary is
       not expecting sound at all, and a voice at 100% out of nowhere makes
       people close the tab rather than press the next word. They can turn it
       up, and that choice is remembered.

       Read with an explicit isFinite check rather than `|| DEFAULT`: a stored
       volume of exactly 0 is falsy, so the shorter form would silently undo
       someone deliberately turning the sound all the way down. */
    const DEFAULT_VOLUME = 0.35;
    const saved = parseFloat(recall(VOL_KEY));
    let volume = isFinite(saved) ? Math.min(1, Math.max(0, saved)) : DEFAULT_VOLUME;
    let muted = recall(MUTE_KEY) === '1';

    const applyVolume = () => {
        player.volume = volume;
        player.muted = muted;
        players.forEach(el => { el.volume = volume; el.muted = muted; });
    };

    /* ---- the progress ring ---- */
    const drawRing = () => {
        if (!current) return;
        const through = player.duration ? player.currentTime / player.duration : 0;
        current.style.setProperty('--p', String(Math.min(1, through)));
        frame = window.requestAnimationFrame(drawRing);
    };
    const stopRing = () => {
        if (frame) window.cancelAnimationFrame(frame);
        frame = null;
        if (current) current.style.setProperty('--p', '0');
    };

    const clear = () => {
        clearTimeout(stallTimer);
        stopRing();
        if (current) {
            current.removeAttribute('data-playing');
            const row = current.closest('.say-row');
            if (row) $$('.say-slow', row).forEach(b => b.removeAttribute('data-playing'));
        }
        current = null;
    };

    const fail = () => {
        const button = current;
        clear();
        if (button) {
            button.setAttribute('data-error', '');
            button.setAttribute('title', 'Sorry — that recording could not be played.');
        }
    };

    player.addEventListener('ended', clear);
    player.addEventListener('pause', clear);
    player.addEventListener('error', fail);
    player.addEventListener('playing', () => clearTimeout(stallTimer));

    /* Only one thing makes noise at a time, whichever control started it. */
    const silenceEverythingElse = (except) => {
        players.forEach(el => { if (el !== except && !el.paused) el.pause(); });
        if (except !== player && !player.paused) player.pause();
    };

    const play = (src, rate, button, slowButton) => {
        if (current === button && player.playbackRate === rate && !player.paused) {
            player.pause();
            return;
        }

        silenceEverythingElse(player);
        clear();
        button.removeAttribute('data-error');
        button.removeAttribute('title');
        current = button;
        button.setAttribute('data-playing', '');
        if (slowButton) slowButton.setAttribute('data-playing', '');

        player.src = src;
        player.currentTime = 0;
        player.playbackRate = rate;
        /* Keep the voice at its natural pitch when slowed — without this a
           0.7x replay sounds like a different, deeper person, which is no
           use to anyone trying to learn how a word is said. */
        if ('preservesPitch' in player) player.preservesPitch = true;
        if ('webkitPreservesPitch' in player) player.webkitPreservesPitch = true;
        applyVolume();

        clearTimeout(stallTimer);
        stallTimer = setTimeout(fail, 6000);

        const started = player.play();
        if (started && typeof started.catch === 'function') started.catch(fail);
        stopRing();
        frame = window.requestAnimationFrame(drawRing);
    };

    buttons.forEach(button => {
        const row = button.closest('.say-row');
        const slow = row ? $('.say-slow', row) : null;
        button.addEventListener('click', () => play(button.getAttribute('data-say'), 1, button, null));
        if (slow) {
            slow.addEventListener('click', () =>
                play(slow.getAttribute('data-say-slow'), SLOW, button, slow));
        }
    });

    /* ---- the full player, revealed per word ---- */
    $$('.say-more').forEach(toggle => {
        const panel = document.getElementById(toggle.getAttribute('aria-controls'));
        if (!panel) return;
        toggle.addEventListener('click', () => {
            const open = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', String(!open));
            panel.hidden = open;
            if (!open) { panel.volume = volume; panel.muted = muted; }
            else if (!panel.paused) panel.pause();
        });
    });

    /* Starting a full player silences the compact one, and vice versa. */
    players.forEach(el => {
        el.addEventListener('play', () => silenceEverythingElse(el));
    });

    /* ---- volume control ---- */
    const bar = $('.say-volume');
    if (bar) {
        const slider = $('.say-volume__slider', bar);
        const mute = $('.say-volume__mute', bar);
        const icon = mute.querySelector('use');

        const sync = () => {
            slider.value = String(volume);
            mute.setAttribute('aria-pressed', String(muted));
            mute.setAttribute('aria-label', muted ? 'Unmute pronunciation clips' : 'Mute pronunciation clips');
            icon.setAttribute('href', (muted || volume === 0) ? '#i-volume-off' : '#i-volume');
            applyVolume();
        };

        slider.addEventListener('input', () => {
            volume = Number(slider.value);
            if (volume > 0) muted = false;
            store(VOL_KEY, String(volume));
            store(MUTE_KEY, muted ? '1' : '0');
            sync();
        });

        mute.addEventListener('click', () => {
            muted = !muted;
            store(MUTE_KEY, muted ? '1' : '0');
            sync();
        });

        bar.hidden = false;   /* only now is it a control rather than decoration */
        sync();
    } else {
        applyVolume();
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden') return;
        player.pause();
        players.forEach(el => el.pause());
    });
}

/* ==========================================================================
   Stop video that has scrolled away

   Sound coming from a player the visitor can no longer see is the web at
   its most irritating — they end up hunting the tab for the source. Once a
   video is mostly off screen it pauses. It does not resume on the way back:
   restarting audio nobody asked for a second time is the same rudeness.

   Two kinds of player need two mechanisms:

   - our own <video> elements just get .pause();
   - a YouTube embed is a cross-origin document we cannot touch directly, so
     we post it the pause command its iframe API already understands. That
     needs `enablejsapi=1` on the embed URL, which initVideoFacades sets, and
     it loads none of YouTube's own JavaScript.
   ========================================================================== */
const YT_ORIGIN = 'https://www.youtube-nocookie.com';
let videoWatcher = null;

function pauseVideoElement(el) {
    if (el.tagName === 'VIDEO') {
        if (!el.paused) el.pause();
        return;
    }
    /* Targeted at YouTube's origin rather than '*', so the message is not
       broadcast to whatever else might be listening. */
    if (el.contentWindow) {
        el.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
            YT_ORIGIN
        );
    }
}

function watchVideo(el) {
    if (videoWatcher) videoWatcher.observe(el);
}

function initVideoAutoPause() {
    if (!('IntersectionObserver' in window)) return;

    /* A quarter visible still counts as watching — someone reading the copy
       beside a tall player should not have it cut out on them. Below that
       they have moved on. */
    videoWatcher = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) pauseVideoElement(entry.target);
        });
    }, { threshold: 0.25 });

    $$('video').forEach(el => videoWatcher.observe(el));

    /* Leaving the tab should stop it too. Browsers pause <video> on their
       own here, but an embedded player keeps going. */
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden') return;
        $$('video, .vidframe iframe, .feature-split__media iframe').forEach(pauseVideoElement);
    });
}

/* ==========================================================================
   From Guyana to Calgary

   Runs the route once, the first time the row comes into view. All of the
   timing lives in the stylesheet; this only decides when to start it.

   `is-armed` is added straight away and is the only thing that hides the
   stops. If this file never loads, or throws before this point, the row is
   simply there — never blank.
   ========================================================================== */
function initJourney() {
    const row = $('.journey');
    if (!row) return;

    row.classList.add('is-armed');

    if (!('IntersectionObserver' in window)) {
        row.classList.add('is-running');
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            observer.unobserve(entry.target);
            entry.target.classList.add('is-running');
        });
    }, { threshold: 0.35 });

    observer.observe(row);
}

/* ==========================================================================
   Photo strip

   The seamless loop needs the photos present twice, so the second set slides
   into place exactly as the first leaves. Doing that here rather than in the
   markup means the page carries one copy of the list: editing the strip is
   editing eight lines, not sixteen kept in sync by hand.

   The clones are hidden from assistive technology — a screen reader should
   hear each photo once, not twice.
   ========================================================================== */
function initPhotoStrip() {
    document.querySelectorAll('[data-strip]').forEach(strip => {
        const track = strip.querySelector('.strip__track');
        if (!track) return;

        const items = Array.from(track.children);
        if (!items.length) return;

        /* Speed follows the number of photos, so the band moves at the same
           pace whatever it holds. */
        track.style.setProperty('--strip-count', String(items.length));

        items.forEach(item => {
            const copy = item.cloneNode(true);
            copy.setAttribute('aria-hidden', 'true');
            track.appendChild(copy);
        });
    });

    pauseStripsOffscreen();
}

/* A marquee that keeps running after it has scrolled past is work the
   browser does for nobody — it costs battery on a phone and it is the kind
   of thing that makes a page feel heavy without anyone being able to say
   why. Each band stops when it leaves the viewport and picks up where it
   left off when it comes back. */
function pauseStripsOffscreen() {
    const strips = $$('[data-strip]');
    if (!strips.length || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            entry.target.toggleAttribute('data-paused', !entry.isIntersecting);
        });
    }, { rootMargin: '120px 0px' });

    strips.forEach(strip => observer.observe(strip));

    /* Switching tabs should stop them too — a background tab still runs CSS
       animations in some browsers. */
    document.addEventListener('visibilitychange', () => {
        const hidden = document.visibilityState === 'hidden';
        strips.forEach(strip => {
            if (hidden) strip.setAttribute('data-paused', '');
            /* On return, the observer's own state is authoritative, so only
               clear the flag for bands that are actually on screen. */
            else if (strip.getBoundingClientRect().top < window.innerHeight) {
                strip.removeAttribute('data-paused');
            }
        });
    });
}

/* ==========================================================================
   Scroll-driven motion — parallax banners and reading progress

   Both hang off one scroll listener and one requestAnimationFrame, rather than
   each adding their own. Scroll handlers that write to the DOM directly are
   the classic way to make a page feel worse than no animation at all.

   Anyone who has asked for reduced motion gets neither.
   ========================================================================== */
function initScrollMotion() {
    const root = document.documentElement;
    root.setAttribute('data-motion', 'starting');

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        root.setAttribute('data-motion', 'reduced');
        return;
    }

    const banners = Array.from(document.querySelectorAll('.banner__bg'));

    /* Only long pages earn a progress bar. On a short page it would sit at
       full width the moment you arrived, which says nothing. */
    let bar = null;
    if (root.scrollHeight > window.innerHeight * 2.5
        && document.querySelector('.doc-body, .policy')) {
        bar = document.createElement('div');
        bar.className = 'read-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);
    }

    if (!banners.length && !bar) {
        root.setAttribute('data-motion', 'nothing-to-move');
        return;
    }

    let ticking = false;

    const paint = () => {
        ticking = false;

        if (bar) {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            const through = max > 0 ? Math.min(1, window.scrollY / max) : 0;
            bar.style.transform = 'scaleX(' + through.toFixed(4) + ')';
        }

        banners.forEach(bg => {
            const box = bg.getBoundingClientRect();
            if (box.bottom < 0 || box.top > window.innerHeight) return;   // off screen

            /* How far the banner has travelled through the viewport, -1 to 1.
               The image shifts a fraction of that, so it lags the page. */
            const progress = (box.top + box.height / 2 - window.innerHeight / 2)
                / (window.innerHeight / 2 + box.height / 2);
            const img = bg.firstElementChild;
            if (img) img.style.transform = 'translate3d(0,' + (progress * 9).toFixed(2) + '%,0)';
        });
    };

    const onScroll = () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(paint);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    paint();
    root.setAttribute('data-motion', 'on:' + banners.length + (bar ? '+bar' : ''));
}

/* ==========================================================================
   Landing on a #section from another page

   The browser jumps to the anchor as soon as the HTML is parsed — before the
   photos above it have loaded and claimed their space. Those images then push
   the target hundreds of pixels further down, leaving the visitor stranded
   near the top of a page they were sent into the middle of.

   So once everything has loaded, aim again. If the visitor has already started
   scrolling themselves, leave them alone — yanking the page out from under
   someone is worse than landing in the wrong place.
   ========================================================================== */
function initHashLanding() {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;

    const target = document.getElementById(id);
    if (!target) return;

    let userMoved = false;
    const noteUserMoved = () => { userMoved = true; };
    ['wheel', 'touchstart', 'keydown'].forEach(type =>
        window.addEventListener(type, noteUserMoved, { passive: true, once: true }));

    const settle = () => {
        window.setTimeout(() => {
            if (userMoved) return;
            /* Only correct a genuine miss. The offset allows for the sticky
               header, which scroll-padding-top already accounts for. */
            const off = target.getBoundingClientRect().top;
            /* Instant, not smooth. This is correcting a landing the visitor
               already asked for — animating them down from the top would be
               slower, and the stylesheet's smooth scrolling is also throttled
               in background tabs, which would leave the fix silently doing
               nothing. */
            if (Math.abs(off) > 140) target.scrollIntoView({ block: 'start', behavior: 'instant' });
        }, 140);
    };

    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle, { once: true });
}

/* ==========================================================================
   News from Guyana

   Headlines come from /api/news, which reads three Guyanese feeds server-side
   — the browser cannot fetch them directly, they send no CORS headers.

   The section is marked hidden in the markup and only revealed once headlines
   actually arrive. If the outlets are down, or the site is on hosting without
   serverless functions, visitors simply never see it rather than being shown
   an empty panel or an error about somebody else's server.
   ========================================================================== */
function relativeDay(iso) {
    if (!iso) return '';
    const then = new Date(iso);
    if (isNaN(then)) return '';

    const hours = (Date.now() - then.getTime()) / 36e5;
    if (hours < 1) return 'Just now';
    if (hours < 24) return Math.round(hours) + ' hour' + (Math.round(hours) === 1 ? '' : 's') + ' ago';
    const days = Math.round(hours / 24);
    if (days < 7) return days + ' day' + (days === 1 ? '' : 's') + ' ago';
    return then.toLocaleDateString('en-CA', { day: 'numeric', month: 'long' });
}

async function initNews() {
    const section = $('[data-news]');
    const list = $('#newsList');
    if (!section || !list) return;

    let data;
    try {
        const response = await fetch('/api/news', { headers: { 'Accept': 'application/json' } });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        data = await response.json();
    } catch (error) {
        console.info('[GCCA] News unavailable, section left hidden:', error.message);
        return;
    }

    const items = (data && data.items) || [];
    if (!items.length) return;

    /* Headline, one line, link out — never the article itself. Every link
       leaves the site, so it opens in a new tab and says where it is going. */
    /* Only the first render animates in on scroll. A page turn is a direct
       response to a button press: those cards must be there immediately,
       not wait on an IntersectionObserver that fires a frame later. */
    let firstDraw = true;

    const card = (item, index) =>
        '<article class="news-card' + (firstDraw ? ' reveal' : '') +
        '" data-delay="' + (index % 3) + '"' +
        ' data-source="' + esc(item.source) + '">' +
        '<span class="news-card__source">' + esc(item.source) +
        '<svg width="13" height="13" aria-hidden="true"><use href="#i-external"/></svg></span>' +
        '<h3 class="news-card__title">' +
        '<a href="' + esc(item.link) + '" target="_blank" rel="noopener noreferrer">' +
        esc(item.title) + '</a></h3>' +
        (item.snippet ? '<p class="news-card__text">' + esc(item.snippet) + '</p>' : '') +
        '<span class="news-card__time">' + esc(relativeDay(item.published)) + '</span>' +
        '</article>';

    let sourceFilter = 'all';

    /* Three at a time, as in the design. The rest are a page turn away
       rather than a wall of nine. */
    const PER_PAGE = 3;
    let page = 0;

    const pager = $('[data-news-pager]');
    const prevBtn = $('[data-news-prev]');
    const nextBtn = $('[data-news-next]');
    const pageLabel = $('[data-news-page]');

    const matching = () => {
        const term = newsSearchTerm();
        return items.filter(item => {
            if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
            if (!term) return true;
            return (item.title + ' ' + (item.snippet || '') + ' ' + item.source)
                .toLowerCase().includes(term);
        });
    };

    const draw = () => {
        const shown = matching();
        const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));

        /* Filtering or searching can leave the current page past the end. */
        if (page > pages - 1) page = pages - 1;
        if (page < 0) page = 0;

        const slice = shown.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
        list.innerHTML = slice.map(card).join('');

        const empty = $('[data-news-empty]');
        if (empty) empty.hidden = shown.length > 0;

        /* No controls when everything already fits on one page — three
           headlines with a dead pair of arrows beside them looks broken. */
        if (pager) {
            pager.hidden = pages < 2;
            if (pages > 1) {
                prevBtn.disabled = page === 0;
                nextBtn.disabled = page === pages - 1;
                pageLabel.textContent = (page + 1) + ' / ' + pages;
            }
        }

        if (firstDraw) {
            observeReveals(list);   /* these arrived after initReveal ran */
            firstDraw = false;
        }
        return shown.length;
    };

    const turn = (by) => {
        const pages = Math.max(1, Math.ceil(matching().length / PER_PAGE));
        page = Math.min(pages - 1, Math.max(0, page + by));
        draw();
    };

    if (prevBtn) prevBtn.addEventListener('click', () => turn(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => turn(1));

    /* Arrow keys work when the pager has focus, which is what a person who
       has just clicked one of these buttons will try next. */
    if (pager) {
        pager.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowLeft') { event.preventDefault(); turn(-1); }
            if (event.key === 'ArrowRight') { event.preventDefault(); turn(1); }
        });
    }

    /* One chip per newsroom the feed actually returned — never a hard-coded
       list, so a source that drops out does not leave a dead filter. */
    const filters = $('[data-news-filters]');
    if (filters) {
        const names = [...new Set(items.map(item => item.source))];
        if (names.length > 1) {
            filters.innerHTML =
                '<button class="news-chip is-on" type="button" data-src="all">All sources</button>' +
                names.map(name =>
                    '<button class="news-chip" type="button" data-src="' + esc(name) + '">' +
                    esc(name) + '</button>').join('');
            filters.hidden = false;
            filters.addEventListener('click', (event) => {
                const chip = event.target.closest('.news-chip');
                if (!chip) return;
                sourceFilter = chip.getAttribute('data-src');
                page = 0;      /* a new selection starts at its beginning */
                $$('.news-chip', filters).forEach(b => b.classList.toggle('is-on', b === chip));
                draw();
                announceSearchCount();
            });
        }
    }

    NEWS_REDRAW = () => { page = 0; draw(); };
    draw();

    const note = $('[data-news-sources]');
    if (note && data.sources) {
        note.textContent = 'Headlines from ' + data.sources.join(', ')
            + '. GCCA Calgary is not affiliated with any of them, and links open on their own sites.';
    }

    section.hidden = false;
    announceSearchCount();
}

/* ==========================================================================
   Search across everything on the News page

   One box filtering two lists that arrive at different times: the stories
   are in the page from the start, the headlines land whenever /api/news
   answers. Each list registers a redraw function here, and the box calls
   whichever ones exist.
   ========================================================================== */
let NEWS_REDRAW = null;
let STORIES_REDRAW = null;

function newsSearchTerm() {
    const box = $('[data-news-search]');
    return box ? box.value.trim().toLowerCase() : '';
}

function announceSearchCount() {
    const out = $('[data-search-count]');
    if (!out) return;
    const term = newsSearchTerm();
    if (!term) { out.textContent = ''; return; }
    const found = $$('#newsList .news-card').length + $$('[data-story-grid] .story').length;
    out.textContent = found === 0
        ? 'Nothing matches “' + term + '”.'
        : found + (found === 1 ? ' result' : ' results') + ' for “' + term + '”.';
}

function initNewsSearch() {
    const box = $('[data-news-search]');
    if (!box) return;
    let timer = null;
    const run = () => {
        if (STORIES_REDRAW) STORIES_REDRAW();
        if (NEWS_REDRAW) NEWS_REDRAW();
        announceSearchCount();
    };
    box.addEventListener('input', () => {
        /* Debounced: retyping a word should not rebuild both grids per keystroke. */
        clearTimeout(timer);
        timer = setTimeout(run, 140);
    });
    /* Escape clears, which is what the little x in a search field does anyway. */
    box.addEventListener('search', run);
}

/* ==========================================================================
   GCCA's own stories

   Reads js/news-data.js. That file ships empty, so by default this draws
   nothing and leaves the honest empty panel in place. It is written to work
   the moment a real story is added, with no markup changes.
   ========================================================================== */
function initStories() {
    const grid = $('[data-story-grid]');
    if (!grid) return;

    const all = (window.GCCA_STORIES || []).slice()
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    /* A stable handle for the reader to look each story up by. */
    all.forEach((story, i) => { story.id = 'story-' + i; });

    const lead = $('[data-story-lead]');
    const empty = $('[data-stories-empty]');
    const filters = $('[data-story-filters]');
    const intro = $('[data-stories-intro]');

    if (!all.length) {
        grid.hidden = true;
        if (lead) lead.hidden = true;
        if (filters) filters.hidden = true;
        if (empty) empty.hidden = false;
        return;
    }

    let category = 'all';

    const dateLabel = (iso) => {
        const when = iso ? new Date(iso + 'T12:00:00') : null;
        if (!when || isNaN(when)) return '';
        return when.toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric' });
    };

    const mediaFor = (story) => story.image
        ? '<span class="story__media"><img src="' + esc(story.image) + '" alt="' +
          esc(story.alt || '') + '" loading="lazy"></span>'
        : '<span class="story__media story__media--blank" aria-hidden="true"></span>';

    /* Titles carry raw entities from the data file (&amp;, &rsquo;), so they
       are inserted as-is rather than escaped twice. */
    const titleFor = (story) => {
        if (!story.link) return story.title;
        const external = /^https?:/i.test(story.link);
        return '<a href="' + esc(story.link) + '"' +
            (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' +
            story.title + '</a>';
    };

    const metaFor = (story) =>
        '<p class="story__meta"><span class="story__cat">' + esc(story.category || '') +
        '</span><span class="story__date">' + esc(dateLabel(story.date)) + '</span></p>';

    /* The arrow only appears when there is a full story behind it — a
       control that opens an empty panel is worse than no control. */
    const moreFor = (story) => story.body && story.body.length
        ? '<button class="story__more" type="button" data-open-story="' + esc(story.id) + '">' +
          'Read the full story' +
          '<svg width="17" height="17" aria-hidden="true"><use href="#i-arrow"/></svg></button>'
        : '';

    const card = (story, index) =>
        '<article class="story reveal" data-delay="' + (index % 3) + '">' + mediaFor(story) +
        '<div class="story__body">' + metaFor(story) +
        '<h3 class="story__title">' + titleFor(story) + '</h3>' +
        (story.blurb ? '<p class="story__blurb">' + story.blurb + '</p>' : '') +
        moreFor(story) +
        '</div></article>';

    /* --- the lead block: one tall story, two wide ones beside it --------- */
    if (lead) {
        const hero = all.find(s => s.featured);
        const side = all.filter(s => s.secondary).slice(0, 2);

        if (hero) {
            const sideCards = side.map(story =>
                '<article class="story story--side reveal" data-delay="1">' + mediaFor(story) +
                '<div class="story__body">' + metaFor(story) +
                '<h3 class="story__title">' + titleFor(story) + '</h3>' +
                (story.blurb ? '<p class="story__blurb">' + story.blurb + '</p>' : '') +
                moreFor(story) +
                '</div></article>').join('');

            lead.innerHTML =
                '<article class="story story--hero reveal">' + mediaFor(hero) +
                '<div class="story__body">' + metaFor(hero) +
                '<h2 class="story__title story__title--hero">' + titleFor(hero) + '</h2>' +
                (hero.blurb ? '<p class="story__blurb">' + hero.blurb + '</p>' : '') +
                (hero.body && hero.body.length
                    ? '<p class="story__cta"><button class="btn btn--gold" type="button" data-open-story="' +
                      esc(hero.id) + '">Read the story' +
                      '<svg class="btn__arrow" width="18" height="18" aria-hidden="true"><use href="#i-arrow"/></svg>' +
                      '</button></p>'
                    : '') +
                '</div></article>' +
                (sideCards ? '<div class="story-side">' + sideCards + '</div>' : '');
            lead.hidden = false;
            observeReveals(lead);
        }
    }

    /* --- the grid below, everything that is not in the lead block -------- */
    const rest = all.filter(s => !s.featured && !s.secondary);

    const draw = () => {
        const term = newsSearchTerm();
        const pool = term ? all : rest;      /* searching looks at everything */
        const shown = pool.filter(story => {
            if (category !== 'all' && story.category !== category) return false;
            if (!term) return true;
            return (story.title + ' ' + (story.blurb || '') + ' ' + (story.category || ''))
                .toLowerCase().includes(term);
        });

        grid.innerHTML = shown.map(card).join('');
        grid.hidden = shown.length === 0;
        if (empty) empty.hidden = shown.length > 0;
        if (intro) intro.hidden = shown.length === 0;
        /* The lead block is a curated top slot, not a search result. */
        if (lead && !lead.hidden) lead.style.display = (term || category !== 'all') ? 'none' : '';
        observeReveals(grid);
        return shown.length;
    };

    const categories = [...new Set(all.map(s => s.category).filter(Boolean))];
    if (filters && categories.length > 1) {
        filters.innerHTML =
            '<button class="news-chip is-on" type="button" data-cat="all">All stories</button>' +
            categories.map(name =>
                '<button class="news-chip" type="button" data-cat="' + esc(name) + '">' +
                esc(name) + '</button>').join('');
        filters.hidden = false;
        filters.addEventListener('click', (event) => {
            const chip = event.target.closest('.news-chip');
            if (!chip) return;
            category = chip.getAttribute('data-cat');
            $$('.news-chip', filters).forEach(b => b.classList.toggle('is-on', b === chip));
            draw();
            announceSearchCount();
        });
    }

    STORIES_REDRAW = draw;
    draw();
    initStoryReader(all);
}

/* ==========================================================================
   The full-story reader

   A native <dialog>, so the browser owns the backdrop, the focus trap and
   Escape. One dialog reused for every story rather than nine hidden copies
   of the same markup sitting in the page.
   ========================================================================== */
function initStoryReader(stories) {
    const box = $('#storyReader');
    if (!box || typeof box.showModal !== 'function') return;

    const media = $('.reader__media', box);
    const blank = media ? media.getAttribute('src') : null;
    const cat = $('[data-reader-cat]', box);
    const date = $('[data-reader-date]', box);
    const title = $('[data-reader-title]', box);
    const body = $('[data-reader-body]', box);
    let opener = null;

    const dateLabel = (iso) => {
        const when = iso ? new Date(iso + 'T12:00:00') : null;
        if (!when || isNaN(when)) return '';
        return when.toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric' });
    };

    const open = (story, from) => {
        opener = from || null;

        if (media) {
            if (story.image) {
                media.src = story.image;
                media.alt = story.alt || '';
                media.hidden = false;
            } else {
                media.hidden = true;
            }
        }
        cat.textContent = story.category || '';
        date.textContent = dateLabel(story.date);
        title.innerHTML = story.title;
        /* Paragraphs already carry their own inline markup from the data
           file, so they are inserted rather than escaped. */
        body.innerHTML = (story.body || [])
            .map(part => /^\s*<(ul|ol|blockquote)/i.test(part) ? part : '<p>' + part + '</p>')
            .join('');

        box.showModal();
        box.scrollTop = 0;
    };

    document.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-open-story]');
        if (!trigger) return;
        const story = stories.find(s => s.id === trigger.getAttribute('data-open-story'));
        if (story) open(story, trigger);
    });

    $('[data-reader-close]', box).addEventListener('click', () => box.close());

    /* Clicking the space around the article closes it. */
    box.addEventListener('click', (event) => {
        if (event.target === box) box.close();
    });

    box.addEventListener('close', () => {
        if (media && blank) { media.src = blank; media.hidden = true; }
        body.innerHTML = '';
        /* Back to the card they came from, not the top of the page. */
        if (opener && document.contains(opener)) opener.focus();
        opener = null;
    });
}

/* ==========================================================================
   A long document's table of contents. It is a sidebar on desktop and stays
   open; on a phone the same list is most of a screen to scroll past, so it
   starts collapsed. Done here rather than in CSS because a <details> cannot be
   closed by a stylesheet — only the `open` attribute decides.
   ========================================================================== */
function initDocContents() {
    $$('[data-toc]').forEach(toc => {
        if (window.matchMedia('(max-width: 900px)').matches) {
            toc.removeAttribute('open');
        }
    });
}

/* ==========================================================================
   "Download as PDF" on long documents — the browser's own print dialog, where
   "Save as PDF" is a destination. No file to keep in sync, and it picks up the
   print styles in the stylesheet.
   ========================================================================== */
function initPrintButtons() {
    const buttons = $$('[data-print]');
    if (!buttons.length) return;

    buttons.forEach(btn => {
        btn.addEventListener('click', () => window.print());
    });

    // Arriving from a "Download as PDF" link elsewhere on the site — open the
    // dialog straight away, once the fonts and layout have settled.
    if (new URLSearchParams(window.location.search).get('print') === '1') {
        window.setTimeout(() => window.print(), 700);
    }
}


/* ==========================================================================
   Boot
   ========================================================================== */
function init() {
    initChrome();
    initEvents();
    initReveal();
    initImageFallbacks();
    initContactForms();
    initNewsletter();
    initMembership();
    initFeedbackButton();
    initRegistration();
    initSeats();
    initTabs();
    initReturnMessages();
    initDocContents();
    initPrintButtons();
    /* Stories are in the page already; the search box wires to whichever
       lists exist; the headlines register themselves whenever /api answers. */
    initStories();
    initNewsSearch();
    initNews();
    /* Before initVideoFacades, so the observer exists when a facade swaps
       itself for a player and calls watchVideo(). */
    initVideoAutoPause();
    initSayIt();
    initVideoFacades();
    initLightbox();
    initJourney();
    initPhotoStrip();
    initScrollMotion();
    initHashLanding();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}