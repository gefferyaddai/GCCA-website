const { rows, transaction } = require('../db');
const content = require('./content.service');

const DEFAULTS = { homeEvents: 3, newsPerPage: 9, contactEmail: 'gccacalgary@gmail.com' };

const get = async () => ({
  ...DEFAULTS,
  ...Object.fromEntries((await rows('SELECT key, value FROM settings')).map((r) => [r.key, r.value])),
});

const save = (values, user) => transaction(async (db) => {
  for (const [key, value] of Object.entries(values)) {
    await db.query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
  }
  await content.log(db, user, 'update', 'settings', null, 'Website settings');
});

module.exports = { get, save };
