// server/services/emailService.js

// =============================================================================
// IMPORTS
// =============================================================================

const nodemailer = require('nodemailer');
const config = require('../config');
const { APP_NAME } = require('../constants/app');
const { logger } = require('../utils/errorHandler');
const { isDemoMode } = require('../config/demoMode');
const { isTestCopy } = require('../config/testCopy');

// =============================================================================
// SERVICE CLASS
// =============================================================================

class EmailService {
  constructor() {
    this.transporter = null;
    this.isEnabled = false;
    this.messageQueue = [];
    this.isProcessingQueue = false;
    this.queueInterval = null;
    // Set while the mail server can't be reached: when to try it again
    this.nextTryAt = null;

    const { EMAIL_MAX_RETRIES, EMAIL_RETRY_DELAY_MS } = require('../constants/retry');
    this.config = {
      retryAttempts: EMAIL_MAX_RETRIES,
      retryDelay: EMAIL_RETRY_DELAY_MS,
      queueProcessInterval: EMAIL_RETRY_DELAY_MS,
      maxRetryDelay: 30000,
      // While the mail server can't be reached: how often it is tried, and how long an email
      // waits for it before it is given up
      unreachableRetryDelay: 60 * 1000,
      unreachableKeepFor: 24 * 60 * 60 * 1000
    };
  }

  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================

  /**
   * Email is on when the server's settings name a mail server. Whether that server answers
   * now is only checked and logged: after a power cut the app is often up before it, and
   * email must not stay off until someone restarts the app.
   * @returns {Promise<boolean>} whether email is on
   */
  async initialize() {
    const startTime = Date.now();
    const { host, port, secure, user, pass } = config.EMAIL_SMTP;
    this.isEnabled = false;

    // Nothing is sent from the demo, or from a test copy of a plant's install
    if (isDemoMode() || isTestCopy()) {
      logger.info('Email service disabled — demo mode or a test copy', { service: 'EmailService' });
      return false;
    }

    if (!host) {
      logger.warn('Email service disabled — no mail server is set (EMAIL_SMTP_HOST)', {
        service: 'EmailService'
      });
      return false;
    }

    // A mail server inside a plant often asks for no sign-in: its address is enough. A user
    // with no password, or the other way round, is a setting left out.
    if (Boolean(user) !== Boolean(pass)) {
      logger.error('Email is off: set both EMAIL_SMTP_USER and EMAIL_SMTP_PASS, or neither for a mail server that asks for no sign-in', {
        service: 'EmailService'
      });
      return false;
    }

    try {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        ...(user && { auth: { user, pass } }),
        tls: { rejectUnauthorized: true },
        pool: true,
        maxConnections: 3,
        maxMessages: 50,
        rateLimit: 5 // messages per second
      });
    } catch (error) {
      logger.error('Email service initialization failed', {
        service: 'EmailService',
        error: error.message
      });
      return false;
    }

    this.isEnabled = true;
    this.startQueueProcessor();

    try {
      await this.transporter.verify();
      logger.info('Email service initialized successfully', {
        service: 'EmailService',
        host,
        port,
        from: config.EMAIL_FROM,
        initTime: Date.now() - startTime
      });
    } catch (error) {
      logger.error('The mail server did not accept a connection. Email stays on and is sent when it does', {
        service: 'EmailService',
        host,
        port,
        error: error.message,
        initTime: Date.now() - startTime
      });
    }
    return true;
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
  }

  async processQueue() {
    if (!this.isEnabled || this.isProcessingQueue || this.messageQueue.length === 0) {
      return;
    }
    if (this.nextTryAt && Date.now() < this.nextTryAt) return;

    this.isProcessingQueue = true;
    const item = this.messageQueue.shift();

    try {
      // (once: the queue itself tries again, so no email goes out more often than it may)
      await this.transporter.sendMail(item.mailOptions);
      this.nextTryAt = null;

      logger.info('Queued email sent', {
        service: 'EmailService',
        to: item.mailOptions.to,
        subject: item.mailOptions.subject,
        queueLength: this.messageQueue.length
      });
    } catch (error) {
      // A server that hangs up after taking an email looks the same as one that is away, and
      // the email may have gone out: only one that doesn't answer now is waited for
      const away = this._isUnreachable(error) && !(await this._answers());
      if (away && Date.now() - item.timestamp < this.config.unreachableKeepFor) {
        // Nothing is wrong with the email: it waits until the server is back. (At the end of
        // the queue, so one email a server hangs up on never holds the others.)
        this.messageQueue.push(item);
        if (!this.nextTryAt) {
          logger.error('The mail server cannot be reached. Emails wait until it can', {
            service: 'EmailService',
            error: error.message
          });
        }
        this.nextTryAt = Date.now() + this.config.unreachableRetryDelay;
      } else if (this._isRetryable(error) && (item.attempt || 1) < this.config.retryAttempts) {
        this.messageQueue.push({ ...item, attempt: (item.attempt || 1) + 1 });
        logger.warn('Email re-queued for retry', {
          service: 'EmailService',
          attempt: item.attempt || 1,
          to: item.mailOptions.to
        });
      } else {
        logger.error('Email send failed after retries', {
          service: 'EmailService',
          to: item.mailOptions.to,
          subject: item.mailOptions.subject,
          error: error.message
        });
        item.onGivenUp?.(error);
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  // ===========================================================================
  // SENDING
  // ===========================================================================

  /**
   * Send an email immediately (with retry).
   * @param {Object} options - { to, subject, text, html, cc, bcc, attachments }
   * @returns {Object} nodemailer send result
   */
  async send(options) {
    if (!this.isEnabled) {
      throw new Error('Email service is not enabled — check SMTP configuration');
    }

    const mailOptions = {
      from: { name: APP_NAME, address: config.EMAIL_FROM },
      ...options
    };

    const result = await this._sendWithRetry(mailOptions);

    logger.info('Email sent', {
      service: 'EmailService',
      to: options.to,
      subject: options.subject,
      messageId: result.messageId
    });

    return result;
  }

  /**
   * Queue an email for background delivery (fire-and-forget).
   * @param {Object} options - { to, subject, text, html, cc, bcc, attachments }
   * @param {Function} [onGivenUp] - called with the error when it could not be sent at all
   */
  queue(options, onGivenUp) {
    if (!this.isEnabled) {
      logger.warn('Email queued but service disabled', { service: 'EmailService' });
      return false;
    }

    const mailOptions = {
      from: { name: APP_NAME, address: config.EMAIL_FROM },
      ...options
    };

    this.messageQueue.push({ mailOptions, attempt: 1, timestamp: new Date(), onGivenUp });

    logger.info('Email queued', {
      service: 'EmailService',
      to: options.to,
      subject: options.subject,
      queueLength: this.messageQueue.length
    });

    return true;
  }

  /**
   * Send an HTML email with plain-text fallback.
   * @param {string} to - recipient(s)
   * @param {string} subject
   * @param {string} html - HTML body
   * @param {string} [text] - optional plain-text fallback
   */
  async sendHTML(to, subject, html, text) {
    return this.send({
      to,
      subject,
      html,
      text: text || html.replace(/<[^>]*>/g, '')
    });
  }

  // ===========================================================================
  // INTERNAL
  // ===========================================================================

  async _sendWithRetry(mailOptions, attempt = 1) {
    try {
      return await this.transporter.sendMail(mailOptions);
    } catch (error) {
      if (attempt < this.config.retryAttempts && this._isRetryable(error)) {
        const delay = Math.min(
          this.config.retryDelay * Math.pow(2, attempt - 1),
          this.config.maxRetryDelay
        );
        await new Promise(resolve => setTimeout(resolve, delay));
        return this._sendWithRetry(mailOptions, attempt + 1);
      }
      throw error;
    }
  }

  /**
   * Worth trying again: no connection, or an answer that says "not now" (4xx). A no for good
   * (5xx: no such address) is not, and a refused sign-in never is: trying a wrong password
   * over and over can lock the mailbox.
   */
  _isRetryable(error) {
    if (error.code === 'EAUTH') return false;
    return this._isUnreachable(error) || (error.responseCode >= 400 && error.responseCode < 500);
  }

  /** The mail server could not be reached, dropped the connection, or is closing (421): no answer about the email itself */
  _isUnreachable(error) {
    if (error.code === 'EAUTH') return false;
    return error.responseCode === 421 || (!error.responseCode
      && ['ECONNREFUSED', 'ECONNRESET', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'].includes(error.code));
  }

  /** Whether the mail server answers now */
  async _answers() {
    try {
      return await this.transporter.verify();
    } catch (error) {
      return false;
    }
  }

  // ===========================================================================
  // STATUS & CLEANUP
  // ===========================================================================

  getStatus() {
    return {
      isEnabled: this.isEnabled,
      queueLength: this.messageQueue.length,
      from: config.EMAIL_FROM,
      host: config.EMAIL_SMTP.host,
      port: config.EMAIL_SMTP.port
    };
  }

  cleanup() {
    if (this.queueInterval) {
      clearInterval(this.queueInterval);
      this.queueInterval = null;
    }

    if (this.transporter) {
      this.transporter.close();
    }

    const queuedCount = this.messageQueue.length;
    this.messageQueue = [];
    this.nextTryAt = null;
    this.isEnabled = false;

    logger.info('Email service cleaned up', {
      service: 'EmailService',
      clearedQueuedMessages: queuedCount
    });
  }
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

const emailService = new EmailService();

module.exports = emailService;
