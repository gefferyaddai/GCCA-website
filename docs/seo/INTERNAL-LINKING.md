# Internal linking

## Contextual links added

| Anchor text | Destination | Found on |
|---|---|---|
| Guyanese community in Calgary | `/` | About (Who We Are), News (intro) |
| Guyanese cultural association | `/about` | Home (who we are) |
| upcoming cultural events | `/events` | Home (events preview), Culture (closing section) |
| Guyanese heritage | `/culture` | Home (Culture pillar), Carifest (story) |
| Guyanese food and traditions | `/culture#food` | Events (intro) |
| Carifest Calgary | `/carifest` | Events (Carifest section) |
| community news and stories | `/news` | About (follow along) |

## Link format

Use clean, root-relative URLs: `/about`, `/events#register`, `/#membership`.

- Do not use `about.html`. It still works, through a 308 redirect.
- Opening a page straight from disk (`file://`) no longer follows these links.
  Use `npm start`.
- `npm run seo:check` fails on links to unknown pages, `.html` links and missing
  anchors, including links inside `js/news-data.js`.

`api/create-checkout-session.js` still returns people to `/events.html?...` and
`/index.html?...` after payment. Payment code was out of scope, and the redirect
keeps the query string.
