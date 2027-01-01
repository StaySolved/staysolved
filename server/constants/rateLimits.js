/**
 * Rate limiting thresholds and windows.
 */

module.exports = {
  // ── Window durations (ms) ──
  WINDOW_30S_MS: 30_000,
  WINDOW_1MIN_MS: 60_000,
  WINDOW_5MIN_MS: 5 * 60_000,
  WINDOW_15MIN_MS: 15 * 60_000,
  WINDOW_1HR_MS: 60 * 60_000,

  // ── Read operations (per 1 min) ──
  READ_MAX_AUTHENTICATED: 2_000,
  READ_MAX_ANONYMOUS: 500,

  // ── Write operations (per 1 min) ──
  WRITE_MAX_AUTHENTICATED: 1_000,
  WRITE_MAX_ANONYMOUS: 200,

  // ── Dashboard burst (per 30 s) ──
  DASHBOARD_MAX_AUTHENTICATED: 300,
  DASHBOARD_MAX_ANONYMOUS: 150,

  // ── Generic (per 1 min) ──
  GENERIC_MAX: 1_000,

  // ── The Claude connector (per 1 min, per token) ──
  CONNECTOR_MAX_PER_MINUTE: 120,

  // ── Failed sign-ins from one address (per 15 min); LOGIN_FAILURES_PER_ADDRESS in
  //    server/.env raises it, up to the most allowed ──
  LOGIN_MAX_PER_WINDOW: 20,
  LOGIN_MAX_PER_WINDOW_ALLOWED: 1_000,

  // ── MFA verification (per 5 min) ──
  MFA_MAX_ATTEMPTS: 5,


  // ── Heartbeat (per 1 min per user) ──
  HEARTBEAT_MAX_PER_MINUTE: 15,

  // ── Progressive login lockout thresholds ──
  PROGRESSIVE_THRESHOLDS: [
    { attempts: 50,  windowMs: 5 * 60_000 },
    { attempts: 100, windowMs: 15 * 60_000 },
    { attempts: 150, windowMs: 60 * 60_000 },
  ],
};
