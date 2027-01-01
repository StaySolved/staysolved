// client/src/i18n/errors.js
// Messages for errors from the server, in the person's language. The server
// sends English and a code (INVALID_CREDENTIALS, DEMO_LOCKED, ...). In English its own
// words show, so nothing changes; in another language the code's line from errors.json
// shows (DEMO_LOCKED and others pick a line by details.reason), and the server's words
// when that language has no line for the code yet.

import i18n, { DEFAULT_LANGUAGE } from './index';

/**
 * @param {Error|Object} err - an ApiError (code in err.data.code) or anything with a message
 * @param {string} [fallbackKey] - shown when there is no message at all, e.g. 'issues:report.failed'
 * @param {Object} [values] - the fallback line's placeholders
 * @returns {string}
 */
export function errorMessage(err, fallbackKey = 'errors:UNKNOWN', values = undefined) {
  const code = err?.data?.code || err?.code;
  const reason = err?.data?.details?.reason;
  if (code && i18n.language !== DEFAULT_LANGUAGE) {
    const key = [reason && `errors:${code}.${reason}`, `errors:${code}`].find(k => k && i18n.exists(k) && typeof i18n.t(k) === 'string');
    if (key) return i18n.t(key);
  }
  return err?.message || i18n.t(fallbackKey, values);
}

export default errorMessage;
