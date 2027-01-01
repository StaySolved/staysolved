// server/config/complianceConfig.js
// Centralized settings for sign-in, passwords, sessions and signatures.
// All values configurable via environment variables with sensible manufacturing defaults.

module.exports = {
  // Session idle timeout (ms) — user auto-logged out after this much inactivity
  SESSION_IDLE_TIMEOUT_MS: parseInt(process.env.SESSION_IDLE_TIMEOUT_MS) || 15 * 60 * 1000, // 15 minutes

  // Password expiry (days) — users must change password after this period
  PASSWORD_EXPIRY_DAYS: parseInt(process.env.PASSWORD_EXPIRY_DAYS) || 365,

  // Password history count — prevent reuse of the last N passwords
  PASSWORD_HISTORY_COUNT: parseInt(process.env.PASSWORD_HISTORY_COUNT) || 5,

  // Permission cache TTL (ms) — how long cached permissions are valid
  PERMISSION_CACHE_TTL_MS: parseInt(process.env.PERMISSION_CACHE_TTL_MS) || 30 * 1000, // 30 seconds

  // Max failed login attempts before account lock
  LOGIN_MAX_ATTEMPTS: parseInt(process.env.LOGIN_MAX_ATTEMPTS) || 5,

  // Account lock duration (ms) after exceeding max failed login attempts
  LOGIN_LOCK_DURATION_MS: parseInt(process.env.LOGIN_LOCK_DURATION_MS) || 15 * 60 * 1000, // 15 minutes

  // User activity session retention (days) — granular session data
  SESSION_RETENTION_DAYS: parseInt(process.env.SESSION_RETENTION_DAYS) || 365, // 1 year

  // Idle timeout warning threshold (percentage of timeout before showing warning)
  IDLE_WARNING_THRESHOLD: parseFloat(process.env.IDLE_WARNING_THRESHOLD) || 0.8, // Show at 80%

  // ============= ACCESS REVIEW =============

  // Days between mandatory access review cycles
  ACCESS_REVIEW_CYCLE_DAYS: parseInt(process.env.ACCESS_REVIEW_CYCLE_DAYS) || 90,

  // Cron schedule for auto-initiating access review cycles (default: 2 AM on 1st of every 3rd month)
  ACCESS_REVIEW_CRON_SCHEDULE: process.env.ACCESS_REVIEW_CRON_SCHEDULE || '0 2 1 */3 *',

  // Days reviewers have to complete reviews after initiation
  ACCESS_REVIEW_DUE_DAYS: parseInt(process.env.ACCESS_REVIEW_DUE_DAYS) || 14,

  // Days without login before flagging as dormant
  DORMANT_ACCOUNT_THRESHOLD_DAYS: parseInt(process.env.DORMANT_ACCOUNT_THRESHOLD_DAYS) || 90,

  // Permission count threshold for "excessive privileges" flag
  EXCESSIVE_PRIVILEGE_THRESHOLD: parseInt(process.env.EXCESSIVE_PRIVILEGE_THRESHOLD) || 30,

  // Auto-classify prototype parts/toolings as strictly_confidential
  PROTOTYPE_AUTO_CLASSIFY: process.env.PROTOTYPE_AUTO_CLASSIFY !== 'false',

  // ============= SECURITY INCIDENT SLAs =============

  // Acknowledgment SLA (ms) — time to acknowledge an auto-created incident
  SECURITY_INCIDENT_ACK_SLA_CRITICAL_MS: parseInt(process.env.SECURITY_INCIDENT_ACK_SLA_CRITICAL_MS) || 1 * 60 * 60 * 1000, // 1 hour
  SECURITY_INCIDENT_ACK_SLA_WARNING_MS: parseInt(process.env.SECURITY_INCIDENT_ACK_SLA_WARNING_MS) || 4 * 60 * 60 * 1000, // 4 hours

  // Resolution SLA (ms) — time to resolve an incident
  SECURITY_INCIDENT_RESOLVE_SLA_CRITICAL_MS: parseInt(process.env.SECURITY_INCIDENT_RESOLVE_SLA_CRITICAL_MS) || 24 * 60 * 60 * 1000, // 24 hours
  SECURITY_INCIDENT_RESOLVE_SLA_WARNING_MS: parseInt(process.env.SECURITY_INCIDENT_RESOLVE_SLA_WARNING_MS) || 7 * 24 * 60 * 60 * 1000, // 7 days

  // Auto-create incidents from warning-severity SecurityEvents (default: only critical)
  SECURITY_INCIDENT_AUTO_CREATE_FROM_WARNING: process.env.SECURITY_INCIDENT_AUTO_CREATE_FROM_WARNING === 'true',

  // ============= SECURITY EVENT CORRELATION =============

  // Brute force: N failed logins from same IP within window
  CORRELATION_BRUTE_FORCE_THRESHOLD: parseInt(process.env.CORRELATION_BRUTE_FORCE_THRESHOLD) || 10,
  CORRELATION_BRUTE_FORCE_WINDOW_MS: parseInt(process.env.CORRELATION_BRUTE_FORCE_WINDOW_MS) || 5 * 60 * 1000,

  // Credential stuffing: N distinct usernames with failed logins from same IP
  CORRELATION_CREDENTIAL_STUFFING_THRESHOLD: parseInt(process.env.CORRELATION_CREDENTIAL_STUFFING_THRESHOLD) || 5,
  CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS: parseInt(process.env.CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS) || 10 * 60 * 1000,

  // Privilege escalation probe: N 403s from same user within window
  CORRELATION_PRIVILEGE_PROBE_THRESHOLD: parseInt(process.env.CORRELATION_PRIVILEGE_PROBE_THRESHOLD) || 8,
  CORRELATION_PRIVILEGE_PROBE_WINDOW_MS: parseInt(process.env.CORRELATION_PRIVILEGE_PROBE_WINDOW_MS) || 5 * 60 * 1000,

  // Account enumeration: N "user not found" failures from same IP
  CORRELATION_ACCOUNT_ENUM_THRESHOLD: parseInt(process.env.CORRELATION_ACCOUNT_ENUM_THRESHOLD) || 10,
  CORRELATION_ACCOUNT_ENUM_WINDOW_MS: parseInt(process.env.CORRELATION_ACCOUNT_ENUM_WINDOW_MS) || 10 * 60 * 1000,

  // Session hijacking: same userId active from N distinct IPs simultaneously
  CORRELATION_SESSION_HIJACK_THRESHOLD: parseInt(process.env.CORRELATION_SESSION_HIJACK_THRESHOLD) || 3,
  CORRELATION_SESSION_HIJACK_WINDOW_MS: parseInt(process.env.CORRELATION_SESSION_HIJACK_WINDOW_MS) || 5 * 60 * 1000,

  // How often to purge expired entries from sliding windows (ms)
  CORRELATION_CLEANUP_INTERVAL_MS: parseInt(process.env.CORRELATION_CLEANUP_INTERVAL_MS) || 60 * 1000,

  // Cooldown: don't re-fire same correlation type for same key within this window
  CORRELATION_COOLDOWN_MS: parseInt(process.env.CORRELATION_COOLDOWN_MS) || 15 * 60 * 1000,

  // ============= RETENTION ENFORCEMENT =============

  // Master switch (starts disabled — enable after testing)
  RETENTION_ENFORCEMENT_ENABLED: process.env.RETENTION_ENFORCEMENT_ENABLED === 'true',

  // Max records processed per cycle per policy
  RETENTION_ENFORCEMENT_BATCH_SIZE: parseInt(process.env.RETENTION_BATCH_SIZE) || 500,

  // Cron schedule (default: 3 AM every Sunday)
  RETENTION_ENFORCEMENT_CRON: process.env.RETENTION_ENFORCEMENT_CRON || '0 3 * * 0',

  // When true, logs what it would do but does NOT archive/soft-delete (safe by default)
  RETENTION_DRY_RUN: process.env.RETENTION_DRY_RUN !== 'false', // default true

  // When true, copies records to archive before soft-deleting
  RETENTION_ARCHIVE_ENABLED: process.env.RETENTION_ARCHIVE_ENABLED !== 'false', // default true

  // Models that are NEVER processed by retention enforcement (hardcoded safety; the audit
  // log keeps entries as long as the plant's rule auditLogYears says)
  RETENTION_IMMUTABLE_MODELS: ['AuditLog']
};
