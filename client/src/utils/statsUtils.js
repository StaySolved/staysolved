// client/src/utils/statsUtils.js
// Shared utility functions for statistics and analytics pages
// Used by: UserStats, UserActivityTab, and other stats-related components
import i18n from '../i18n';

/**
 * Format milliseconds to human-readable duration
 * Handles days, hours, and minutes gracefully
 *
 * @param {number} ms - Duration in milliseconds
 * @returns {string} Formatted duration (e.g., '2d 5h', '3h 20m', '15m', 'N/A')
 */
export const formatDurationMs = (ms) => {
  if (!ms || ms <= 0) return 'N/A';

  const hours = Math.floor(ms / (1000 * 60 * 60));
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));

  if (hours > 24) {
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return `${days}d ${remainingHours}h`;
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
};

/**
 * Get human-readable label for a date range filter value
 *
 * @param {string} dateRange - '7', '30', '90', '365', or 'all'
 * @returns {string} Label (e.g., 'Last 30 Days', 'All Time')
 */
export const getDateRangeLabel = (dateRange) => {
  switch (dateRange) {
    case '7': return i18n.t('common:statsUtils.last7Days');
    case '30': return i18n.t('common:statsUtils.last30Days');
    case '90': return i18n.t('common:statsUtils.last90Days');
    case '365': return i18n.t('common:statsUtils.lastYear');
    case 'all': return i18n.t('common:statsUtils.allTime');
    default: return i18n.t('common:statsUtils.last30Days');
  }
};
