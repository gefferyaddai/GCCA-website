/* ==========================================================================
   SEO configuration — the single source of truth for page metadata.

   The site is served as static HTML with no build step, so each page carries
   its own copy of this metadata between <!-- SEO:START --> and <!-- SEO:END -->.
   After changing anything here:

     npm run seo:print -- about     prints the block to paste into about.html
     npm run seo:check              fails if any page no longer matches

   Organization facts must match what is printed on the site (about.html,
   governance section, and the footer). Do not add anything unverified.
   ========================================================================== */

const site = {
  url: 'https://gccacalgary.com',
  name: 'GCCA Calgary',
  locale: 'en_CA',
  language: 'en-CA',
  /* lastmod of the pages below in the sitemap. Change it when their content changes. */
  pagesUpdated: '2026-12-02',
};

const organization = {
  name: 'Guyana Canada Cultural Association (Calgary)',
  alternateName: 'GCCA Calgary',
  logo: '/GCCA-logo-nobg.png',
  description: 'A volunteer-run non-profit society celebrating Guyanese heritage, connecting generations, and building community across Calgary. Founded 25 April 1991.',
  foundingDate: '1991-04-25',
  areaServed: 'Calgary, Alberta, Canada',
  email: 'gccacalgary@gmail.com',
  sameAs: [
    'https://www.facebook.com/GccaCalgary/',
    'https://www.instagram.com/gccacalgary/',
  ],
  address: {
    streetAddress: 'PO Box 47115, RPO Creekside',
    addressLocality: 'Calgary',
    addressRegion: 'AB',
    postalCode: 'T3P 0B9',
    addressCountry: 'CA',
  },
};

const images = {
  home: { path: '/assets/og-home.jpg', width: 1280, height: 672, alt: 'GCCA Calgary, the Guyana Canada Cultural Association' },
  about: { path: '/assets/og-about.jpg', width: 1328, height: 697, alt: 'Scenes of Guyanese celebration' },
  events: { path: '/assets/og-events.jpg', width: 888, height: 466, alt: 'A crowd at an outdoor Guyanese festival' },
  culture: { path: '/assets/og-culture.jpg', width: 650, height: 341, alt: 'Guyanese culture and heritage' },
  carifest: { path: '/assets/carifest/band-downtown.jpg', width: 1920, height: 1080, alt: 'The GCCA band in costume at Carifest, with the downtown Calgary skyline behind them' },
};

/* `parents` lists the keys of the pages above this one, for breadcrumbs.
   Home is always added first. `label` matches the wording in the navigation. */
const pages = {
  home: {
    file: 'views/home.ejs',
    path: '/',
    label: 'Home',
    title: 'Guyanese Community in Calgary | GCCA Calgary',
    description: "Discover Calgary's Guyanese community with GCCA. Explore cultural events, celebrate Guyanese heritage, meet new people and become a member today.",
    image: images.home,
  },
  about: {
    file: 'about.html',
    path: '/about',
    label: 'About',
    title: 'About Our Guyanese Association | GCCA Calgary',
    description: 'Learn about GCCA Calgary, a Guyanese cultural association established in 1991. Meet our executive team, explore our history and discover our mission.',
    image: images.about,
  },
  events: {
    file: 'views/events/index.ejs',
    path: '/events',
    label: 'Events',
    title: 'Guyanese & Caribbean Events in Calgary | GCCA',
    description: 'Explore upcoming Guyanese and Caribbean events in Calgary, from cultural festivals and family gatherings to Independence Day celebrations.',
    image: images.events,
  },
  culture: {
    file: 'culture.html',
    path: '/culture',
    label: 'Culture',
    title: 'Guyanese Culture, Food & Traditions | GCCA Calgary',
    description: 'Explore Guyanese culture through traditional food, music, festivals, folklore and history. Experience Guyanese heritage with GCCA Calgary.',
    image: images.culture,
  },
  carifest: {
    file: 'carifest.html',
    path: '/carifest',
    label: 'Carifest',
    title: 'Carifest Calgary | Guyanese Carnival & Parade',
    description: 'Experience Carifest Calgary with GCCA. Explore Guyanese carnival costumes, Caribbean music, parade highlights and opportunities to participate.',
    image: images.carifest,
  },
  news: {
    file: 'views/news/index.ejs',
    path: '/news',
    label: 'News',
    title: 'Guyanese Community News & Stories | GCCA Calgary',
    description: "Stay connected with Calgary's Guyanese community. Read GCCA news, cultural stories, event highlights and community announcements.",
    image: images.home,
  },
  bylaws: {
    file: 'bylaws.html',
    path: '/bylaws',
    label: 'By-laws',
    parents: ['about'],
    title: 'By-laws of Our Guyanese Association | GCCA Calgary',
    description: 'Read the by-laws of the Guyana Canada Cultural Association (Calgary): membership, officers, meetings, voting and governance. Save a copy as a PDF.',
    image: images.about,
  },
  policy: {
    file: 'policy.html',
    path: '/policy',
    label: 'Cancellation & refunds',
    parents: ['events'],
    title: 'Event Cancellation & Refund Policy | GCCA Calgary',
    description: "GCCA Calgary's event cancellation and refund policy: notice periods for standard and special events, refund processing times and who to contact.",
    image: images.events,
  },
};

module.exports = { site, organization, images, pages };
