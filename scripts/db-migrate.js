/* Applies every database/migrations/*.sql file that has not run yet, in order,
   each in its own transaction.   npm run db:migrate                           */

const fs = require('fs');
const path = require('path');
const { pool, transaction } = require('../server/db');

const folder = path.join(__dirname, '..', 'database', 'migrations');

async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);

  for (const name of fs.readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()) {
    await transaction(async (client) => {
      /* One migration at a time, even if two people run this together. */
      await client.query('SELECT pg_advisory_xact_lock(1991)');
      const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
      if (done.rowCount) return;
      await client.query(fs.readFileSync(path.join(folder, name), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      console.log('Applied ' + name);
    });
  }
}

module.exports = migrate;

if (require.main === module) {
  migrate()
    .then(() => console.log('Database is up to date.'))
    .catch((error) => { console.error('Migration failed:', error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
