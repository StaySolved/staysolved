// server/config/cookieConfig.js
// Cookie security hardening
const config = require('../config');

/**
 * Whether cookies are sent over HTTPS only. COOKIE_SECURE=true or false decides; without
 * it, they follow the connection: HTTPS-only when the request came over HTTPS (directly
 * or through a trusted proxy, app.js), so an install opened over plain http on a plant
 * network still signs people in. Without a request, production means HTTPS.
 */
const isSecure = (req) => {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return req ? req.secure : config.NODE_ENV === 'production';
};

/**
 * @param {string} expiresIn - e.g. '15m', '7d'
 * @param {Object} [req] - the request, to match HTTPS-only to the connection
 */
const getCookieOptions = (expiresIn = '1d', req = null) => {
  // Parse expiration time
  const value = parseInt(expiresIn);
  const unit = expiresIn.slice(-1);
  let maxAgeMs;

  switch(unit) {
    case 'd': maxAgeMs = value * 24 * 60 * 60 * 1000; break;
    case 'h': maxAgeMs = value * 60 * 60 * 1000; break;
    case 'm': maxAgeMs = value * 60 * 1000; break;
    default: maxAgeMs = 24 * 60 * 60 * 1000; // default 1 day
  }

  const options = {
    httpOnly: true,                           // Prevents JavaScript access (XSS protection)
    secure: isSecure(req),                   // HTTPS only over HTTPS
    sameSite: config.NODE_ENV === 'production' ? 'strict' : 'lax', // CSRF protection
    maxAge: maxAgeMs,                        // Cookie expiration
    path: '/'                                // Available throughout the site
  };

  // Restrict cookie scope to the application's primary domain
  // to prevent subdomain leakage. Set COOKIE_DOMAIN in production.
  if (process.env.COOKIE_DOMAIN) {
    options.domain = process.env.COOKIE_DOMAIN;
  }

  return options;
};

module.exports = {
  accessTokenCookie: 'access_token',
  refreshTokenCookie: 'refresh_token',
  getCookieOptions
};
