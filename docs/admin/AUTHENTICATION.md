# Authentication

- **No registration page.** The first Super Administrator is created from a terminal:
  `npm run admin:create -- person@example.com "Full Name"`. It prints a one-time link for choosing a
  password. Running it again for the same email recovers a locked-out account.
- **Everyone else** is added under Administrators. The dashboard shows a link to pass on privately.
  It works once and lasts 24 hours. Only its SHA-256 hash is stored.
- **The site sends no email.** A forgotten password is handled by a Super Administrator making a new link.
- **Passwords:** Argon2id, at least 12 characters.
- **Sessions** are on the server (`admin_sessions`). The cookie is HttpOnly and SameSite=Lax, and in
  production Secure with the `__Host-` prefix. The session id changes at every sign-in.
  Sessions end after 2 idle hours, or 12 hours in all.
- **Revocation:** the account is read on every request. Turning it off, changing its role or
  setting a new password ends its sessions at once.
- **Rate limit:** in 15 minutes, 5 attempts per email and 20 per network address. Someone could
  use this to lock a known email out for 15 minutes.
- **localStorage** holds only whether the sidebar is open.

## Roles

| | Editor | Content Administrator | Super Administrator |
|---|---|---|---|
| Create and edit drafts, upload images, edit image descriptions | ✓ | ✓ | ✓ |
| Publish, unpublish, cancel, archive, edit live content, delete images | | ✓ | ✓ |
| Accounts and settings | | | ✓ |

The server checks the role on every request; hidden buttons are only a convenience.
The last active Super Administrator cannot be demoted or turned off.
