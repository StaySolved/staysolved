// server/utils/timezoneService.js
// Server-side timezone utilities for consistent time handling

const moment = require('moment-timezone');

const { getFacilityTimezone, SHIFTS, SHIFT_KEYS, shiftAt, startOfPlantWeek, facility } = require('../config/timezone.config');

class TimezoneService {
  /**
   * Convert facility timezone input to UTC for database storage
   * @param {string|Date} facilityTime - Time in facility timezone
   * @param {boolean} isDateOnly - Whether this is a date-only value
   * @returns {Date} UTC Date object for MongoDB
   */
  static toUTC(facilityTime, isDateOnly = false) {
    if (!facilityTime) return null;
    
    try {
      let m;
      
      if (isDateOnly) {
        // For date-only, set to start of day in facility timezone
        m = moment.tz(facilityTime, 'YYYY-MM-DD', getFacilityTimezone()).startOf('day');
      } else {
        // Parse as datetime in facility timezone
        m = moment.tz(facilityTime, getFacilityTimezone());
      }
      
      if (!m.isValid()) {
        throw new Error(`Invalid date: ${facilityTime}`);
      }
      
      // Return as JavaScript Date object in UTC
      return m.utc().toDate();
    } catch (error) {
      console.error('Timezone conversion error:', error);
      throw error;
    }
  }
  
  /**
   * Convert UTC from database to facility timezone
   * @param {Date} utcTime - UTC date from database
   * @param {string} format - Optional format string
   * @returns {string} Formatted string in facility timezone
   */
  static toFacilityTime(utcTime, format = 'YYYY-MM-DD HH:mm:ss') {
    if (!utcTime) return null;
    
    return moment.utc(utcTime)
      .tz(getFacilityTimezone())
      .format(format);
  }
  
  /**
   * Get facility timezone moment object from UTC
   * @param {Date} utcTime - UTC date from database
   * @returns {moment} Moment object in facility timezone
   */
  static toFacilityMoment(utcTime) {
    if (!utcTime) return null;
    
    return moment.utc(utcTime).tz(getFacilityTimezone());
  }
  
  /**
   * Get current time in facility timezone
   * @returns {moment} Current moment in facility timezone
   */
  static now() {
    return moment.tz(getFacilityTimezone());
  }
  
  /**
   * Get current time in facility timezone as UTC Date
   * @returns {Date} Current time as UTC Date object
   */
  static nowUTC() {
    return moment.tz(getFacilityTimezone()).utc().toDate();
  }
  
  /**
   * Validate if time is within business hours (6 AM - 6 PM facility time)
   * @param {Date} time - UTC time to check
   * @returns {boolean} True if within business hours
   */
  static isWithinBusinessHours(time) {
    const facilityTime = this.toFacilityMoment(time || new Date());
    const hour = facilityTime.hour();
    return hour >= 6 && hour < 18;
  }
  
  /**
   * Get shift for a given time
   * @param {Date} time - UTC time to check
   * @returns {string} the key of one of the plant's shifts
   */
  static getShift(time) {
    return shiftAt(time ? new Date(time) : new Date()).key || SHIFT_KEYS[0];
  }
  
  /**
   * Get shift details with times
   * @param {string} shift - Shift name
   * @returns {Object} Shift details with start/end times
   */
  static getShiftDetails(shift) {
    const { name, start, end, hours } = SHIFTS[shift] || SHIFTS[SHIFT_KEYS[0]];
    const zone = moment.tz(getFacilityTimezone()).format('z');
    return { name, start, end, displayTime: `${hours} ${zone}` };
  }
  
  /**
   * Get start of day in facility timezone as UTC
   * @param {Date} date - Optional date (defaults to today)
   * @returns {Date} Start of day in UTC
   */
  static getStartOfDay(date) {
    const m = date ? 
      moment.tz(date, getFacilityTimezone()) : 
      moment.tz(getFacilityTimezone());
      
    return m.startOf('day').utc().toDate();
  }
  
  /**
   * Get end of day in facility timezone as UTC
   * @param {Date} date - Optional date (defaults to today)
   * @returns {Date} End of day in UTC
   */
  static getEndOfDay(date) {
    const m = date ? 
      moment.tz(date, getFacilityTimezone()) : 
      moment.tz(getFacilityTimezone());
      
    return m.endOf('day').utc().toDate();
  }
  
  /**
   * Get date range for a shift on a specific day
   * @param {Date} date - Date to get shift range for
   * @param {string} shift - Shift name ('first', 'second', 'third')
   * @returns {Object} Object with start and end UTC dates
   */
  static getShiftRange(date, shift) {
    const shiftDetails = this.getShiftDetails(shift);
    const baseDate = moment.tz(date, getFacilityTimezone()).startOf('day');
    
    // end is always after start; hours past 24 roll over to the next day (overnight shifts)
    const start = baseDate.clone().add(shiftDetails.start, 'hours');
    const end = baseDate.clone().add(shiftDetails.end, 'hours');
    
    return {
      start: start.utc().toDate(),
      end: end.utc().toDate()
    };
  }
  
  /**
   * Validate if a date is in the past
   * @param {Date} date - UTC date to check
   * @returns {boolean} True if date is in the past
   */
  static isPast(date) {
    const facilityDate = this.toFacilityMoment(date);
    const now = this.now();
    return facilityDate.isBefore(now);
  }
  
  /**
   * Validate if a date is today
   * @param {Date} date - UTC date to check
   * @returns {boolean} True if date is today in facility timezone
   */
  static isToday(date) {
    const facilityDate = this.toFacilityMoment(date);
    const today = this.now();
    return facilityDate.isSame(today, 'day');
  }
  
  /**
   * Calculate days between two dates in facility timezone context
   * @param {Date} startDate - Start date (UTC)
   * @param {Date} endDate - End date (UTC)
   * @returns {number} Number of days
   */
  static daysBetween(startDate, endDate) {
    const start = this.toFacilityMoment(startDate).startOf('day');
    const end = this.toFacilityMoment(endDate).startOf('day');
    return end.diff(start, 'days');
  }
  
  /**
   * Calculate business days between two dates (excludes weekends)
   * @param {Date} startDate - Start date (UTC)
   * @param {Date} endDate - End date (UTC)
   * @returns {number} Number of business days
   */
  static calculateBusinessDays(startDate, endDate) {
    const start = this.toFacilityMoment(startDate).startOf('day');
    const end = this.toFacilityMoment(endDate).startOf('day');
    
    let count = 0;
    const current = start.clone();
    
    while (current.isSameOrBefore(end, 'day')) {
      const dayOfWeek = current.day(); // 0=Sunday, 1=Monday, ..., 6=Saturday
      if (dayOfWeek >= 1 && dayOfWeek <= 5) { // Monday through Friday
        count++;
      }
      current.add(1, 'day');
    }
    
    return count;
  }
  
  
  /**
   * Check if a date is a business day (Monday-Friday)
   * @param {Date} date - Date to check (UTC)
   * @returns {boolean} True if it's a business day
   */
  static isBusinessDay(date) {
    const facilityDate = this.toFacilityMoment(date);
    const dayOfWeek = facilityDate.day(); // 0=Sunday, 6=Saturday
    return dayOfWeek >= 1 && dayOfWeek <= 5;
  }
  
  /**
   * Format duration in human-readable format
   * @param {number} minutes - Duration in minutes
   * @returns {string} Formatted duration
   */
  static formatDuration(minutes) {
    if (!minutes && minutes !== 0) return 'N/A';
    
    const duration = moment.duration(minutes, 'minutes');
    const hours = Math.floor(duration.asHours());
    const mins = duration.minutes();
    
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  }
  
  /**
   * Parse various date formats and convert to UTC
   * Handles date strings, Date objects, and moment objects
   * @param {any} input - Date input in various formats
   * @param {boolean} isDateOnly - Whether to treat as date-only
   * @returns {Date} UTC Date object
   */
  static parseToUTC(input, isDateOnly = false) {
    if (!input) return null;
    
    // If already a Date object
    if (input instanceof Date) {
      return input;
    }
    
    // If it's a moment object
    if (moment.isMoment(input)) {
      return input.utc().toDate();
    }
    
    // Try to parse as facility timezone
    return this.toUTC(input, isDateOnly);
  }
  
  /**
   * Validate date is within acceptable range (not too far in past or future)
   * @param {Date} date - Date to validate
   * @param {Object} options - Validation options
   * @returns {Object} Validation result with isValid and message
   */
  static validateDateRange(date, options = {}) {
    const {
      maxPastDays = 365,    // Default: can't be more than 1 year in past
      maxFutureDays = 365,  // Default: can't be more than 1 year in future
      allowPast = true,
      allowFuture = true,
      allowToday = true
    } = options;
    
    const facilityDate = this.toFacilityMoment(date);
    const today = this.now().startOf('day');
    const daysDiff = facilityDate.diff(today, 'days');
    
    // Check if today and not allowed
    if (daysDiff === 0 && !allowToday) {
      return { 
        isValid: false, 
        message: 'Date cannot be today' 
      };
    }
    
    // Check past dates
    if (daysDiff < 0) {
      if (!allowPast) {
        return { 
          isValid: false, 
          message: 'Date cannot be in the past' 
        };
      }
      if (Math.abs(daysDiff) > maxPastDays) {
        return { 
          isValid: false, 
          message: `Date cannot be more than ${maxPastDays} days in the past` 
        };
      }
    }
    
    // Check future dates
    if (daysDiff > 0) {
      if (!allowFuture) {
        return { 
          isValid: false, 
          message: 'Date cannot be in the future' 
        };
      }
      if (daysDiff > maxFutureDays) {
        return { 
          isValid: false, 
          message: `Date cannot be more than ${maxFutureDays} days in the future` 
        };
      }
    }
    
    return { isValid: true };
  }
  
  /**
   * Get timezone info for display
   * @returns {Object} Timezone information
   */
  static getTimezoneInfo() {
    const now = this.now();
    return {
      timezone: getFacilityTimezone(),
      abbreviation: now.format('z'),  // e.g. EST or EDT
      offset: now.format('Z'),        // -05:00 or -04:00
      displayName: facility.displayName,
      isDST: now.isDST()
    };
  }

  // ===================================================================
  // DATE ARITHMETIC METHODS - Added for PM timezone consistency
  // ===================================================================

  /**
   * Add days to a date in facility timezone
   * @param {Date} date - Base date
   * @param {number} days - Number of days to add (can be negative)
   * @returns {Date} New date as UTC
   */
  static addDays(date, days) {
    const m = moment.tz(date, getFacilityTimezone());
    return m.add(days, 'days').utc().toDate();
  }

  /**
   * Add months to a date in facility timezone
   * @param {Date} date - Base date
   * @param {number} months - Number of months to add (can be negative)
   * @returns {Date} New date as UTC
   */
  static addMonths(date, months) {
    const m = moment.tz(date, getFacilityTimezone());
    return m.add(months, 'months').utc().toDate();
  }

  /**
   * Add years to a date in facility timezone
   * @param {Date} date - Base date
   * @param {number} years - Number of years to add (can be negative)
   * @returns {Date} New date as UTC
   */
  static addYears(date, years) {
    const m = moment.tz(date, getFacilityTimezone());
    return m.add(years, 'years').utc().toDate();
  }

  /**
   * Get a date N days ago from current date in facility timezone
   * @param {number} days - Number of days to subtract
   * @returns {Date} Date N days ago as UTC
   */
  static getDateNDaysAgo(days) {
    return this.now().subtract(days, 'days').utc().toDate();
  }

  /**
   * Get a date N days from now in facility timezone
   * @param {number} days - Number of days to add
   * @returns {Date} Date N days from now as UTC
   */
  static getDateNDaysFromNow(days) {
    return this.now().add(days, 'days').utc().toDate();
  }

  /**
   * Get start of month in facility timezone
   * @param {Date} date - Optional date (defaults to current month)
   * @returns {Date} Start of month as UTC
   */
  static getStartOfMonth(date) {
    const m = date ?
      moment.tz(date, getFacilityTimezone()) :
      moment.tz(getFacilityTimezone());
    return m.startOf('month').utc().toDate();
  }

  /**
   * Get end of month in facility timezone
   * @param {Date} date - Optional date (defaults to current month)
   * @returns {Date} End of month as UTC
   */
  static getEndOfMonth(date) {
    const m = date ?
      moment.tz(date, getFacilityTimezone()) :
      moment.tz(getFacilityTimezone());
    return m.endOf('month').utc().toDate();
  }

  /**
   * Get ISO week number of a date in facility timezone
   * @param {Date} date - Date to get week number for
   * @returns {number} Week number (1-53)
   */
  static getWeekNumber(date) {
    const m = moment.tz(date, getFacilityTimezone());
    return m.isoWeek();
  }

  /**
   * Get the start of the plant's week (its own first day) in facility timezone
   * @param {Date} date - Optional date (defaults to current week)
   * @returns {Date} Start of week as UTC
   */
  static getStartOfWeek(date) {
    return startOfPlantWeek(date || new Date()).utc().toDate();
  }

  /**
   * Set specific time components on a date in facility timezone
   * @param {Date} date - Base date
   * @param {Object} options - Time components { hour, minute, second, millisecond }
   * @returns {Date} New date with time set as UTC
   */
  static setTime(date, { hour = 0, minute = 0, second = 0, millisecond = 0 }) {
    const m = moment.tz(date, getFacilityTimezone());
    m.hour(hour).minute(minute).second(second).millisecond(millisecond);
    return m.utc().toDate();
  }

  /**
   * Get date components in facility timezone
   * @param {Date} date - Date to extract components from
   * @returns {Object} Date components { year, month, day, hour, minute, second, dayOfWeek }
   */
  static getDateComponents(date) {
    const m = moment.tz(date, getFacilityTimezone());
    return {
      year: m.year(),
      month: m.month() + 1, // 1-indexed
      day: m.date(),
      hour: m.hour(),
      minute: m.minute(),
      second: m.second(),
      dayOfWeek: m.day(), // 0=Sunday, 6=Saturday
      dayOfYear: m.dayOfYear()
    };
  }

  /**
   * Calculate duration between two dates
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @param {string} unit - Unit of measurement ('days', 'hours', 'minutes', etc.)
   * @returns {number} Duration in specified unit
   */
  static getDuration(startDate, endDate, unit = 'days') {
    const start = moment.tz(startDate, getFacilityTimezone());
    const end = moment.tz(endDate, getFacilityTimezone());
    return end.diff(start, unit);
  }

  /**
   * Get the start of a specific year in facility timezone
   * @param {number} year - Year to get start of
   * @returns {Date} Start of year as UTC
   */
  static getYearStart(year) {
    return moment.tz({ year, month: 0, day: 1 }, getFacilityTimezone())
      .startOf('day')
      .utc()
      .toDate();
  }

  /**
   * Get the end of a specific year in facility timezone
   * @param {number} year - Year to get end of
   * @returns {Date} End of year as UTC
   */
  static getYearEnd(year) {
    return moment.tz({ year, month: 11, day: 31 }, getFacilityTimezone())
      .endOf('day')
      .utc()
      .toDate();
  }

  /**
   * Create a date for a specific year/month/day in facility timezone
   * @param {number} year - Year
   * @param {number} month - Month (1-indexed, 1-12)
   * @param {number} day - Day of month
   * @returns {Date} Date as UTC
   */
  static getDateInYear(year, month, day) {
    return moment.tz({ year, month: month - 1, day }, getFacilityTimezone())
      .startOf('day')
      .utc()
      .toDate();
  }

  /**
   * Format a date according to a format string in facility timezone
   * @param {Date} date - Date to format
   * @param {string} format - Format string (moment.js format)
   * @returns {string} Formatted date string
   */
  static formatDate(date, format = 'YYYY-MM-DD') {
    return moment.tz(date, getFacilityTimezone()).format(format);
  }
}

module.exports = TimezoneService;
