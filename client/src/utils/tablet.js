// client/src/utils/tablet.js
// Whether this browser is a shared tablet the plant registered (the server's
// services/tabletService.js). The tablet's token is kept in this browser only; a browser
// that cannot keep it is simply not a registered tablet.

const STORAGE_KEY = 'staysolved.tablet';

/** This tablet's token, or '' */
export const tabletToken = () => {
  try { return window.localStorage.getItem(STORAGE_KEY) || ''; } catch (error) { return ''; }
};

/** Keep (or with '' forget) this tablet's token. @returns {boolean} whether it was kept */
export const keepTabletToken = (token) => {
  try {
    if (token) window.localStorage.setItem(STORAGE_KEY, token);
    else window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch (error) {
    return false;
  }
};
