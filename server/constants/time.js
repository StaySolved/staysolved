/**
 * Centralized time-related constants for the server.
 *
 * Compliance-related timeouts (session idle, permission cache, login lock)
 * live in server/config/complianceConfig.js and should be imported from there.
 */

module.exports = {
  // ── Activity Tracking ──
  HEARTBEAT_INTERVAL_MS: 60_000,           // 60 s — client heartbeat cadence
  IDLE_THRESHOLD_MS: 150_000,              // 2.5 min — gap before user marked idle (over two heartbeats)
  SESSION_TIMEOUT_MS: 5 * 60 * 1000,       // 5 min — no heartbeat = session ended
  IDLE_CHECK_INTERVAL_MS: 10_000,           // 10 s — client-side idle check loop
  VISIBILITY_DEBOUNCE_MS: 500,              // debounce tab visibility changes

  // ── WebSocket (Socket.IO server config) ──
  WS_PING_INTERVAL_MS: 25_000,             // 25 s — pingInterval
  WS_PING_TIMEOUT_MS: 60_000,              // 60 s — pingTimeout
  WS_UPGRADE_TIMEOUT_MS: 30_000,           // 30 s — upgradeTimeout
  WS_CONNECT_TIMEOUT_MS: 20_000,           // 20 s — client socket connect timeout
  WS_RECONNECT_DELAY_MS: 30_000,           // 30 s — delay before client reconnect
  WS_MAX_RECONNECT_ATTEMPTS: 5,
  WS_SYSTEM_SETTLE_MS: 1_000,              // 1 s — delay after system events

  // ── HTTP / API ──
  API_REQUEST_TIMEOUT_MS: 30_000,           // 30 s — default axios/fetch timeout
  API_SAFETY_TIMEOUT_MS: 45_000,            // 45 s — safety route timeout
  API_RETRY_DELAY_MS: 2_000,               // 2 s — retry delay on 429

  // ── MongoDB Connection ──
  MONGODB_SOCKET_TIMEOUT_MS: 45_000,
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: 30_000,
  MONGODB_KEEPALIVE_INITIAL_DELAY_MS: 300_000,
  MONGODB_MAX_POOL_SIZE: 10,

  // ── Cache TTLs (server-side in-memory) ──
  CACHE_LINE_STATE_S: 60,
  CACHE_ANALYTICS_S: 60,
  CACHE_SAFETY_AREAS_S: 300,
  CACHE_SAFETY_INCIDENTS_S: 60,
  CACHE_SAFETY_INSPECTIONS_S: 300,
  CACHE_SAFETY_ANALYTICS_S: 60,
  CACHE_PM_AREAS_S: 300,
  CACHE_PM_SCHEDULE_S: 60,
  CACHE_PM_COMPLETIONS_S: 60,
  CACHE_PM_ANALYTICS_S: 300,
  CACHE_DEFAULT_S: 60,

  // ── Page-level cache (documents, asset documents) ──
  PAGE_CACHE_TTL_MS: 60 * 60 * 1000,       // 1 hr
  PAGE_CACHE_MAX: 50,

  // ── Service caches ──
  AI_SERVICE_CACHE_MS: 5 * 60 * 1000,      // 5 min
  KNOWLEDGE_LOADER_CACHE_MS: 10 * 60 * 1000, // 10 min

  // ── Permission cache ──
  PERMISSION_CACHE_MAX_SIZE: 1_000,
  PERMISSION_CLIENT_CACHE_MS: 5 * 60 * 1000, // 5 min

  // ── PLC ──
  PLC_STALE_THRESHOLD_MS: 2 * 60 * 1000,   // 2 min — gateway considered stale
  SIGNAL_HISTORY_TTL_S: 30 * 24 * 60 * 60,  // 30 days

  // ── Graceful shutdown ──
  SHUTDOWN_TIMEOUT_MS: 30_000,

  // ── UI notification delays ──
  NOTIFICATION_DELAY_MS: 1_000,
  FORCE_REFLOW_DELAY_MS: 100,

  // ── SMED / Changeover ──
  CHANGEOVER_CONFLICT_WINDOW_MS: 4 * 60 * 60 * 1000, // 4 hr — scheduling conflict detection window
};
