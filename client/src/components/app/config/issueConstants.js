// client/src/components/app/config/issueConstants.js
import i18n from '../../../i18n';

/**
 * Issue status constants
 */
export const ISSUE_STATUSES = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  LONG_TERM_ACTION: 'long_term_action',
  RESOLVED: 'resolved'
};

/**
 * Format a key into a readable label
 * Used as a fallback when key isn't found in any mapping
 * Examples: 
 *   'aux' → 'Aux'
 *   'adj_params' → 'Adj Params'
 *   'clogged_nozzle' → 'Clogged Nozzle'
 */
export const formatKeyAsLabel = (key) => {
  if (!key) return i18n.t('common:words.unknown');
  
  return key
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

/**
 * Get the display label for a root cause
 * Checks dynamic options first (from the API), then formats the key
 * @param {string} key - The root cause key
 * @param {Object} dynamicOptions - Dynamic options from API { [key]: label }
 * @returns {string} Human-readable label
 */
export const getRootCauseLabel = (key, dynamicOptions = {}) => {
  if (!key) return i18n.t('common:words.notSpecified');
  
  // Check dynamic options first (from API)
  if (dynamicOptions[key]) {
    return dynamicOptions[key];
  }
  
  // Fallback: format the key itself
  return formatKeyAsLabel(key);
};

/**
 * Get the display label for an action taken
 * Checks dynamic options first (from the API), then formats the key
 * @param {string} key - The action taken key
 * @param {Object} dynamicOptions - Dynamic options from API { [key]: label }
 * @returns {string} Human-readable label
 */
export const getActionTakenLabel = (key, dynamicOptions = {}) => {
  if (!key) return i18n.t('common:words.notSpecified');
  
  // Check dynamic options first (from API)
  if (dynamicOptions[key]) {
    return dynamicOptions[key];
  }
  
  // Fallback: format the key itself
  return formatKeyAsLabel(key);
};

/**
 * Convert API response array to lookup object
 * @param {Array} options - Array of { key, label } objects from API
 * @returns {Object} Lookup object { [key]: label }
 */
export const arrayToLookup = (options = []) => {
  return options.reduce((acc, option) => {
    if (option.key && option.label) {
      acc[option.key] = option.label;
    }
    return acc;
  }, {});
};
