/* PostgreSQL access. Every value goes through a $1-style parameter; nothing from
   a request is ever concatenated into SQL. */

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,                          // each serverless instance holds its own pool
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 8000,
});
pool.on('error', (error) => console.error('[db] idle connection failed:', error.message));

const query = (text, params) => pool.query(text, params);
const rows = async (text, params) => (await pool.query(text, params)).rows;
const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;

/* Runs fn(client) in a transaction: all of it is saved, or none of it. */
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, rows, one, transaction };
