// utils/scheduleConstants.js

/**
 * Shared constants for scheduling across the application.
 * Used by PM, Training, and any other modules that need recurring schedules.
 */

/**
 * Frequency enumeration for recurring tasks/assignments
 * Shared between PM system and Training system
 */
const SCHEDULE_FREQUENCY = {
  WEEKLY: 'weekly',
  BIWEEKLY: 'biweekly',
  MONTHLY: 'monthly',
  BIMONTHLY: 'bimonthly',
  QUARTERLY: 'quarterly',
  SEMI_ANNUAL: 'semi_annual',
  ANNUAL: 'annual'
  // Note: RUNTIME_BASED is PM-specific and not included here
};

/**
 * Display names for frequencies
 */
const FREQUENCY_DISPLAY_NAMES = {
  [SCHEDULE_FREQUENCY.WEEKLY]: 'Weekly',
  [SCHEDULE_FREQUENCY.BIWEEKLY]: 'Bi-Weekly',
  [SCHEDULE_FREQUENCY.MONTHLY]: 'Monthly',
  [SCHEDULE_FREQUENCY.BIMONTHLY]: 'Bi-Monthly',
  [SCHEDULE_FREQUENCY.QUARTERLY]: 'Quarterly',
  [SCHEDULE_FREQUENCY.SEMI_ANNUAL]: 'Semi-Annual (6 Months)',
  [SCHEDULE_FREQUENCY.ANNUAL]: 'Annual'
};

/**
 * Get the number of days for each frequency (approximate)
 * Useful for sorting, filtering, and display purposes
 */
const FREQUENCY_DAYS = {
  [SCHEDULE_FREQUENCY.WEEKLY]: 7,
  [SCHEDULE_FREQUENCY.BIWEEKLY]: 14,
  [SCHEDULE_FREQUENCY.MONTHLY]: 30,
  [SCHEDULE_FREQUENCY.BIMONTHLY]: 60,
  [SCHEDULE_FREQUENCY.QUARTERLY]: 90,
  [SCHEDULE_FREQUENCY.SEMI_ANNUAL]: 180,
  [SCHEDULE_FREQUENCY.ANNUAL]: 365
};

/**
 * Get display name for a frequency value
 * @param {string} frequency - Frequency value from SCHEDULE_FREQUENCY
 * @returns {string} Human-readable frequency name
 */
function getFrequencyDisplayName(frequency) {
  return FREQUENCY_DISPLAY_NAMES[frequency] || frequency;
}

/**
 * Get approximate days for a frequency
 * @param {string} frequency - Frequency value from SCHEDULE_FREQUENCY
 * @returns {number} Approximate number of days
 */
function getFrequencyDays(frequency) {
  return FREQUENCY_DAYS[frequency] || 30;
}

/**
 * Validate if a value is a valid frequency
 * @param {string} frequency - Value to validate
 * @returns {boolean} True if valid frequency
 */
function isValidFrequency(frequency) {
  return Object.values(SCHEDULE_FREQUENCY).includes(frequency);
}

/**
 * Get all frequency values as an array (useful for mongoose enum validation)
 * @returns {string[]} Array of frequency values
 */
function getFrequencyValues() {
  return Object.values(SCHEDULE_FREQUENCY);
}

module.exports = {
  SCHEDULE_FREQUENCY,
  FREQUENCY_DISPLAY_NAMES,
  FREQUENCY_DAYS,
  getFrequencyDisplayName,
  getFrequencyDays,
  isValidFrequency,
  getFrequencyValues
};
