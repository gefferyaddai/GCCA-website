/* Validation for everything the dashboard sends. Unknown fields are dropped. */

const { z } = require('zod');
const { HttpError, cleanHtml } = require('./utils');

const text = (max) => z.string().trim().max(max, `Keep this under ${max} characters.`).default('');
const html = z.string().max(300000, 'This text is too long.').default('').transform(cleanHtml);
const id = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().int().positive().nullable());
const dollars = z.preprocess((v) => (v === '' || v === undefined ? null : v),
  z.coerce.number({ error: 'Enter a number.' }).int('Use whole dollars.').min(0).max(10000).nullable());
const count = (min, max) => z.preprocess((v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().int().min(min).max(max).nullable());
const flag = z.boolean().default(false);
/* What <input type="datetime-local"> sends: Calgary time, no zone. */
const localTime = z.string().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, 'Choose a date and time.')
  .refine((v) => !v || !Number.isNaN(Date.parse(v + 'Z')), 'That date does not exist.')
  .default('').transform((v) => v || null);
const webUrl = z.string().trim().max(500).default('')
  .refine((v) => !v || (URL.canParse(v) && /^https?:$/.test(new URL(v).protocol)), 'Enter a full link starting with https://');
const slug = z.string().trim().toLowerCase().max(80).default('')
  .refine((v) => !v || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v), 'Use lowercase letters, numbers and hyphens only.');
const mediaIds = z.array(z.coerce.number().int().positive()).max(60).default([]).transform((ids) => [...new Set(ids)]);

const seo = {
  slug,
  seoTitle: text(120),
  seoDescription: text(320),
  socialImageId: id,
  noindex: flag,
};
const version = z.coerce.number().int().positive().optional();

const event = z.object({
  version,
  title: z.string().trim().min(1, 'Give the event a name.').max(150),
  shortDescription: text(400),
  descriptionHtml: html,
  recapHtml: html,
  category: text(60),
  imageId: id,
  imageAlt: text(400),
  startsAt: localTime,
  endsAt: localTime,
  timeTbd: flag,
  timeNote: text(200),
  dateTbd: flag,
  tentative: flag,
  onCall: flag,
  venue: text(200),
  address: text(300),
  contact: text(300),
  admission: z.enum(['free', 'paid', 'tba']).default('tba'),
  adultPrice: dollars,
  youthPrice: dollars,
  mealPrice: dollars,
  freeUnder: count(2, 18),
  adultAges: text(40),
  youthAges: text(40),
  membersOnly: flag,
  special: flag,
  childGifts: flag,
  capacity: count(1, 100000),
  registrationUrl: webUrl,
  registrationDeadline: localTime,
  schedule: z.array(z.object({ time: text(60), title: text(300) })).max(60).default([])
    .transform((list) => list.filter((row) => row.title)),
  faqs: z.array(z.object({ question: text(300), answer: text(2000) })).max(60).default([])
    .transform((list) => list.filter((row) => row.question && row.answer)),
  gallery: mediaIds,
  flyers: mediaIds,
  ...seo,
}).superRefine((value, ctx) => {
  const issue = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (value.admission === 'paid' && !(value.adultPrice > 0)) issue('adultPrice', 'Enter the adult ticket price.');
  if (value.admission === 'paid' && value.youthPrice === null) issue('youthPrice', 'Enter the child price (0 if free).');
  if (value.endsAt && !value.startsAt) issue('startsAt', 'Add a start before the end.');
  if (value.endsAt && value.startsAt && value.endsAt < value.startsAt) issue('endsAt', 'The end is before the start.');
}).transform(({ admission, ...value }) => ({
  ...value,
  adultPrice: admission === 'paid' ? value.adultPrice : admission === 'free' ? 0 : null,
  youthPrice: admission === 'paid' ? value.youthPrice : admission === 'free' ? 0 : null,
  mealPrice: value.mealPrice || null,
}));

const article = z.object({
  version,
  title: z.string().trim().min(1, 'Give the article a title.').max(200),
  excerpt: text(500),
  contentHtml: html,
  imageId: id,
  imageAlt: text(400),
  author: text(120),
  category: text(60),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  placement: z.enum(['normal', 'featured', 'secondary']).default('normal'),
  publishedAt: localTime,
  ...seo,
});

const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'));
const role = z.enum(['super', 'content', 'editor']);
const password = z.string().min(12, 'Use at least 12 characters.').max(200);

const schemas = {
  event,
  article,
  media: z.object({ alt: text(400), caption: text(400) }),
  login: z.object({ email, password: z.string().min(1).max(200) }),
  setPassword: z.object({ token: z.string().min(20).max(200), password }),
  changePassword: z.object({ current: z.string().min(1).max(200), password }),
  newUser: z.object({ email, name: z.string().trim().min(1, 'Enter a name.').max(120), role }),
  editUser: z.object({ name: z.string().trim().min(1).max(120), role, active: z.boolean() }).partial(),
  settings: z.object({
    homeEvents: z.coerce.number().int().min(1).max(6),
    newsPerPage: z.coerce.number().int().min(3).max(30),
    contactEmail: email,
  }),
};

function parse(name, body) {
  const result = schemas[name].safeParse(body || {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[String(issue.path[0] || 'form')] ??= issue.message;
  throw new HttpError(400, 'Please check the highlighted fields.', fields);
}

module.exports = { parse };
