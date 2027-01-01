/**
 * Application identity.
 *
 * Self-hosted installs can rebrand by setting REACT_APP_NAME in client/.env.
 * Server counterpart: server/constants/app.js (APP_NAME).
 * The logo draws this name with a full stop after it (common/Typography/AppLogo.js), and a
 * sentence that names the app takes it from here ({{aPP_NAME}} or {{app}} in src/locales).
 * What cannot read this spells the name out: client/index.html, client/public/manifest.json
 * and maintenance.html, and client/scripts/third-party-notices.js. The demo plants' names
 * ("StaySolved Cookie Co.": components/landing/plants.js and site.json) are the plants' own,
 * the same as in the server's packs, and do not follow REACT_APP_NAME.
 * The GitHub link comes from the server (GITHUB_URL, sent with GET /api/demo), so it needs
 * no rebuild.
 */

export const APP_NAME = process.env.REACT_APP_NAME || 'StaySolved';

/**
 * The public demo plant, offered on an empty dashboard ("See a plant running").
 * Hidden until set: REACT_APP_DEMO_URL in client/.env.
 */
export const DEMO_URL = process.env.REACT_APP_DEMO_URL || '';

/** Contact address on the demo site's pages ({{email}} in site.json's sentences). */
export const CONTACT_EMAIL = 'insight@staysolved.com';
