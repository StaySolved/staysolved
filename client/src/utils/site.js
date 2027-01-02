// client/src/utils/site.js
// Which kind of site this is, from the tag the server writes into the page
// (server/services/siteService.js): 'demo' on the public demo site, 'install' on a
// plant's own install, or null when the page didn't come from the server (the
// development server), so the caller asks /api/demo instead. With no page at all it is the
// build drawing the demo site's pages (prerender.js).

export const siteKind = () => (typeof document === 'undefined'
  ? 'demo'
  : document.querySelector('meta[name="staysolved-site"]')?.getAttribute('content') || null);

/** The demo site's pages for anyone, signed in or not (PUBLIC_PAGES in the server's siteService) */
export const PUBLIC_PATHS = ['/', '/install'];

/**
 * True when this visit opened on one of them. They are the same for everybody, so the app
 * draws them at once and lets the sign-in check finish behind them (App.js): a visitor sees
 * the page sooner, and a search engine sees it at all.
 */
export const openedOnPublicPage = () => siteKind() === 'demo'
  && PUBLIC_PATHS.includes(window.location.pathname.replace(/(.)\/$/, '$1'));
