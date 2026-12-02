# Events

| Action | Effect |
|---|---|
| Save draft | Stored, not public |
| Preview | The real page, for signed-in people only |
| Publish | On `/events`, its own page, the sitemap and, if soon enough, the home page |
| Update | Changes the live page straight away |
| Unpublish | Back to draft; its address returns 404 |
| Cancel event | The page stays, with a notice; registration and payment close |
| Archive | Off the website, kept in the dashboard |

An event past its date moves to the past list by itself, and closes registration and payment.
Add a write-up under "After the event" and photos under "More photographs".

## Registration

The website form, Google Sheets and Square work as before. The event's price, meal, deadline and
cancellation are checked on the server at checkout.

**Two things the dashboard cannot do alone,** because they live in Google Apps Script:

- **Refusing bookings when full.** "Seats" is displayed only, until the event is added to `SEAT_LIMITS` in `apps-script/Code.gs`.
- **Children's gift names.** A new event must be added to `GIFT_EVENTS` there.

Both use the event's `registration_key`, which is its first web address. See `apps-script/README.md`.

The deadline and cancellation are enforced by the website and checkout. The Apps Script does not
know about them, so it would still accept a free registration sent to it directly.

Receipts now use the event's name, so Carifest reads "Carifest" rather than "Carifest (parade costume)".
