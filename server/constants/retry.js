/**
 * Retry attempts, delays, and backoff configs for external services.
 */

module.exports = {
  // ── MongoDB connection ──
  MONGODB_MAX_RETRIES: 5,
  MONGODB_RETRY_DELAY_MS: 5_000,

  // ── Email service ──
  EMAIL_MAX_RETRIES: 3,
  EMAIL_RETRY_DELAY_MS: 2_000,

  // ── Telegram notifications ──
  TELEGRAM_MAX_RETRIES: 3,
  TELEGRAM_RETRY_DELAY_MS: 1_000,
  TELEGRAM_MAX_RETRY_DELAY_MS: 30_000,
  TELEGRAM_REQUEST_TIMEOUT_MS: 10_000,
  TELEGRAM_QUEUE_INTERVAL_MS: 1_000,
};
