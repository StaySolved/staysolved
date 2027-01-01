// client/src/components/app/SMED/utils/changeoverUtils.js
// Shared utility functions for SMED changeover components
// (ChangeoverDashboard.js and ChangeoverList.js)

import i18n from '../../../../i18n';
import { runSays } from '../../../../utils/runs';
import { plantToday } from '../../../../i18n/format';

/**
 * Format duration in minutes to human-readable string
 * @param {number} minutes - Duration in minutes
 * @returns {string} Formatted duration (e.g., "2h 30m" or "45m")
 */
export const formatDuration = (minutes) => {
  if (minutes == null) return 'N/A';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
};

/**
 * The names of the toolings a changeover comes from or goes to. A changeover keeps the
 * toolings themselves, each with its name as it was: [{ tooling, name, names }].
 * @param {Object} changeover
 * @param {'from'|'to'} field
 * @param {Function} [localName] - useLocalName()'s picker, for the person's language
 * @returns {string[]} with one entry saying so when there is none
 */
export const getToolingsArray = (changeover, field, localName = (item, key) => item[key]) => {
  const kept = changeover[field === 'from' ? 'fromToolings' : 'toToolings'] || [];
  if (kept.length > 0) return kept.map(tooling => localName(tooling, 'name'));
  return field === 'from' ? [i18n.t('smed:changeoverUtils.newSetup')] : [i18n.t('common:words.unknown')];
};

/**
 * Get status variant for Badge component
 * @param {string} status - Changeover status
 * @param {boolean} isOverdue - Whether changeover is overdue
 * @returns {string} Badge variant name
 */
export const getStatusVariant = (status, isOverdue = false) => {
  if (isOverdue) return 'error';
  switch (status) {
    case 'scheduled': return 'warning';
    case 'in_progress': return 'info';
    case 'completed': return 'success';
    case 'abandoned': return 'neutral';
    default: return 'neutral';
  }
};

/**
 * Get human-readable status label
 * @param {string} status - Changeover status
 * @param {boolean} isOverdue - Whether changeover is overdue
 * @returns {string} Status label
 */
export const getStatusLabel = (status, isOverdue = false) => {
  if (isOverdue) return i18n.t('smed:changeoverUtils.overdue');
  switch (status) {
    case 'scheduled': return i18n.t('smed:changeoverUtils.scheduled');
    case 'in_progress': return i18n.t('smed:changeoverUtils.inProgress');
    case 'completed': return i18n.t('smed:changeoverUtils.completed');
    case 'abandoned': return i18n.t('smed:changeoverUtils.abandoned');
    default: return status;
  }
};

/**
 * Truncate long text with ellipsis
 * @param {string} text - Text to truncate
 * @param {number} maxLength - Maximum length before truncation
 * @returns {string} Truncated text
 */
export const truncateText = (text, maxLength = 35) => {
  if (!text || text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
};

/**
 * Format date for display
 * @param {string} dateString - ISO date string
 * @returns {string} Formatted date
 */
export const formatDate = (dateString) => {
  const date = new Date(dateString);
  return date.toLocaleDateString(i18n.language, { 
    month: 'short', 
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
};

/**
 * Get date string for URL navigation (YYYY-MM-DD format)
 * @param {string} dateString - ISO date string
 * @returns {string} Date in YYYY-MM-DD format
 */
export const getDateParam = (dateString) => {
  // The plant's day of that moment (an evening changeover is not tomorrow's)
  return plantToday(dateString);
};

/**
 * A changeover's kind and its target time in one line: "Coil change · target 15 min".
 * '' when it has neither.
 * @param {Object} changeover - with kind ({ name, names }) and targetMinutes
 * @param {Function} [localName] - useLocalName()'s picker
 */
export const kindSays = (changeover, localName = (item, key) => item[key]) => [
  changeover.kind?.name ? localName(changeover.kind, 'name') : '',
  changeover.targetMinutes ? i18n.t('smed:changeoverUtils.target', { minutes: changeover.targetMinutes }) : ''
].filter(Boolean).join(' · ');

/**
 * What the line makes after a changeover, where that was said: "Oat Cookie · WO-12", '' when
 * it was not.
 * @param {Object} changeover - with nextRun ({ number, products: [{ name, names }], trial })
 * @param {Function} [localName] - useLocalName()'s picker
 */
export const nextSays = (changeover, localName) => runSays(changeover.nextRun, localName);

/** Whether a changeover names any tooling (a wash-down or a coil change names none) */
export const namesToolings = changeover => (changeover.toToolings || []).length > 0;
