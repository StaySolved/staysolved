/**
 * Centralized pagination defaults and limits.
 */

module.exports = {
  // ── Standard defaults ──
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,             // Most list endpoints
  DEFAULT_PAGE_SIZE_LARGE: 50,       // Audit logs, compliance, assets, timelines, RBAC
  DEFAULT_PAGE_SIZE_SMALL: 10,       // Safety, kaizen search, help, 6S

  // ── Maximum limits (cap user-supplied values) ──
  MAX_PAGE_SIZE: 100,                // Standard cap
  MAX_PAGE_SIZE_LARGE: 250,          // PM completion logs, PLC history
  MAX_PAGE_SIZE_XLARGE: 1_000,       // PLC signal data queries
  MAX_COMPLIANCE_QUERY: 10_000,      // Compliance/security event bulk queries

  // ── AI Chat specific ──
  AICHAT_CONVERSATIONS_DEFAULT: 30,
  AICHAT_CONVERSATIONS_MAX: 100,
  AICHAT_MESSAGES_DEFAULT: 50,
  AICHAT_MESSAGES_MAX: 200,

  // ── Analytics ──
  ANALYTICS_TOP_N: 10,               // Top-N aggregation results (e.g. top lines)
  ANALYTICS_TOP_SMALL: 5,            // Smaller top-N (e.g. top 5 areas)

  // ── Batch processing ──
  API_BATCH_SIZE: 5,
  API_SAFETY_BATCH_SIZE: 3,
};
