// services/index.js
const telegramService = require('./telegramService');
const emailService = require('./emailService');
const schedulerService = require('./schedulerService');
const plantStateService = require('./plantStateService');
const { logger } = require('../utils/errorHandler');

const initializeServices = () => {
  try {
    // Initialize scheduler service (cron jobs)
    schedulerService.initialize();

    // Start PlantStateService — maintains ambient plant awareness (working memory).
    // Non-blocking — degrades gracefully if queries fail.
    plantStateService.start();

    // Initialize email service (non-blocking — degrades gracefully if SMTP not configured)
    emailService.initialize().catch(e =>
      logger.warn('Email service initialization failed', { error: e.message })
    );

    // Recover documents stuck in 'processing' state from previous crash (non-blocking)
    const knowledgeService = require('./knowledgeService');
    knowledgeService.recoverStuckDocuments().catch(e =>
      logger.warn('Document recovery check failed', { error: e.message })
    );

    return {
      telegram: telegramService,
      email: emailService,
      scheduler: schedulerService,
      plantState: plantStateService
    };
  } catch (error) {
    logger.error('Error initializing services:', error);
    throw error;
  }
};

module.exports = {
  initializeServices
};
