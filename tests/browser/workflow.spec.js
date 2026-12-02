const { test, expect } = require('@playwright/test');
const sharp = require('sharp');

const SHOTS = process.env.SHOTS;      // set to a folder to keep screenshots
const shot = async (page, name, fullPage = true) => {
  if (!SHOTS) return;
  if (fullPage) await page.evaluate(() => document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible')));
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

/* Nothing may reach the live spreadsheets or Square. */
let posted;
let problems;
test.beforeEach(async ({ page }) => {
  posted = [];
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
  await page.route(/script\.google\.com|squareup/, (route) => {
    if (route.request().method() === 'POST') posted.push(JSON.parse(route.request().postData()));
    const seats = { 'family-christmas-party': { capacity: 80, taken: 10, remaining: 70 } };
    route.fulfill({ json: { ok: true, seats }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('**/api/news', (route) => route.fulfill({ status: 503, json: {} }));
});
test.afterEach(() => expect(problems).toEqual([]));

async function signIn(page) {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill('boss@example.com');
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
}

test('write, illustrate, preview and publish an article', async ({ page, context }) => {
  await signIn(page);
  await shot(page, 'admin-dashboard');
  await page.getByRole('link', { name: 'Write article' }).click();
  await page.getByLabel(/^Title \*/).fill('Traditional Guyanese Christmas Foods');
  await page.getByLabel(/Short excerpt/).fill('Pepperpot, garlic pork and black cake.');

  const editor = page.locator('.ql-editor');
  await editor.click();
  await page.keyboard.type('Pepperpot simmers for days.');
  await page.keyboard.press('Enter');
  await page.locator('button.ql-list[value="bullet"]').click();
  await page.keyboard.type('Garlic pork');
  await page.locator('button.ql-bold').click();
  await page.keyboard.type(' bold words');
  await expect(page.getByText('8 words')).toBeVisible();
  await page.locator('button.ql-undo').click();
  await page.locator('button.ql-redo').click();
  await expect(editor).toContainText('bold words');

  /* A photograph over the 4 MB limit is scaled in the browser, then inserted. */
  const noise = Buffer.alloc(2600 * 2000 * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919) % 251 ^ (i >> 7) & 255;
  const buffer = await sharp(noise, { raw: { width: 2600, height: 2000, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer();
  expect(buffer.length).toBeGreaterThan(4 * 1024 * 1024);
  page.once('dialog', (dialog) => dialog.accept('A pot of pepperpot'));
  await page.locator('button.ql-image').click();
  await page.locator('[data-upload="picker"]').setInputFiles({ name: 'pepperpot.png', mimeType: 'image/png', buffer });
  await expect(editor.locator('img')).toHaveAttribute('src', /pepperpot/, { timeout: 20000 });

  /* A pasted picture is uploaded too, not embedded in the text. */
  page.once('dialog', (dialog) => dialog.accept('A pasted picture'));
  const pasted = (await sharp({ create: { width: 400, height: 300, channels: 3, background: 'green' } }).png().toBuffer()).toString('base64');
  await editor.evaluate((el, data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, pasted);
  await expect(editor.locator('img[alt="A pasted picture"]')).toHaveAttribute('src', /^\/uploads\/gcca-pasted/);

  await page.locator('#seo > summary').click();
  await expect(page.locator('[data-google-url]')).toHaveText('gccacalgary.com/news/traditional-guyanese-christmas-foods');
  await shot(page, 'admin-article');

  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = await opened;
  await expect(preview.getByText('Only signed-in administrators')).toBeVisible();
  await preview.close();

  await expect(page.locator('.badge--draft')).toBeVisible();
  await expect(editor).toContainText('Garlic pork bold words');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.locator('.badge--published')).toBeVisible();

  await page.goto('/news/traditional-guyanese-christmas-foods');
  await expect(page.locator('.cms-body li strong')).toHaveText(/bold words/);
  await expect(page.locator('.cms-body img[alt="A pot of pepperpot"]')).toBeVisible();
  await expect(page.locator('.cms-body img[alt="A pasted picture"]')).toBeVisible();
  expect(await page.locator('.cms-body').innerHTML()).not.toContain('&nbsp;');
});

test('create and publish an event, then cancel it', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/events/new');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Give the event a name.')).toBeVisible();

  await page.getByLabel(/Event name/).fill('Taste of Guyana 2027');
  await page.getByLabel(/Short description/).fill('An evening of Guyanese cooking.');
  await page.getByLabel(/^Starts/).fill('2027-10-09T16:00');
  await page.getByLabel(/^Ends/).fill('2027-10-09T23:00');
  await page.getByLabel('Venue').fill('SVG Hall');
  await page.getByLabel('Admission').selectOption('paid');
  await page.getByLabel(/Adult ticket/).fill('25');
  await page.getByLabel(/Child ticket/).fill('20');
  await page.getByRole('button', { name: 'Choose image' }).first().click();
  await page.locator('#pickerGrid button').first().click();
  await page.getByPlaceholder('4:00pm').first().fill('4:00pm');
  await page.getByPlaceholder('Doors open').first().fill('Dinner');
  await page.getByLabel(/Describe the cover image/).fill('');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.locator('[data-field="imageAlt"] .error')).toHaveText('Describe the cover image.');
  await page.getByLabel(/Describe the cover image/).fill('A plate of food');
  await shot(page, 'admin-event');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.locator('.badge--published')).toBeVisible();

  await page.goto('/events/taste-of-guyana-2027');
  await expect(page.getByText('4:00pm – 11:00pm')).toBeVisible();
  await shot(page, 'event-page');
  await page.getByRole('link', { name: 'Get tickets' }).first().click();
  await expect(page.locator('#eventChoice')).toHaveValue('taste-of-guyana-2027');
  await expect(page.locator('#orderTotal')).toHaveText('$25');

  await page.goto('/admin/events?search=2027');
  await page.getByRole('link', { name: 'Taste of Guyana 2027' }).click();
  await page.getByRole('button', { name: 'Cancel event' }).click();
  await page.locator('#confirmYes').click();
  await expect(page.locator('.badge--cancelled')).toBeVisible();
  await page.goto('/events/taste-of-guyana-2027');
  await expect(page.getByText('This event has been cancelled.')).toBeVisible();
});

test('the registration form still sends what the spreadsheet expects', async ({ page }) => {
  /* A meeting called as needed, so this test does not stop working on some date. */
  await page.goto('/events?event=special-general-meeting#register');
  await expect(page.locator('#eventChoice')).toHaveValue('special-general-meeting');
  await page.locator('#regName').fill('Test Person');
  await page.locator('#regEmail').fill('test@example.com');
  await page.locator('#regTerms').check();
  await page.locator('#regSignature').fill('Test Person');
  await page.locator('#registerBtn').click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toMatchObject({
    type: 'registration', eventSlug: 'special-general-meeting', eventName: 'Special General Meeting',
    adults: 1, youth: 0, meals: 0, total: 0, refundTier: 'standard',
  });
});

test('public pages: search, past events, no sideways scrolling on a phone', async ({ page }) => {
  await page.goto('/news');
  await page.locator('#newsSearch').fill('sports');
  await expect(page.locator('[data-search-count]')).toContainText('result');
  await expect(page.locator('#stories .story-lead-grid')).toHaveCount(0);
  await page.goto('/events');
  const toggle = page.locator('#pastToggle');
  await toggle.click();
  await expect(page.locator('#pastList .event-card[hidden]')).toHaveCount(0);

  for (const [width, label] of [[1280, 'desktop'], [390, 'phone']]) {
    await page.setViewportSize({ width, height: 850 });
    for (const path of ['/', '/events', '/news', '/events/taste-of-guyana', '/news/we-are-looking-for-volunteers']) {
      await page.goto(path);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(extra, `${path} at ${width}`).toBeLessThanOrEqual(0);
      await shot(page, `${label}${path.replace(/\//g, '-')}`);
    }
  }
});

test('a table survives the editor, and rows can be added', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/news?search=season');
  await page.getByRole('link', { name: /2026–2027 community season/ }).first().click();
  const editor = page.locator('.ql-editor');
  await expect(editor.locator('tr')).toHaveCount(9);
  await editor.locator('td', { hasText: 'May 22, 2027' }).click();
  await page.getByRole('button', { name: 'Add table row' }).click();
  await expect(editor.locator('tr')).toHaveCount(10);
  await editor.locator('tr').last().locator('td').first().click();
  await page.getByRole('button', { name: 'Delete table row' }).click();
  await expect(editor.locator('tr')).toHaveCount(9);
  await editor.locator('td', { hasText: 'May 22, 2027' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' (Sat)');
  const saved = page.waitForResponse((res) => res.request().method() === 'PATCH');
  await page.getByRole('button', { name: /^(Save|Update)/ }).first().click();
  expect((await saved).status()).toBe(200);
  await page.goto('/news/whats-coming-up-this-season');
  await expect(page.locator('.cms-body th')).toHaveCount(3);
  await expect(page.locator('.cms-body tbody tr')).toHaveCount(8);
  await expect(page.locator('.cms-body td', { hasText: '(Sat)' })).toHaveCount(1);
});

test('long pages: every width, contents, copy link, flyer viewer and register bar', async ({ page, context }) => {
  test.setTimeout(180000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/sitemap.xml');
  const paths = [...(await page.content()).matchAll(/\/((?:events|news)\/[a-z0-9-]+)/g)].map((match) => '/' + match[1]);
  const pages = [...new Set(paths)];
  expect(pages.length).toBeGreaterThanOrEqual(20);
  for (const path of pages) {
    await page.goto(path);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }

  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/news/whats-coming-up-this-season');
  const toc = page.locator('[data-toc]');
  await expect(toc).not.toHaveAttribute('open', '');
  await toc.locator('summary').focus();
  await page.keyboard.press('Enter');
  await toc.getByRole('link').nth(3).click();
  await expect(page).toHaveURL(/#/);
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('.cms-share__status')).toHaveText('Link copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://gccacalgary.com/news/whats-coming-up-this-season');

  await page.goto('/events/taste-of-guyana');
  await expect(page.locator('[data-event-bar]')).toHaveCount(0);
  await page.locator('.cms-flyers button').first().click();
  await expect(page.locator('#lightbox img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox')).toBeHidden();

  /* Called as needed, so it stays open on any date. */
  await page.goto('/events/special-general-meeting');
  const bar = page.locator('[data-event-bar]');
  await expect(bar).toBeHidden();
  await page.locator('.cms-share').scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo({ top: document.querySelector('[data-main-cta]').getBoundingClientRect().bottom + scrollY + 20, behavior: 'instant' }));
  await expect(bar).toBeVisible();
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect(bar).toBeHidden();
});

test('dashboard works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await signIn(page);
  for (const path of ['/admin', '/admin/events', '/admin/events/new', '/admin/news', '/admin/media', '/admin/users', '/admin/settings']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  await page.goto('/admin/events');
  await shot(page, 'admin-phone', false);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Media Library' }).click();
  await expect(page.getByRole('heading', { name: 'Media Library' })).toBeVisible();
});
