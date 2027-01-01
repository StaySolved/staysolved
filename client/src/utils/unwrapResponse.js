// client/src/utils/unwrapResponse.js
// Centralized API response unwrapping
// Handles the nested response.data.data || response.data || response pattern

/**
 * Unwrap an API response to get the actual data payload.
 * Handles inconsistencies in how the API wraps responses:
 *   - response.data.data (wrapped by axios + server responsePatterns)
 *   - response.data (wrapped by axios only)
 *   - response (raw data)
 *
 * @param {Object} response - The API response object
 * @returns {*} The unwrapped data
 */
export const unwrapResponse = (response) =>
  response.data?.data || response.data || response;
