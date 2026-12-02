/* What each role may do. Every protected route asks can(); nothing else decides. */

const ROLES = {
  super: { label: 'Super Administrator', can: ['draft', 'upload', 'publish', 'deleteMedia', 'users', 'settings'] },
  content: { label: 'Content Administrator', can: ['draft', 'upload', 'publish', 'deleteMedia'] },
  editor: { label: 'Editor', can: ['draft', 'upload'] },
};

const can = (user, permission) => Boolean(user && ROLES[user.role] && ROLES[user.role].can.includes(permission));

module.exports = { ROLES, can };
