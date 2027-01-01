const validateEnvVariables = () => {
  const requiredVars = ['JWT_SECRET', 'MONGO_URI'];
  const missingVars = requiredVars.filter(function(varName) {
    return !process.env[varName];
  });
  
  if (missingVars.length) {
    throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
  }

  // Validate JWT_SECRET minimum length
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }
};

// Validate environment variables on startup
validateEnvVariables();

const { WINDOW_15MIN_MS } = require('./constants/rateLimits');

const config = {
  // Server Configuration
  PORT: process.env.PORT || 5000,
  // Unset means production: development sends error details to the browser
  NODE_ENV: process.env.NODE_ENV || 'production',


  // JWT Configuration
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRATION: process.env.JWT_EXPIRATION || '1d',
  REFRESH_TOKEN_EXPIRATION: process.env.REFRESH_TOKEN_EXPIRATION || '30d',
  
  // Email Configuration
  // Email is optional: it stays off until EMAIL_SMTP_HOST is set (the user and password only
  // for a mail server that asks for them)
  EMAIL_FROM: process.env.EMAIL_FROM || 'noreply@localhost',
  EMAIL_SMTP: {
    host: process.env.EMAIL_SMTP_HOST || '',
    port: parseInt(process.env.EMAIL_SMTP_PORT, 10) || 465,
    secure: (parseInt(process.env.EMAIL_SMTP_PORT, 10) || 465) === 465,
    user: process.env.EMAIL_SMTP_USER || '',
    pass: process.env.EMAIL_SMTP_PASS || ''
  },

  // Rate Limiting
  RATE_LIMIT: {
    windowMs: WINDOW_15MIN_MS,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100
  },

  // Security Headers
  SECURITY: {
    CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
    CORS_METHODS: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    CORS_CREDENTIALS: true
  }
};

// Freeze the config object to prevent modifications
Object.freeze(config);

module.exports = config;