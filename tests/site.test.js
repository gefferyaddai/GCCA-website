const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const sharp = require('sharp');
const { site, pool, request, reset, addAdmin, signIn, PASSWORD } = require('./setup');
const { cleanHtml } = require('../server/utils');

let boss, writer, editor, ids;
const visit = (path) => request(site).get(path);
const future = '2090-07-04T18:00';
const eventInput = (extra = {}) => ({
  title: 'Mango Festival', shortDescription: 'Mangoes & music.', descriptionHtml: '<p>All about mangoes.</p>',
  startsAt: future, endsAt: '2090-07-04T22:00', venue: 'Town Hall', admission: 'paid', adultPrice: 25, youthPrice: 20, ...extra,
});
const articleInput = (extra = {}) => ({
  title: 'Black Cake Secrets', excerpt: 'Soak the fruit early.', contentHtml: '<h2>One</h2><p>Soak the fruit.</p>', ...extra,
});
const make = async (who, kind, input, publish = true) => {
  const { body } = await who.api('post', kind, input).expect(201);
  if (publish) await who.api('post', `${kind}/${body.id}/publish`).expect(200);
  return body;
};
const jsonLd = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])['@graph'];

before(async () => {
  await reset();
  await require('../scripts/db-import')();
  ids = { boss: await addAdmin('boss@example.com', 'super'), writer: await addAdmin('writer@example.com', 'content'), editor: await addAdmin('editor@example.com', 'editor') };
  boss = await signIn('boss@example.com');
  writer = await signIn('writer@example.com');
  editor = await signIn('editor@example.com');
});
beforeEach(() => pool.query('DELETE FROM login_attempts'));
after(() => pool.end());

/* ---- signing in ----------------------------------------------------------- */
test('nothing in the dashboard answers without a session', async () => {
  for (const path of ['/admin', '/admin/events', '/admin/events/1/preview', '/admin/news/new', '/admin/users']) {
    assert.equal((await visit(path).expect(302)).headers.location, '/admin/login', path);
  }
  for (const path of ['/events', '/events/1', '/articles', '/media', '/users']) await visit('/api/admin' + path).expect(401);
  await request(site).post('/api/admin/events').set('Host', 'localhost').set('Origin', 'http://localhost').send({}).expect(401);
});

test('the session cookie is HttpOnly and SameSite, and changes at sign-in', async () => {
  const login = () => request(site).post('/api/admin/auth/login').set('Host', 'localhost').set('Origin', 'http://localhost')
    .send({ email: 'boss@example.com', password: PASSWORD }).expect(200);
  const [first, second] = [(await login()).headers['set-cookie'][0], (await login()).headers['set-cookie'][0]];
  assert.match(first, /HttpOnly/);
  assert.match(first, /SameSite=Lax/);
  assert.notEqual(first.split(';')[0], second.split(';')[0]);
});

test('wrong passwords are refused and then limited, even with the right one', async () => {
  const attempt = (password) => request(site).post('/api/admin/auth/login').set('Host', 'localhost').set('Origin', 'http://localhost')
    .send({ email: 'boss@example.com', password });
  for (let i = 0; i < 5; i++) await attempt('wrong').expect(401);
  await attempt(PASSWORD).expect(429);
});

test('changes need the right origin and the CSRF token', async () => {
  await writer.agent.post('/api/admin/events').set('Host', 'localhost').set('X-CSRF-Token', writer.token).set('Origin', 'https://evil.example').send(eventInput()).expect(403);
  await writer.agent.post('/api/admin/events').set('Host', 'localhost').set('X-CSRF-Token', writer.token).send(eventInput()).expect(403);
  await writer.call('post', '/api/admin/events').send(eventInput()).expect(403);
});

test('logging out ends the session', async () => {
  const person = await signIn('editor@example.com');
  await person.api('post', '/auth/logout').expect(200);
  await person.api('get', '/events').expect(401);
});

/* ---- roles ------------------------------------------------------------------ */
test('editors can draft but not publish, edit live content, delete images or manage accounts', async () => {
  const draft = await make(editor, '/events', eventInput({ title: 'Editor draft' }), false);
  await editor.api('post', `/events/${draft.id}/publish`).expect(403);
  await editor.api('post', `/events/${draft.id}/archive`).expect(403);
  const live = await make(writer, '/events', eventInput({ title: 'Live one' }));
  await editor.api('patch', `/events/${live.id}`, eventInput({ title: 'Hijacked' })).expect(403);
  await editor.api('delete', '/media/1').expect(403);
  await editor.api('get', '/users').expect(403);
  await writer.api('post', '/users', { email: 'x@example.com', name: 'X', role: 'super' }).expect(403);
  await writer.api('put', '/settings', {}).expect(403);
  await writer.call('get', '/admin/users').expect(403);
});

test('accounts: one-time link, immediate revocation, and the last super admin is protected', async () => {
  const { body } = await boss.api('post', '/users', { email: 'New@Example.com', name: 'New', role: 'content' }).expect(201);
  const set = (token) => request(site).post('/api/admin/auth/set-password').set('Host', 'localhost').set('Origin', 'http://localhost').send({ token, password: PASSWORD });
  const token = body.link.split('#')[1];
  await set(token).expect(200);
  await set(token).expect(400);

  const person = await signIn('new@example.com');
  await boss.api('patch', '/users/' + body.id, { active: false }).expect(200);
  await person.api('get', '/events').expect(401);

  await boss.api('patch', '/users/' + ids.boss, { role: 'editor' }).expect(409);
  await boss.api('patch', '/users/' + ids.boss, { active: false }).expect(409);
});

/* ---- events -------------------------------------------------------------------- */
test('a draft event is invisible; publishing puts it everywhere; unpublishing removes it', async () => {
  const { id, slug } = await make(writer, '/events', eventInput(), false);
  assert.equal(slug, 'mango-festival');
  await visit('/events/' + slug).expect(404);
  assert.ok(!(await visit('/events')).text.includes('Mango Festival'));
  assert.match((await writer.call('get', `/admin/events/${id}/preview`).expect(200)).text, /name="robots" content="noindex"/);

  await writer.api('post', `/events/${id}/publish`).expect(200);
  const page = (await visit('/events/' + slug).expect(200)).text;
  assert.match(page, /<h1>Mango Festival<\/h1>/);
  assert.match(page, /All about mangoes/);
  assert.match(page, /<title>Mango Festival \| GCCA Calgary<\/title>/);
  assert.match(page, /rel="canonical" href="https:\/\/gccacalgary.com\/events\/mango-festival"/);
  assert.match(page, /name="description" content="Mangoes &amp; music."/);
  const event = jsonLd(page).find((node) => node['@type'] === 'Event');
  assert.equal(event.startDate, '2090-07-04T18:00:00-06:00');
  assert.equal(event.offers.price, 25);
  assert.match((await visit('/events')).text, /href="\/events\/mango-festival"/);
  assert.match((await visit('/sitemap.xml')).text, /<loc>https:\/\/gccacalgary.com\/events\/mango-festival<\/loc>/);

  await writer.api('post', `/events/${id}/unpublish`).expect(200);
  await visit('/events/' + slug).expect(404);
  assert.ok(!(await visit('/sitemap.xml')).text.includes('mango-festival'));
});

test('slugs are unique, survive a new title, and redirect when changed on purpose', async () => {
  const first = await make(writer, '/events', eventInput({ title: 'Kite Day' }));
  const second = await make(writer, '/events', eventInput({ title: 'Kite Day' }));
  assert.equal(second.slug, 'kite-day-2');
  const edit = (body) => writer.api('patch', '/events/' + first.id, eventInput(body));
  assert.equal((await edit({ title: 'Big Kite Day' }).expect(200)).body.slug, 'kite-day');
  await edit({ title: 'Big Kite Day', slug: 'kite-day-2' }).expect(409);
  await edit({ title: 'Big Kite Day', slug: 'kites-a' }).expect(200);
  await edit({ title: 'Big Kite Day', slug: 'kites-b' }).expect(200);
  for (const old of ['kite-day', 'kites-a']) {
    assert.equal((await visit('/events/' + old).expect(301)).headers.location, '/events/kites-b');
  }
  /* Back to the original address: no loop. */
  await edit({ title: 'Big Kite Day', slug: 'kite-day' }).expect(200);
  await visit('/events/kite-day').expect(200);
  assert.equal((await visit('/events/kites-b').expect(301)).headers.location, '/events/kite-day');
});

test('cancelled and past events say so and take no registrations', async () => {
  const { id, slug } = await make(writer, '/events', eventInput({ title: 'Rained Off' }));
  await writer.api('post', `/events/${id}/cancel`).expect(200);
  const cancelled = (await visit('/events/' + slug).expect(200)).text;
  assert.match(cancelled, /has been cancelled/);
  assert.ok(!cancelled.includes('event=rained-off'));
  const node = jsonLd(cancelled).find((n) => n['@type'] === 'Event');
  assert.equal(node.eventStatus, 'https://schema.org/EventCancelled');
  assert.equal(node.offers, undefined);

  const old = await make(writer, '/events', eventInput({ title: 'Long Ago', startsAt: '2020-01-01T10:00', endsAt: '' }));
  const past = (await visit('/events/' + old.slug)).text;
  assert.match(past, /This event has ended/);
  assert.ok(!past.includes('event=long-ago'));
  assert.match(past, /Coming up next/);
});

test('reinstating, archiving, settings and changing a password', async () => {
  const { id, slug } = await make(boss, '/events', eventInput({ title: 'On Again' }));
  await boss.api('post', `/events/${id}/cancel`).expect(200);
  await boss.api('post', `/events/${id}/reinstate`).expect(200);
  await boss.api('put', '/settings', { homeEvents: '2', newsPerPage: '9', contactEmail: 'hello@example.com' }).expect(200);
  const page = (await visit('/events/' + slug).expect(200)).text;
  assert.ok(!page.includes('has been cancelled'));
  assert.match(page, /hello@example\.com/);
  await boss.api('post', `/events/${id}/archive`).expect(200);
  await visit('/events/' + slug).expect(404);

  await addAdmin('changer@example.com', 'editor');
  const person = await signIn('changer@example.com');
  await person.api('post', '/auth/password', { current: 'wrong', password: 'another long one' }).expect(400);
  await person.api('post', '/auth/password', { current: PASSWORD, password: 'another long one' }).expect(200);
  await person.call('get', '/admin').expect(200);
});

test('incomplete or invalid events are refused with the field named', async () => {
  const { body } = await writer.api('post', '/events', eventInput({ title: '', endsAt: '2000-01-01T00:00', registrationUrl: 'javascript:alert(1)' })).expect(400);
  assert.ok(body.fields.title && body.fields.registrationUrl);
  const draft = await make(writer, '/events', { title: 'Bare' }, false);
  assert.ok((await writer.api('post', `/events/${draft.id}/publish`).expect(400)).body.fields.startsAt);
});

test('two people cannot overwrite each other', async () => {
  const { id, version } = await make(writer, '/events', eventInput({ title: 'Shared' }), false);
  await writer.api('patch', '/events/' + id, eventInput({ title: 'Shared', version })).expect(200);
  await boss.api('patch', '/events/' + id, eventInput({ title: 'Shared', version })).expect(409);
});

/* ---- articles --------------------------------------------------------------------- */
test('an article goes from private draft to a complete public page', async () => {
  const { id, slug } = await make(writer, '/articles', articleInput({ tags: ['Food', 'food'], category: 'Blog' }), false);
  await visit('/news/' + slug).expect(404);
  await writer.api('post', `/articles/${id}/publish`).expect(200);
  const page = (await visit('/news/' + slug).expect(200)).text;
  assert.match(page, /<h1>Black Cake Secrets<\/h1>/);
  assert.match(page, /Soak the fruit\./);
  assert.match(page, /1 min read/);
  assert.equal(jsonLd(page).at(-1)['@type'], 'BlogPosting');
  assert.match((await visit('/news?q=black+cake')).text, /href="\/news\/black-cake-secrets"/);
  assert.match((await visit('/')).text, /href="\/news\/black-cake-secrets"/);
  assert.match((await visit('/sitemap.xml')).text, /news\/black-cake-secrets</);
});

test('an article dated in the future stays private; noindex keeps one out of the sitemap', async () => {
  const later = await make(writer, '/articles', articleInput({ title: 'Not yet', publishedAt: '2090-01-01T09:00' }));
  await visit('/news/' + later.slug).expect(404);
  const hidden = await make(writer, '/articles', articleInput({ title: 'Quiet page', noindex: true }));
  assert.match((await visit('/news/' + hidden.slug).expect(200)).text, /name="robots" content="noindex"/);
  assert.ok(!(await visit('/sitemap.xml')).text.includes(hidden.slug));
});

test('article HTML is sanitised, and text cannot break out of the page', async () => {
  const nasty = '<p onclick="x()">Hi<script>alert(1)</script></p><img src=x onerror=alert(1)><a href="javascript:alert(1)">l</a>' +
    '<iframe src="https://evil.example/"></iframe><iframe src="https://www.youtube.com/embed/abc"></iframe>';
  const clean = cleanHtml(nasty);
  assert.ok(!/script|onclick|onerror|javascript|evil/.test(clean), clean);
  assert.match(clean, /youtube\.com\/embed\/abc/);

  const { slug } = await make(writer, '/articles', articleInput({ title: '</script><script>alert(1)</script>', contentHtml: nasty }));
  const page = (await visit('/news/' + slug)).text;
  assert.ok(!page.includes('<script>alert(1)'));
  const event = await make(writer, '/events', eventInput({ title: '</script><script>alert(2)</script>' }));
  assert.ok(!(await visit('/events/' + event.slug)).text.includes('<script>alert(2)'));
  assert.ok(!(await visit('/events')).text.includes('<script>alert(2)'));
});

test('values the database cannot hold are refused, never a server error', async () => {
  for (const path of ['/events/%00', '/news/%00', '/news?q=%00', '/news?category=%00']) await visit(path).expect(404);
  await writer.api('get', '/events?search=%00').expect(400);
  for (const bad of [{ title: 'a\u0000b' }, { startsAt: '2090-02-30T10:00', endsAt: '' }, { imageId: 2147483648 }, { gallery: [2147483648] }]) {
    await writer.api('post', '/events', eventInput(bad)).expect(400);
  }
});

test('saving the same title many times at once never shares an address', async () => {
  const sent = await Promise.all(Array.from({ length: 12 }, () => writer.api('post', '/events', eventInput({ title: 'Crowded Title' }))));
  assert.ok(sent.every((r) => [201, 409].includes(r.status)));
  const slugs = sent.filter((r) => r.status === 201).map((r) => r.body.slug);
  assert.ok(slugs.length >= 1);
  assert.equal(new Set(slugs).size, slugs.length);
});

test('searches are parameters, not SQL', async () => {
  await visit("/news?q=' OR 1=1 --&category=';DROP TABLE articles;--&page=abc").expect(200);
  await writer.api('get', "/events?search=%25'%3B&sort=constructor&status=x").expect(200);
  assert.ok((await pool.query('SELECT count(*)::int AS n FROM articles')).rows[0].n > 5);
});

/* ---- media ---------------------------------------------------------------------------- */
test('images are checked, converted, protected while in use, and deletable after', async () => {
  const send = (buffer, name) => writer.api('post', '/media').attach('image', buffer, name);
  await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"/>'), 'a.png').expect(415);
  await send(Buffer.from('#!/bin/sh'), 'photo.jpg').expect(415);
  const picture = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: 'green' } }).jpeg().toBuffer();
  await send(await picture(50, 50), 'tiny.jpg').expect(400);
  await send(Buffer.alloc(4.2 * 1024 * 1024), 'big.jpg').expect(413);

  const { body: media } = await send(await picture(3000, 1500), '../../etc/My Photo.jpg').expect(201);
  assert.match(media.url, /^\/uploads\/gcca-my-photo-[0-9a-f]{16}-full\.webp$/);
  assert.equal(media.width, 2000);
  await visit(media.url).expect(200);

  const { id } = await make(writer, '/articles', articleInput({ title: 'With picture', imageId: media.id, imageAlt: 'Green' }));
  await writer.api('delete', '/media/' + media.id).expect(409);
  await writer.api('patch', '/articles/' + id, articleInput({ title: 'With picture', contentHtml: `<p><img src="${media.url}"></p>` })).expect(200);
  await writer.api('delete', '/media/' + media.id).expect(409);
  await writer.api('patch', '/articles/' + id, articleInput({ title: 'With picture' })).expect(200);
  await writer.api('delete', '/media/' + media.id).expect(200);
  await visit(media.url).expect(404);
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, 0);
});

/* ---- what existed before ------------------------------------------------------------------ */
test('every old event and story has a page, and old addresses still work', async () => {
  const { rows } = await pool.query("SELECT '/events/' || slug AS path FROM events WHERE created_by IS NULL UNION ALL SELECT '/news/' || slug FROM articles WHERE created_by IS NULL");
  assert.equal(rows.length, 21);
  for (const { path } of rows) await visit(path).expect(200);
  assert.equal((await visit('/events.html?registration=success').expect(308)).headers.location, '/events?registration=success');
  for (const path of ['/', '/about', '/culture', '/carifest', '/bylaws', '/policy']) await visit(path).expect(200);
});

/* ---- long pages and the content update ------------------------------------------------ */
test('tables, contents and reading time come from the text itself', async () => {
  const contentHtml = ['One', 'Two', 'Three'].map((name) => `<h2>${name}</h2><p>${'word '.repeat(150)}</p>`).join('') +
    '<table><tbody><tr><td>Date</td><td>Event</td></tr><tr><td>May 9</td><td>Meeting</td></tr></tbody></table>' +
    '<p><a href="/events/rgm-september">September</a></p>';
  const { id, slug } = await make(writer, '/articles', articleInput({ title: 'A long one', contentHtml }));
  const page = (await visit('/news/' + slug).expect(200)).text;
  assert.match(page, /3 min read/);
  assert.match(page, /In this article/);
  for (const [, anchor] of page.match(/data-toc[\s\S]*?<\/details>/)[0].matchAll(/href="#([^"]+)"/g)) assert.ok(page.includes(`id="${anchor}"`), anchor);
  assert.match(page, /<th scope="col">Date<\/th>/);
  assert.match(page, /Events in this story[\s\S]*href="\/events\/rgm-september"[\s\S]*Ended/);
  assert.ok(!page.includes('Updated <time'));
  assert.match((await visit('/events/rgm-september')).text, new RegExp('/news/' + slug));
  await writer.api('post', `/articles/${id}/unpublish`).expect(200);
  assert.ok(!(await visit('/events/rgm-september')).text.includes('/news/' + slug));
});

test('missing details are "To be confirmed", never free; members-only events have no public Event data', async () => {
  const bare = await make(writer, '/events', eventInput({ title: 'Price Later', venue: '', admission: 'tba', adultPrice: '', youthPrice: '', endsAt: '' }));
  const page = (await visit('/events/' + bare.slug).expect(200)).text;
  const facts = page.match(/<dl class="event-facts">[\s\S]*?<\/dl>/)[0];
  assert.match(facts, /To be confirmed/);
  assert.doesNotMatch(facts, /free/i);
  const members = await make(writer, '/events', eventInput({ title: 'Just Us', membersOnly: true }));
  const closed = (await visit('/events/' + members.slug).expect(200)).text;
  assert.match(closed, /Members only/);
  assert.equal(jsonLd(closed).find((n) => n['@type'] === 'Event'), undefined);
});

test('the content update changes text only, skips edited records, repeats safely and can be undone', async () => {
  const update = require('../scripts/content-update');
  const all = async () => Object.fromEntries((await pool.query(
    `SELECT 'event ' || slug AS key, to_jsonb(events) AS row FROM events UNION ALL SELECT 'article ' || slug, to_jsonb(articles) FROM articles`)).rows
    .map(({ key, row }) => [key, row]));
  const { rows: [bowling] } = await pool.query("SELECT id FROM events WHERE slug = 'bowling-pizza-party'");
  await pool.query(`INSERT INTO activity_log (admin_name, action, entity_type, entity_id) VALUES ('Someone', 'update', 'event', $1)`, [bowling.id]);

  const before = await all();
  const result = await update.apply({ backupDir: process.env.UPLOAD_DIR });
  assert.equal(result.saved.length, 19);
  assert.equal(result.found.find((item) => item.slug === 'bowling-pizza-party').state, 'review');
  const now = await all();
  assert.deepEqual(Object.keys(now).sort(), Object.keys(before).sort());
  const allowed = ['title', 'excerpt', 'content_html', 'short_description', 'description_html', 'seo_title', 'seo_description', 'version', 'updated_at'];
  for (const key of Object.keys(now)) {
    const changed = Object.keys(now[key]).filter((column) => JSON.stringify(now[key][column]) !== JSON.stringify(before[key][column]));
    assert.deepEqual(changed.filter((column) => !allowed.includes(column)), [], key);
    if (key.startsWith('event ')) assert.equal(now[key].title, before[key].title);
  }
  assert.deepEqual(now['event bowling-pizza-party'], before['event bowling-pizza-party']);
  assert.equal((await update.apply({ backupDir: process.env.UPLOAD_DIR })).saved.length, 0);

  const pages = result.found.filter((item) => item.state === 'update');
  for (const item of pages) {
    const page = (await visit(`/${item.type === 'event' ? 'events' : 'news'}/${item.slug}`).expect(200)).text;
    assert.ok(page.includes('data-toc'), item.slug);
    assert.equal(page.match(/<h1/g).length, 1, item.slug);
    assert.match(page, /<link rel="canonical"/);
    const minutes = Number(page.match(/(\d+) min read/)[1]);
    assert.ok(item.type === 'event' ? minutes >= 5 && minutes <= 10 : minutes >= 10 && minutes <= 15, item.slug + ' ' + minutes);
  }

  const undone = await update.restore(result.file);
  assert.equal(undone.restored.length, 19);
  const back = await all();
  for (const key of Object.keys(back)) {
    for (const column of allowed.slice(0, 7)) assert.equal(back[key][column], before[key][column], `${key} ${column}`);
  }
});

test('checkout charges the database price, with the same fee as before, and refuses closed events', async (t) => {
  process.env.SQUARE_ACCESS_TOKEN = 'test';
  process.env.SQUARE_LOCATION_ID = 'L1';
  process.env.SITE_URL = 'https://gccacalgary.com';
  let sent;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(String(url), /connect\.squareupsandbox\.com/);
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ payment_link: { url: 'https://square.test/x', order_id: 'O1' } }));
  });
  const pay = (body) => request(site).post('/api/create-checkout-session').send(body);

  const { id } = await make(writer, '/events', eventInput({ title: 'Paid Night', youthAges: '6–18' }));
  const { body } = await pay({ type: 'registration', eventSlug: 'paid-night', adults: 2, youth: 1, adultPrice: 1, total: 1 }).expect(200);
  assert.deepEqual(sent.order.line_items.map((i) => [i.name, i.quantity, i.base_price_money.amount]), [
    ['Paid Night — adult admission', '2', 2500], ['Paid Night — child admission (6–18)', '1', 2000], ['Card processing fee', '1', 233]]);
  assert.equal(body.total, 72.33);
  assert.equal(sent.checkout_options.redirect_url, 'https://gccacalgary.com/events?registration=success#register');

  await pay({ type: 'registration', eventSlug: 'special-general-meeting', adults: 2, meals: 2 }).expect(200);
  assert.equal(sent.order.line_items[0].base_price_money.amount, 500);
  await pay({ type: 'membership', category: 'family' }).expect(200);
  assert.equal(sent.order.line_items[0].base_price_money.amount, 2000);

  await writer.api('post', `/events/${id}/cancel`).expect(200);
  await pay({ type: 'registration', eventSlug: 'paid-night', adults: 1 }).expect(400);
  await pay({ type: 'registration', eventSlug: 'nope', adults: 1 }).expect(400);
  await pay({ type: 'membership', category: 'constructor' }).expect(400);
});

test('seat limits set in the dashboard reach the forms script, with the tab it counts', async () => {
  const limited = await make(boss, '/events', eventInput({ title: 'Seat Count Social', membersOnly: true, capacity: 60 }));
  await make(boss, '/events', eventInput({ title: 'Open Door Social' }));
  await make(boss, '/events', eventInput({ title: 'Unpublished Social', capacity: 10 }), false);

  const { body } = await visit('/api/seat-limits').expect(200);
  const key = (await pool.query('SELECT registration_key FROM events WHERE id = $1', [limited.id])).rows[0].registration_key;
  assert.deepEqual(body.events[key], { seats: 60, tab: 'Seat Count Social (Members only) 2090' });
  /* Only published, upcoming events with a limit. */
  assert.ok(Object.values(body.events).every((limit) => limit.seats > 0));
  assert.ok(!Object.values(body.events).some((limit) => /Open Door|Unpublished/.test(limit.tab)));
});

test('the home page survives a database fault', async (t) => {
  t.mock.method(pool, 'query', async () => { throw new Error('down'); });
  t.mock.method(console, 'error', () => {});
  assert.match((await visit('/').expect(200)).text, /id="membershipForm"/);
  await visit('/events').expect(500);
});

test('important actions are in the activity log', async () => {
  const { rows } = await pool.query('SELECT DISTINCT action FROM activity_log');
  const actions = rows.map((r) => r.action);
  for (const action of ['login', 'create', 'publish', 'unpublish', 'cancel', 'upload', 'delete', 'update']) assert.ok(actions.includes(action), action);
});
