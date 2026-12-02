/* The site on a freshly erased test database, for Playwright. */
const { site, reset, addAdmin } = require('../setup');

(async () => {
  await reset();
  await require('../../scripts/db-import')();
  await require('../../scripts/content-update').apply({ backupDir: process.env.UPLOAD_DIR });
  await addAdmin('boss@example.com', 'super');
  site.listen(3222);
})();
