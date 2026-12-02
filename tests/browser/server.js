/* The site on a freshly erased test database, for Playwright. */
const { site, reset, addAdmin } = require('../setup');

(async () => {
  await reset();
  await require('../../scripts/db-import')();
  await addAdmin('boss@example.com', 'super');
  site.listen(3222);
})();
