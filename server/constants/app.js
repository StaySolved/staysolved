/**
 * Application identity.
 *
 * Self-hosted installs can rebrand by setting APP_NAME in server/.env.
 * Client counterpart: client/src/constants/app.js (REACT_APP_NAME).
 */

module.exports = {
  APP_NAME: process.env.APP_NAME || 'StaySolved',
  // Where this project's source code is: the app's About window links here unless
  // GITHUB_URL names a plant's own changed copy (services/plantSettingsService.js)
  SOURCE_URL: 'https://github.com/staysolved/staysolved',
};
