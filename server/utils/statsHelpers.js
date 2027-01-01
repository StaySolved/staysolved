// server/utils/statsHelpers.js
// Shared utility functions for statistics and analytics routes
// Used by: userStats, userActivity, analytics routes

const { APIError } = require('./APIError');

/**
 * Allowed date range values for query parameter validation
 */
const ALLOWED_DATE_RANGES = ['7', '30', '90', '365', 'all'];

/**
 * Validate and parse a dateRange query parameter.
 * Throws APIError.validation if the value is not in the allowed list.
 *
 * @param {string} dateRange - Raw query param value (default: '30')
 * @returns {{ startDate: Date|null, endDate: Date }} Parsed date range
 */
const getDateRange = (dateRange = '30') => {
  if (!ALLOWED_DATE_RANGES.includes(dateRange)) {
    throw APIError.validation(
      `Invalid dateRange value "${dateRange}". Allowed: ${ALLOWED_DATE_RANGES.join(', ')}`
    );
  }

  const endDate = new Date();
  let startDate = null;

  if (dateRange !== 'all') {
    // Midnight in the plant, that many days ago (not midnight of the server's UTC clock)
    const days = parseInt(dateRange, 10);
    const moment = require('moment-timezone');
    const { getFacilityTimezone } = require('../config/timezone.config');
    startDate = moment.tz(getFacilityTimezone()).startOf('day').subtract(days, 'days').toDate();
  }

  return { startDate, endDate };
};

/**
 * Format milliseconds to human-readable duration string.
 *
 * @param {number} ms - Duration in milliseconds
 * @returns {string} Formatted string (e.g., '2h 15m', '45m 30s', '12s', '0m')
 */
const formatDurationMs = (ms) => {
  if (!ms || ms <= 0) return '0m';

  const hours = Math.floor(ms / (1000 * 60 * 60));
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((ms % (1000 * 60)) / 1000);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
};

module.exports = {
  ALLOWED_DATE_RANGES,
  getDateRange,
  formatDurationMs
};
