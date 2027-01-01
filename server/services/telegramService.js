// server/services/telegramService.js

// =============================================================================
// IMPORTS
// =============================================================================

// 1. Third-party libraries
const axios = require('axios');

// 2. Utils
const { t } = require('../i18n');
const { logger } = require('../utils/errorHandler');
const { isDemoMode } = require('../config/demoMode');
const config = require('../config');

// =============================================================================
// CONFIGURATION
// =============================================================================

// Network errors that are safe to retry
const RETRYABLE_ERROR_CODES = [
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'ENETUNREACH',
  'EAI_AGAIN',
  'EPIPE',
  'EHOSTUNREACH',
  'ECONNABORTED'
];

// =============================================================================
// SERVICE CLASS
// =============================================================================

class TelegramService {
  constructor() {
    this.messageQueue = [];
    this.isProcessingQueue = false;
    this.failedMessages = new Map();
    this.queueInterval = null;
    this.isEnabled = false;
    
    // Configuration with environment variable support
    const {
      TELEGRAM_MAX_RETRIES, TELEGRAM_RETRY_DELAY_MS,
      TELEGRAM_MAX_RETRY_DELAY_MS, TELEGRAM_REQUEST_TIMEOUT_MS, TELEGRAM_QUEUE_INTERVAL_MS,
    } = require('../constants/retry');
    this.config = {
      retryAttempts: parseInt(process.env.TELEGRAM_RETRY_ATTEMPTS, 10) || TELEGRAM_MAX_RETRIES,
      retryDelay: parseInt(process.env.TELEGRAM_RETRY_DELAY, 10) || TELEGRAM_RETRY_DELAY_MS,
      requestTimeout: parseInt(process.env.TELEGRAM_REQUEST_TIMEOUT, 10) || TELEGRAM_REQUEST_TIMEOUT_MS,
      queueProcessInterval: parseInt(process.env.TELEGRAM_QUEUE_INTERVAL, 10) || TELEGRAM_QUEUE_INTERVAL_MS,
      maxRetryDelay: TELEGRAM_MAX_RETRY_DELAY_MS,
    };
    
    // Initialize asynchronously
    // A missing or invalid config disables the service instead of crashing the server.
    // initialize() already logs the reason; reinitialize() still gets the thrown error.
    this.initialize().catch(() => {});
  }

  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================

  async initialize() {
    const startTime = Date.now();
    
    try {
      if (isDemoMode()) {
        logger.info('Telegram service disabled — demo mode');
        this.isEnabled = false;
        return false;
      }

      this.botToken = process.env.TELEGRAM_BOT_TOKEN;
      this.chatId = process.env.TELEGRAM_CHAT_ID;

      // Telegram is optional: with neither setting it is simply off. One without the other
      // is a mistake, and said as one below.
      if (!this.botToken && !this.chatId) {
        this.isEnabled = false;
        logger.info('Telegram is not set up');
        return false;
      }

      // Validate required environment variables
      this._validateConfiguration();
      
      this.apiUrl = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
      this.isEnabled = true;
      
      this.startQueueProcessor();
      
      logger.info('Telegram service initialized successfully', {
        service: 'TelegramService',
        chatId: this.chatId,
        environment: config.NODE_ENV,
        config: {
          retryAttempts: this.config.retryAttempts,
          requestTimeout: this.config.requestTimeout
        },
        initTime: Date.now() - startTime
      });

      return true;
    } catch (error) {
      this.isEnabled = false;
      
      logger.error('Telegram service initialization failed', {
        service: 'TelegramService',
        error: error.message,
        stack: error.stack,
        initTime: Date.now() - startTime
      });
      
      throw error;
    }
  }

  /**
   * Follow the bot and group the plant has set (services/channelService.js), or none: the
   * queue starts or stops with them. Nothing is sent on the demo.
   * @param {{ botToken: string, chatId: string }|null} settings
   */
  configure(settings) {
    if (isDemoMode() || require('../config/testCopy').isTestCopy() || !settings) { this.isEnabled = false; return false; }
    if (this.isEnabled && settings.botToken === this.botToken && settings.chatId === this.chatId) return true;
    this.botToken = settings.botToken;
    this.chatId = settings.chatId;
    try {
      this._validateConfiguration();
    } catch (error) {
      this.isEnabled = false;
      return false;
    }
    this.apiUrl = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    this.isEnabled = true;
    this.startQueueProcessor();
    return true;
  }

  _validateConfiguration() {
    const missingVars = [];
    
    if (!this.botToken) missingVars.push('TELEGRAM_BOT_TOKEN');
    if (!this.chatId) missingVars.push('TELEGRAM_CHAT_ID');
    
    if (missingVars.length > 0) {
      throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
    }

    // Validate token format
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(this.botToken)) {
      throw new Error('Invalid Telegram bot token format');
    }

    // Validate chat ID format
    if (!/^-?\d+$/.test(this.chatId)) {
      throw new Error('Invalid Telegram chat ID format');
    }
  }

  // ===========================================================================
  // QUEUE MANAGEMENT
  // ===========================================================================

  startQueueProcessor() {
    if (this.queueInterval) {
      clearInterval(this.queueInterval);
    }
    
    this.queueInterval = setInterval(
      () => this.processQueue(), 
      this.config.queueProcessInterval
    );
    
    logger.info('Telegram queue processor started', {
      service: 'TelegramService',
      intervalMs: this.config.queueProcessInterval
    });
  }

  async processQueue() {
    if (!this.isEnabled || this.isProcessingQueue || this.messageQueue.length === 0) {
      return;
    }

    this.isProcessingQueue = true;
    const message = this.messageQueue.shift();
    const startTime = Date.now();

    try {
      await this.sendMessageWithRetry(message);
      
      logger.info('Message processed successfully', {
        service: 'TelegramService',
        messageType: message.type,
        queueLength: this.messageQueue.length,
        processingTime: Date.now() - startTime
      });
    } catch (error) {
      this._handleFailedMessage(message, error, startTime);
    } finally {
      this.isProcessingQueue = false;
    }
  }

  _handleFailedMessage(message, error, startTime) {
    const failedId = Date.now().toString();
    
    // Store failed message for debugging
    this.failedMessages.set(failedId, {
      message,
      error: error.message,
      errorCode: error.code || 'UNKNOWN',
      timestamp: new Date().toISOString()
    });

    logger.error('Failed to process message after all retries', {
      service: 'TelegramService',
      messageType: message.type,
      error: error.message,
      errorCode: error.code || 'UNKNOWN',
      retryCount: message.retryCount,
      metadata: message.metadata,
      processingTime: Date.now() - startTime,
      failedId
    });

    // Re-queue if under retry limit (queue-level retry, separate from send-level retry)
    if (message.retryCount < this.config.retryAttempts) {
      message.retryCount++;
      this.messageQueue.push(message);
      
      logger.info('Message re-queued for retry', {
        service: 'TelegramService',
        messageType: message.type,
        retryCount: message.retryCount,
        maxRetries: this.config.retryAttempts
      });
    }
  }

  queueMessage(message) {
    if (!this.isEnabled) {
      logger.warn('Message rejected - service disabled', {
        service: 'TelegramService',
        messageType: message.type
      });
      return false;
    }

    this.messageQueue.push({
      ...message,
      retryCount: 0,
      timestamp: new Date()
    });

    logger.info('Message queued successfully', {
      service: 'TelegramService',
      messageType: message.type,
      queueLength: this.messageQueue.length
    });

    return true;
  }

  // ===========================================================================
  // MESSAGE SENDING
  // ===========================================================================

  async sendMessageWithRetry(message, attempt = 1) {
    const startTime = Date.now();
    
    try {
      const formattedMessage = this.formatMessage(message);
      
      const response = await axios.post(this.apiUrl, {
        chat_id: this.chatId,
        text: formattedMessage,
        parse_mode: 'Markdown'
      }, {
        timeout: this.config.requestTimeout,
        headers: {
          'Connection': 'close' // Prevent ECONNRESET on idle keep-alive connections
        }
      });

      if (!response.data.ok) {
        throw new Error(`Telegram API error: ${response.data.description}`);
      }
      
      return true;
    } catch (error) {
      return this._handleSendError(error, message, attempt, startTime);
    }
  }

  _handleSendError(error, message, attempt, startTime) {
    const isRetryable = this._isRetryableError(error);
    const errorCode = error.code || 'UNKNOWN';
    const httpStatus = error.response?.status || 'N/A';
    
    logger.warn('Message sending failed', {
      service: 'TelegramService',
      attempt,
      maxAttempts: this.config.retryAttempts,
      error: error.message,
      errorCode,
      httpStatus,
      isRetryable,
      willRetry: isRetryable && attempt < this.config.retryAttempts,
      messageType: message.type,
      metadata: message.metadata,
      attemptTime: Date.now() - startTime
    });

    // Retry if error is transient and we haven't exceeded attempts
    if (isRetryable && attempt < this.config.retryAttempts) {
      return this._retryWithBackoff(message, attempt, errorCode);
    }

    throw error;
  }

  async _retryWithBackoff(message, attempt, errorCode) {
    // Exponential backoff with jitter
    const baseDelay = this.config.retryDelay * Math.pow(2, attempt - 1);
    const jitter = Math.random() * 500;
    const delay = Math.min(baseDelay + jitter, this.config.maxRetryDelay);
    
    logger.info('Retrying message send', {
      service: 'TelegramService',
      nextAttempt: attempt + 1,
      delayMs: Math.round(delay),
      errorCode
    });
    
    await new Promise(resolve => setTimeout(resolve, delay));
    return this.sendMessageWithRetry(message, attempt + 1);
  }

  _isRetryableError(error) {
    // Check for specific network error codes
    if (error.code && RETRYABLE_ERROR_CODES.includes(error.code)) {
      return true;
    }
    
    // Check for timeout errors
    if (error.message?.includes('timeout')) {
      return true;
    }
    
    // Check HTTP response errors
    if (error.response) {
      const status = error.response.status;
      // 5xx server errors and 429 rate limiting are retryable
      return (status >= 500 && status < 600) || status === 429;
    }
    
    // No response at all (network issue) is retryable
    if (!error.response && error.request) {
      return true;
    }
    
    return false;
  }

  // ===========================================================================
  // MESSAGE FORMATTING
  // ===========================================================================

  formatMessage(message) {
    const { content: rawContent, metadata: rawMetadata } = message;
    // People's text goes out as Markdown: escape its special characters so a note with * or _
    // can't break the message or stop it sending
    const md = value => (typeof value === 'string' ? value.replace(/([_*`[])/g, '\\$1') : value);
    const content = md(rawContent);
    const metadata = rawMetadata && { ...rawMetadata, lineName: md(rawMetadata.lineName), reportedBy: md(rawMetadata.reportedBy) };
    const lang = metadata?.language || 'en'; // the plant's default language (alertService)
    const parts = [];
    
    // Line name
    if (metadata?.lineName) {
      parts.push(`🏭 ${t(lang, 'alerts:telegramLine', { line: metadata.lineName })}`);
    }
    
    // Issue description (includes additional comments)
    if (content) {
      parts.push(`⚠️ ${t(lang, 'alerts:telegramIssue', { issue: content })}`);
    }
    
    // Reporter
    if (metadata?.reportedBy) {
      parts.push(`👤 ${t(lang, 'alerts:telegramReportedBy', { name: metadata.reportedBy })}`);
    }
    
    // Attachment indicator
    if (metadata?.hasAttachments && metadata?.attachmentCount > 0) {
      parts.push(`📎 ${t(lang, 'alerts:telegramPhotos', { count: metadata.attachmentCount })}`);
    }
    
    return parts.length > 0 ? parts.join('\n') : t(lang, 'alerts:telegramEmpty');
  }

  // ===========================================================================
  // DEBUG & MANAGEMENT METHODS
  // ===========================================================================

  getStatus() {
    return {
      isEnabled: this.isEnabled,
      queueLength: this.messageQueue.length,
      isProcessingQueue: this.isProcessingQueue,
      failedMessagesCount: this.failedMessages.size,
      config: this.config,
      lastFailedMessages: Array.from(this.failedMessages.entries())
        .slice(-5)
        .map(([id, data]) => ({
          id,
          type: data.message.type,
          error: data.error,
          errorCode: data.errorCode,
          timestamp: data.timestamp
        }))
    };
  }

  clearFailedMessages() {
    const count = this.failedMessages.size;
    this.failedMessages.clear();
    
    logger.info('Failed messages cleared', {
      service: 'TelegramService',
      clearedCount: count
    });
    
    return count;
  }

  async reinitialize() {
    const startTime = Date.now();
    
    logger.info('Attempting to reinitialize Telegram service', {
      service: 'TelegramService'
    });
    
    try {
      await this.initialize();
      
      logger.info('Telegram service reinitialized successfully', {
        service: 'TelegramService',
        reinitTime: Date.now() - startTime
      });
      
      return true;
    } catch (error) {
      logger.error('Reinitialization failed', {
        service: 'TelegramService',
        error: error.message,
        stack: error.stack,
        reinitTime: Date.now() - startTime
      });
      
      return false;
    }
  }

  cleanup() {
    if (this.queueInterval) {
      clearInterval(this.queueInterval);
      this.queueInterval = null;
    }
    
    const queuedCount = this.messageQueue.length;
    const failedCount = this.failedMessages.size;
    
    this.messageQueue = [];
    this.failedMessages.clear();
    this.isEnabled = false;
    
    logger.info('Telegram service cleaned up', {
      service: 'TelegramService',
      clearedQueuedMessages: queuedCount,
      clearedFailedMessages: failedCount
    });
  }
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

const telegramService = new TelegramService();

module.exports = telegramService;
