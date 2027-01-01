// utils/scheduleCalculations.js

/**
 * Shared calculation utilities for scheduling across the application.
 * Used by PM, Training, and any other modules that need recurring schedules.
 * 
 * Note: PM-specific calculations remain in pmCalculations.js
 * This file contains only the shared, reusable functions.
 */

const { SCHEDULE_FREQUENCY } = require('./scheduleConstants');
const TimezoneService = require('./timezoneService');

/**
 * Calculate next due date for calendar-based frequencies
 * This is the core function used by both PM and Training systems
 * 
 * @param {Date} fromDate - Date to calculate from (usually last completion or start date)
 * @param {string} frequency - One of the SCHEDULE_FREQUENCY values
 * @returns {Date} The next due date
 */
function calculateNextDueDate(fromDate, frequency) {
  const date = new Date(fromDate);
  
  switch (frequency) {
    case SCHEDULE_FREQUENCY.WEEKLY:
      date.setDate(date.getDate() + 7);
      break;
    case SCHEDULE_FREQUENCY.BIWEEKLY:
      date.setDate(date.getDate() + 14);
      break;
    case SCHEDULE_FREQUENCY.MONTHLY:
      date.setMonth(date.getMonth() + 1);
      break;
    case SCHEDULE_FREQUENCY.BIMONTHLY:
      date.setMonth(date.getMonth() + 2);
      break;
    case SCHEDULE_FREQUENCY.QUARTERLY:
      date.setMonth(date.getMonth() + 3);
      break;
    case SCHEDULE_FREQUENCY.SEMI_ANNUAL:
      date.setMonth(date.getMonth() + 6);
      break;
    case SCHEDULE_FREQUENCY.ANNUAL:
      date.setFullYear(date.getFullYear() + 1);
      break;
    default:
      // Default fallback to monthly
      date.setMonth(date.getMonth() + 1);
  }
  
  return date;
}

/**
 * Check if a date is due (past or today)
 * Uses facility timezone for consistent date comparisons
 * 
 * @param {Date} dueDate - The due date to check
 * @returns {boolean} True if the date is due (today or past)
 */
function isDue(dueDate) {
  const today = TimezoneService.getStartOfDay();
  const dueDateDay = TimezoneService.getStartOfDay(dueDate);
  return dueDateDay <= today;
}

/**
 * Check if a date is overdue (strictly past, not including today)
 * Uses facility timezone for consistent date comparisons
 * 
 * @param {Date} dueDate - The due date to check
 * @returns {boolean} True if the date is overdue
 */
function isOverdue(dueDate) {
  const today = TimezoneService.getStartOfDay();
  const dueDateDay = TimezoneService.getStartOfDay(dueDate);
  return dueDateDay < today;
}

/**
 * Check if a date is due today
 * Uses facility timezone for consistent date comparisons
 * 
 * @param {Date} dueDate - The due date to check
 * @returns {boolean} True if the date is today
 */
function isDueToday(dueDate) {
  return TimezoneService.isToday(dueDate);
}

/**
 * Calculate days until a due date
 * Negative values mean the date is overdue
 * 
 * @param {Date} dueDate - The due date
 * @returns {number} Days until due (negative if overdue)
 */
function daysUntilDue(dueDate) {
  const today = TimezoneService.getStartOfDay();
  const dueDateDay = TimezoneService.getStartOfDay(dueDate);
  const diffTime = dueDateDay.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Get a human-readable description of when something is due
 * 
 * @param {Date} dueDate - The due date
 * @returns {string} Human-readable due description
 */
function getDueDescription(dueDate) {
  const days = daysUntilDue(dueDate);
  
  if (days < -1) {
    return `${Math.abs(days)} days overdue`;
  } else if (days === -1) {
    return '1 day overdue';
  } else if (days === 0) {
    return 'Due today';
  } else if (days === 1) {
    return 'Due tomorrow';
  } else if (days <= 7) {
    return `Due in ${days} days`;
  } else if (days <= 30) {
    const weeks = Math.floor(days / 7);
    return `Due in ${weeks} week${weeks > 1 ? 's' : ''}`;
  } else {
    return `Due ${dueDate.toLocaleDateString()}`;
  }
}

/**
 * Check if a recurring schedule should be reset
 * This is used when a recurring item has been completed and we need to 
 * determine if it's time for the next cycle
 * 
 * @param {Date} lastCompletedDate - When the item was last completed
 * @param {string} frequency - The recurrence frequency
 * @returns {boolean} True if the next cycle is due
 */
function isNextCycleDue(lastCompletedDate, frequency) {
  if (!lastCompletedDate) return true;
  
  const nextDueDate = calculateNextDueDate(lastCompletedDate, frequency);
  return isDue(nextDueDate);
}

/**
 * Calculate all upcoming due dates for a recurring schedule
 * Useful for calendar views and planning
 * 
 * @param {Date} startDate - The start date
 * @param {string} frequency - The recurrence frequency
 * @param {number} count - Number of occurrences to calculate (default 12)
 * @returns {Date[]} Array of upcoming due dates
 */
function calculateUpcomingDueDates(startDate, frequency, count = 12) {
  const dates = [];
  let currentDate = new Date(startDate);
  
  for (let i = 0; i < count; i++) {
    dates.push(new Date(currentDate));
    currentDate = calculateNextDueDate(currentDate, frequency);
  }
  
  return dates;
}

module.exports = {
  calculateNextDueDate,
  isDue,
  isOverdue,
  isDueToday,
  daysUntilDue,
  getDueDescription,
  isNextCycleDue,
  calculateUpcomingDueDates
};
