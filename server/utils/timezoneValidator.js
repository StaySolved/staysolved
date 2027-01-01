// server/utils/timezoneValidator.js
// Server-side timezone validation utility

const moment = require('moment-timezone');
const { logger } = require('./errorHandler');
const { getFacilityTimezone } = require('../config/timezone.config');
const config = require('../config');

/**
 * Validate server timezone configuration on startup
 */
const validateServerTimezone = () => {
  const serverTZ = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const facilityTZ = getFacilityTimezone();
  
  logger.info('Timezone Configuration Check:', {
    serverTimezone: serverTZ,
    facilityTimezone: facilityTZ,
    processEnvTZ: process.env.TZ,
    systemDetectedTZ: Intl.DateTimeFormat().resolvedOptions().timeZone,
    currentUTC: moment.utc().toISOString(),
    currentFacility: moment.tz(facilityTZ).format('YYYY-MM-DD HH:mm:ss z'),
    isDST: moment.tz(facilityTZ).isDST()
  });
  
  // Warn if server timezone is not set to facility timezone
  if (serverTZ !== facilityTZ && !process.env.TZ) {
    logger.warn('Server timezone not explicitly set - this may cause issues in production', {
      recommendation: `Set TZ=${facilityTZ} in environment variables`,
      currentServerTZ: serverTZ,
      expectedTZ: facilityTZ
    });
  }
  
  // Test a conversion to make sure everything works
  try {
    const testDate = '2025-01-15T07:00';
    const testMoment = moment.tz(testDate, facilityTZ);
    const utcConverted = testMoment.utc().toISOString();
    
    logger.info('Timezone conversion test:', {
      input: testDate,
      facilityTime: testMoment.format('YYYY-MM-DD HH:mm:ss z'),
      utcOutput: utcConverted,
      testPassed: !!utcConverted
    });
  } catch (error) {
    logger.error('Timezone conversion test failed:', {
      error: error.message,
      stack: error.stack
    });
  }
};

/**
 * Middleware to log timezone conversion issues
 */
const logTimezoneConversion = (originalValue, convertedValue, fieldName) => {
  if (config.NODE_ENV === 'development') {
    logger.debug('Timezone conversion:', {
      field: fieldName,
      original: originalValue,
      converted: convertedValue,
      serverTZ: process.env.TZ || 'system default'
    });
  }
};

module.exports = {
  validateServerTimezone,
  logTimezoneConversion
};
