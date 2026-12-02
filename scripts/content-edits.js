/* Changes made to docs/seo/events.md while it is imported, and nothing else.

   The drafts for coming events repeat dates, prices and venues that the event
   details on the same page already show from the database. Left in, they would be
   wrong the day the executive confirmed or moved anything, so each is removed or
   points at the details. Every `from` must be found exactly once, or the import stops. */

const DETAILS = 'the event details on this page';

module.exports = {
  'family-christmas-party': [
    [' It is scheduled for Sunday, December 6, 2026, at SVG Hall in northeast Calgary.', ''],
    ['The announced event is free with advance RSVP. The published capacity is 80 seats. Check the registration form for remaining availability and any applicable requirements.',
      `Admission and the number of seats are in ${DETAILS}. Check the registration form for remaining availability and any applicable requirements.`],
    ['The confirmed venue is SVG Hall, 2110 41 Avenue NE, Calgary. The current event schedule is 1–5 p.m. Follow the venue and time shown in the event details if the association announces any changes.',
      `The venue, address and times are in ${DETAILS}. Follow those if the association announces any changes.`],
  ],
  'bowling-pizza-party': [
    ['The outing is scheduled for Saturday, January 30, 2027, at Toppler Bowl in southeast Calgary. Bowling and pizza are the announced activities. The gathering is intended for GCCA members, and the final start time, admission price and participation arrangements are still to be confirmed. You can register your interest now and return to the event listing when those details are available.',
      `Bowling and pizza are the announced activities. The gathering is intended for GCCA members. The date, place and price are in ${DETAILS}, which also show anything still to be confirmed.`],
    ['Confirm any equipment or accessibility requirements with Toppler Bowl or the association in advance.',
      'Confirm any equipment or accessibility requirements with the venue or the association in advance.'],
    ['The venue is Toppler Bowl, 7640 Fairmount Drive SE, Calgary. Plan your travel', 'Plan your travel'],
    ['The price is currently to be determined. Registering interest', `The price is in ${DETAILS} once it is set. Registering interest`],
    ['The date is January 30, 2027, but the start time has not yet been published. Check the live listing before making travel arrangements.',
      `The date and time are in ${DETAILS}. Check them before making travel arrangements.`],
  ],
  'rgm-games-night': [
    ['The Members\' Regular General Meeting & Games Night is planned for February 2027. It brings together', 'The Members\' Regular General Meeting & Games Night brings together'],
    ['The meeting is listed as free to attend, with an optional meal available for $5 and children aged five and under eating free. The specific date and venue are still to be confirmed.',
      `The date, venue, admission and meal price are in ${DETAILS}.`],
    ['The meeting is advertised as free with RSVP. A meal is listed at $5, with children aged five and under eating free. Use the registration process',
      `Admission and the meal price are in ${DETAILS}. Use the registration process`],
    ['Since the date and venue remain pending, avoid making', 'Until a date and venue are shown as confirmed, avoid making'],
    ['The published information lists the meeting as free and the meal separately at $5, with the stated exception for children aged five and under. Follow the current registration instructions.',
      `The meeting and the meal are listed separately in ${DETAILS}. Follow the current registration instructions.`],
    ['The [Annual General Meeting & Election](/events/agm-election) is scheduled for May 9, 2027. Its event page contains the current details.',
      'See the [Annual General Meeting & Election](/events/agm-election). Its event page contains the current details.'],
    ['check back for the confirmed February date and location', 'check back for the confirmed date and location'],
  ],
  'volunteer-appreciation-dinner': [
    ['Scheduled for Saturday, April 24, 2027, it is dedicated', 'It is dedicated'],
    ['The event is listed as free with RSVP; the venue and time are still to be confirmed. Please check', 'Please check'],
    ['Saturday, April 24, 2027. The exact start time and venue will be published when confirmed.', `The date, time and venue are in ${DETAILS}.`],
    ['The event is currently listed as free with RSVP. Follow the registration instructions and confirm eligibility.',
      `Admission is in ${DETAILS}. Follow the registration instructions and confirm eligibility.`],
  ],
  'agm-election': [
    ['Scheduled for Sunday, May 9, 2027, the meeting brings', 'The meeting brings'],
    [' Admission is listed as free with RSVP. The exact time and venue remain to be confirmed.', ''],
    ['Sunday, May 9, 2027, in Calgary. The venue and start time are to be confirmed on the event page.', `The date, time and venue are in ${DETAILS}.`],
    ['The event is advertised as free with RSVP. Reserve your place', `Admission is in ${DETAILS}. Reserve your place`],
  ],
  'independence-gala': [
    ['GCCA\'s Independence Dinner & Dance Gala is scheduled for Saturday, May 22, 2027, ahead of Guyana\'s Independence Day on May 26.',
      'GCCA\'s Independence Dinner & Dance Gala marks Guyana\'s Independence Day on May 26.'],
    [' Venue, start time, admission cost and the detailed programme remain to be confirmed.', ` The date, venue and price are in ${DETAILS}.`],
    ['At this stage, save May 22 in your calendar and register your interest through the official event page. Once the venue, schedule and price are published, confirm',
      'Save the date in your calendar and register through this page. Once the venue, schedule and price are published, confirm'],
    ['Saturday, May 22, 2027. Guyana\'s Independence Day falls on May 26, and the GCCA celebration is scheduled for the preceding Saturday.',
      `The date is in ${DETAILS}. Guyana's Independence Day itself falls on May 26.`],
    ['The venue is still to be confirmed. Check the official event information for the finalized address.', `The venue and address are in ${DETAILS} once they are confirmed.`],
    ['Admission pricing has not been announced. Registration of interest', `The price is in ${DETAILS} once it is announced. Registration of interest`],
  ],
  'rgm-september': [
    ['The calendar currently lists a [members\' meeting and games night in February 2027](/events/rgm-games-night). Its precise date and venue remain to be confirmed.',
      'See the page for the [next members\' meeting and games night](/events/rgm-games-night).'],
    ['The [Annual General Meeting & Election](/events/agm-election) is listed for May 9, 2027. Check the event notice',
      'See the [Annual General Meeting & Election](/events/agm-election). Check the event notice'],
  ],
  carifest: [
    /* The live short description says this, and the prices are still on the page. */
    ['Guyanese identity at Calgary\'s annual carnival.', 'Guyanese identity at Calgary\'s annual carnival. Prices are for a parade costume.'],
  ],
};
