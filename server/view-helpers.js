/* Wording and formatting shared by the public templates. */

const { absoluteUrl } = require('../lib/seo/metadata');
const { formatDate, localDay, plainText, modifiedAt } = require('./utils');

const money = (value) => '$' + Number(value || 0).toLocaleString('en-CA');

const eventTitle = (ev) => ev.title + (ev.members_only ? ' (Members only)' : '');
const pricing = (ev) => (ev.adult_price === null ? 'tba' : ev.adult_price > 0 ? 'paid' : 'free');
const CTA = { paid: 'Get tickets', free: 'Reserve a spot', tba: 'Register your interest' };

function longDate(ev) {
  if (ev.on_call) return 'Called as required · date to be announced';
  if (!ev.starts_at) return 'Date to be announced';
  if (ev.date_tbd) return formatDate(ev.starts_at, { month: 'long', year: 'numeric' }) + ' · date to be confirmed';
  const day = (date) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const several = ev.ends_at && localDay(ev.ends_at) !== localDay(ev.starts_at) &&
    new Date(ev.ends_at) - new Date(ev.starts_at) > 12 * 3600 * 1000;       // a late night is still one day
  return day(ev.starts_at) + (several ? ' to ' + day(ev.ends_at) : '') + (ev.tentative ? ' · tentative' : '');
}

function shortDate(ev) {
  if (ev.on_call || !ev.starts_at) return 'date TBA';
  const month = formatDate(ev.starts_at, { month: 'short' });
  if (ev.date_tbd) return month + ' TBD';
  return month + ' ' + formatDate(ev.starts_at, { day: 'numeric' }) + (ev.tentative ? '?' : '');
}

function timeText(ev) {
  if (ev.time_note) return ev.time_note;
  if (ev.time_tbd || ev.date_tbd || ev.on_call || !ev.starts_at) return '';
  const clock = (date) => formatDate(date, { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s*([ap])\.?m\.?/i, (m, half) => half.toLowerCase() + 'm');
  return clock(ev.starts_at) + (ev.ends_at ? ' – ' + clock(ev.ends_at) : '');
}

const where = (ev) => [ev.venue, ev.address].filter(Boolean).join(', ');

/* The price is only said here for a meal; a ticket price is already on the tag. */
function freeUnderNote(ev) {
  if (!ev.free_under) return '';
  const note = (ev.free_under - 1) + ' and under eat free';
  return ev.meal_price ? 'Meal ' + money(ev.meal_price) + ' · ' + note : note;
}

const venueKnown = (ev) => Boolean(ev.venue) && !/to be (confirmed|announced)|^tb[acd]$/i.test(ev.venue.trim());
const directionsHref = (ev) => 'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent([ev.venue, ev.address || 'Calgary, AB'].join(', '));

/* What an event costs, in full. Nothing is said about a price that was never
   announced once the event is over, and an unknown price is never called free. */
function costText(ev) {
  const price = pricing(ev);
  if (price === 'tba') return ev.past ? '' : 'To be confirmed';
  if (price === 'free') return ev.past ? 'Free' : 'Free with RSVP';
  const ages = (text) => (text ? ' (' + text + ')' : '');
  return 'Adults' + ages(ev.adult_ages) + ' ' + money(ev.adult_price) +
    ' · Children' + ages(ev.youth_ages) + ' ' + (ev.youth_price ? money(ev.youth_price) : 'free') +
    (ev.free_under && !ev.meal_price ? ' · ' + (ev.free_under - 1) + ' and under free' : '');
}
const mealText = (ev) => (!ev.meal_price ? '' : money(ev.meal_price) +
  (ev.free_under ? ' · ' + (ev.free_under - 1) + ' and under eat free' : ''));

/* True when the event is over but its description was last saved before it was,
   so it may still speak of the event as something to come. */
const writtenBefore = (ev) => Boolean(ev.past && ev.description_html &&
  localDay(ev.updated_at) <= localDay(ev.ends_at || ev.starts_at));

const registerHref = (ev) => ev.registration_url ||
  '/events?event=' + encodeURIComponent(ev.registration_key) + '#register';

/* The shape js/script.js has always read for the registration form. `slug` is the
   registration key: the Apps Script and checkout know events by that name. */
const clientEvent = (ev) => ({
  slug: ev.registration_key,
  title: ev.title,
  date: ev.starts_at ? localDay(ev.starts_at) : '',
  endsOn: ev.ends_at ? localDay(ev.ends_at) : undefined,
  dateTbd: ev.date_tbd,
  tentative: ev.tentative,
  onCall: ev.on_call,
  membersOnly: ev.members_only,
  special: ev.special,
  childGifts: ev.child_gifts,
  adult: ev.adult_price,
  youth: ev.youth_price,
  meal: ev.meal_price || undefined,
  freeUnder: ev.free_under || undefined,
  capacity: ev.capacity || undefined,
  ages: { adult: ev.adult_ages, youth: ev.youth_ages },
});

/* The tab a registration lands on in the events spreadsheet. Must stay in step
   with eventTabName in apps-script/Code.gs: the form posts eventTitle as the
   name and the event's day as the date, and the script makes "Name YYYY". */
const sheetTab = (ev) => {
  const year = ev.starts_at ? localDay(ev.starts_at).slice(0, 4) : '';
  const label = eventTitle(ev) + (year ? ' ' + year : '');
  return label.replace(/[[\]:*?/\\]/g, '').slice(0, 95).trim();
};

/* What the Apps Script reads to know which events have limited seating, so the
   limit set in the dashboard is the only one there is. */
const seatLimit = (ev) => ({ seats: ev.capacity, tab: sheetTab(ev) });

/* JSON inside a <script> tag: "<" is escaped so text cannot close it. */
const inlineJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/* Uploads have a smaller copy, 900 px on its longer side; pictures that ship with the site do not. */
const srcset = (image) => (image.card_url === image.url ? '' : image.card_url + ' ' +
  Math.round(image.width * Math.min(1, 900 / Math.max(image.width, image.height))) + 'w, ' + image.url + ' ' + image.width + 'w');

const articleDate = (a) => (a.published_at
  ? formatDate(a.published_at, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Not published yet');
/* 200 words a minute, counting headings and tables but not markup or link addresses. */
const readingTime = (html) => Math.max(1, Math.ceil(plainText(html).split(' ').length / 200));

const shareLinks = (path, title) => {
  const url = encodeURIComponent(absoluteUrl(path));
  return [
    { name: 'Facebook', href: 'https://www.facebook.com/sharer/sharer.php?u=' + url },
    { name: 'X', href: 'https://twitter.com/intent/tweet?url=' + url + '&text=' + encodeURIComponent(title) },
    { name: 'WhatsApp', href: 'https://wa.me/?text=' + encodeURIComponent(title + ' ') + url },
    { name: 'Email', href: 'mailto:?subject=' + encodeURIComponent(title) + '&body=' + url },
  ];
};

module.exports = {
  money, eventTitle, pricing, CTA, longDate, shortDate, timeText, where, freeUnderNote, registerHref,
  srcset, venueKnown, directionsHref, costText, mealText, writtenBefore,
  clientEvent, sheetTab, seatLimit, inlineJson, articleDate, modifiedAt, readingTime, shareLinks, formatDate,
};
