// client/src/utils/site.js
// Which kind of site this is, from the tag the server writes into the page
// (server/services/siteService.js): 'demo' on the public demo site, 'install' on a
// plant's own install, or null when the page didn't come from the server (the
// development server), so the caller asks /api/demo instead.

export const siteKind = () => document.querySelector('meta[name="staysolved-site"]')?.getAttribute('content') || null;
