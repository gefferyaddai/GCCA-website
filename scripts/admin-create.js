/* Creates a Super Administrator, or recovers one who is locked out, and prints a
   one-time link for choosing a password. No password is ever typed here.

     npm run admin:create -- person@example.com "Full Name"                    */

const { pool, one } = require('../server/db');
const users = require('../server/services/user.service');

async function main() {
  const [email, name] = process.argv.slice(2);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || !name) {
    throw new Error('Usage: npm run admin:create -- person@example.com "Full Name"');
  }

  const admin = await one(
    `INSERT INTO admins (email, name, role) VALUES ($1, $2, 'super')
     ON CONFLICT (lower(email)) DO UPDATE SET role = 'super', active = true, updated_at = now()
     RETURNING id`, [email.trim().toLowerCase(), name]);
  const link = await users.createResetLink(admin.id);
  console.log('Open this link within 24 hours to choose a password:\n\n  ' + link + '\n');
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => pool.end());
