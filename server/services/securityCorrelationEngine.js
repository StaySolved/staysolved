// server/services/securityCorrelationEngine.js
// In-memory sliding window correlation engine.
// Listens to SecurityEvent post-save hook. Detects multi-event attack patterns
// and emits correlation SecurityEvents that flow through the existing incident pipeline.

const SecurityEvent = require('../models/SecurityEvent');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const config = require('../config/complianceConfig');
const { logger } = require('../utils/errorHandler');

// ── Sliding window maps ──
const bruteForceByIP = new Map();         // ip → [{ ts, eventId }]
const credStuffByIP = new Map();          // ip → Map<username, ts>
const privProbeByUser = new Map();        // userId → [{ ts, path, eventId }]
const acctEnumByIP = new Map();           // ip → [{ ts, email, eventId }]
const sessionByUser = new Map();          // userId → Map<ip, ts>

// Cooldown: "correlationType:key" → ts (last fired)
const cooldowns = new Map();

let cleanupTimer = null;

// ── Helpers ──

function now() { return Date.now(); }

/** Remove entries older than windowMs from an array (mutates in place) */
function pruneArray(arr, windowMs) {
  const cutoff = now() - windowMs;
  let i = 0;
  while (i < arr.length && arr[i].ts < cutoff) i++;
  if (i > 0) arr.splice(0, i);
}

/** Remove stale keys from a Map<key, timestamp> */
function pruneTimestampMap(map, windowMs) {
  const cutoff = now() - windowMs;
  for (const [k, ts] of map) {
    if (ts < cutoff) map.delete(k);
  }
}

/** Check cooldown — returns true if we should suppress */
function inCooldown(correlationType, key) {
  const cdKey = `${correlationType}:${key}`;
  const last = cooldowns.get(cdKey);
  if (last && now() - last < config.CORRELATION_COOLDOWN_MS) return true;
  return false;
}

/** Mark cooldown as fired */
function markCooldown(correlationType, key) {
  cooldowns.set(`${correlationType}:${key}`, now());
}

/** Fire a correlation event (severity: critical → auto-creates incident via existing hook) */
function fireCorrelation(correlationType, description, details) {
  emitSecurityEvent(null, {
    eventType: correlationType,
    severity: 'critical',
    description: description.substring(0, 500),
    details: { correlationType, ...details }
  });
  logger.warn('Correlation pattern detected', { correlationType, ...details });
}

// ── Ingestion + pattern checks ──

function ingestEvent(doc) {
  // Guard: never ingest correlation events (prevents infinite loops)
  if (doc.eventType && doc.eventType.startsWith('CORRELATION_')) return;

  const ts = now();
  const ip = doc.ip || null;
  const userId = doc.userId ? doc.userId.toString() : null;

  // ─── Feed: FAILED_LOGIN ───
  if (doc.eventType === 'FAILED_LOGIN' && ip) {
    // 1. Brute force by IP
    if (!bruteForceByIP.has(ip)) bruteForceByIP.set(ip, []);
    const bfArr = bruteForceByIP.get(ip);
    bfArr.push({ ts, eventId: doc._id });
    pruneArray(bfArr, config.CORRELATION_BRUTE_FORCE_WINDOW_MS);

    if (bfArr.length >= config.CORRELATION_BRUTE_FORCE_THRESHOLD && !inCooldown('CORRELATION_BRUTE_FORCE', ip)) {
      markCooldown('CORRELATION_BRUTE_FORCE', ip);
      fireCorrelation('CORRELATION_BRUTE_FORCE',
        `Brute force detected: ${bfArr.length} failed logins from IP ${ip} in ${config.CORRELATION_BRUTE_FORCE_WINDOW_MS / 60000} min`,
        { ip, eventCount: bfArr.length, windowMs: config.CORRELATION_BRUTE_FORCE_WINDOW_MS,
          triggeringEventIds: bfArr.slice(-5).map(e => e.eventId) }
      );
    }

    // 2. Credential stuffing — track distinct usernames per IP
    const email = doc.details?.email || doc.userName || 'unknown';
    if (!credStuffByIP.has(ip)) credStuffByIP.set(ip, new Map());
    const csMap = credStuffByIP.get(ip);
    csMap.set(email, ts);
    pruneTimestampMap(csMap, config.CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS);

    if (csMap.size >= config.CORRELATION_CREDENTIAL_STUFFING_THRESHOLD && !inCooldown('CORRELATION_CREDENTIAL_STUFFING', ip)) {
      markCooldown('CORRELATION_CREDENTIAL_STUFFING', ip);
      fireCorrelation('CORRELATION_CREDENTIAL_STUFFING',
        `Credential stuffing detected: ${csMap.size} distinct usernames attempted from IP ${ip} in ${config.CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS / 60000} min`,
        { ip, distinctUsernames: csMap.size, windowMs: config.CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS }
      );
    }

    // 3. Account enumeration — "user not found" from same IP
    if (doc.details?.reason === 'user_not_found') {
      if (!acctEnumByIP.has(ip)) acctEnumByIP.set(ip, []);
      const aeArr = acctEnumByIP.get(ip);
      aeArr.push({ ts, email, eventId: doc._id });
      pruneArray(aeArr, config.CORRELATION_ACCOUNT_ENUM_WINDOW_MS);

      if (aeArr.length >= config.CORRELATION_ACCOUNT_ENUM_THRESHOLD && !inCooldown('CORRELATION_ACCOUNT_ENUMERATION', ip)) {
        markCooldown('CORRELATION_ACCOUNT_ENUMERATION', ip);
        fireCorrelation('CORRELATION_ACCOUNT_ENUMERATION',
          `Account enumeration detected: ${aeArr.length} "user not found" attempts from IP ${ip} in ${config.CORRELATION_ACCOUNT_ENUM_WINDOW_MS / 60000} min`,
          { ip, eventCount: aeArr.length, windowMs: config.CORRELATION_ACCOUNT_ENUM_WINDOW_MS,
            triggeringEventIds: aeArr.slice(-5).map(e => e.eventId) }
        );
      }
    }
  }

  // ─── Feed: ACCESS_DENIED → Privilege probe ───
  if (doc.eventType === 'ACCESS_DENIED' && userId) {
    if (!privProbeByUser.has(userId)) privProbeByUser.set(userId, []);
    const ppArr = privProbeByUser.get(userId);
    ppArr.push({ ts, path: doc.requestPath, eventId: doc._id });
    pruneArray(ppArr, config.CORRELATION_PRIVILEGE_PROBE_WINDOW_MS);

    if (ppArr.length >= config.CORRELATION_PRIVILEGE_PROBE_THRESHOLD && !inCooldown('CORRELATION_PRIVILEGE_PROBE', userId)) {
      markCooldown('CORRELATION_PRIVILEGE_PROBE', userId);
      fireCorrelation('CORRELATION_PRIVILEGE_PROBE',
        `Privilege escalation probe: user ${doc.userName || userId} triggered ${ppArr.length} access denials in ${config.CORRELATION_PRIVILEGE_PROBE_WINDOW_MS / 60000} min`,
        { userId, userName: doc.userName, eventCount: ppArr.length, windowMs: config.CORRELATION_PRIVILEGE_PROBE_WINDOW_MS,
          recentPaths: [...new Set(ppArr.slice(-5).map(e => e.path))],
          triggeringEventIds: ppArr.slice(-5).map(e => e.eventId) }
      );
    }
  }

  // ─── Feed: Any authenticated event → Session hijacking (multi-IP) ───
  if (userId && ip) {
    if (!sessionByUser.has(userId)) sessionByUser.set(userId, new Map());
    const ipMap = sessionByUser.get(userId);
    ipMap.set(ip, ts);
    pruneTimestampMap(ipMap, config.CORRELATION_SESSION_HIJACK_WINDOW_MS);

    if (ipMap.size >= config.CORRELATION_SESSION_HIJACK_THRESHOLD && !inCooldown('CORRELATION_SESSION_HIJACKING', userId)) {
      markCooldown('CORRELATION_SESSION_HIJACKING', userId);
      const ips = [...ipMap.keys()];
      fireCorrelation('CORRELATION_SESSION_HIJACKING',
        `Possible session hijacking: user ${doc.userName || userId} active from ${ips.length} distinct IPs in ${config.CORRELATION_SESSION_HIJACK_WINDOW_MS / 60000} min`,
        { userId, userName: doc.userName, distinctIPs: ips, windowMs: config.CORRELATION_SESSION_HIJACK_WINDOW_MS }
      );
    }
  }
}

// ── Cleanup — purge expired entries from all maps ──

function cleanupAll() {
  const purgeMaps = [
    [bruteForceByIP, config.CORRELATION_BRUTE_FORCE_WINDOW_MS, 'array'],
    [acctEnumByIP, config.CORRELATION_ACCOUNT_ENUM_WINDOW_MS, 'array'],
    [privProbeByUser, config.CORRELATION_PRIVILEGE_PROBE_WINDOW_MS, 'array'],
    [credStuffByIP, config.CORRELATION_CREDENTIAL_STUFFING_WINDOW_MS, 'tsmap'],
    [sessionByUser, config.CORRELATION_SESSION_HIJACK_WINDOW_MS, 'tsmap'],
  ];

  for (const [map, windowMs, type] of purgeMaps) {
    for (const [key, val] of map) {
      if (type === 'array') {
        pruneArray(val, windowMs);
        if (val.length === 0) map.delete(key);
      } else {
        pruneTimestampMap(val, windowMs);
        if (val.size === 0) map.delete(key);
      }
    }
  }

  // Purge expired cooldowns
  const cdCutoff = now() - config.CORRELATION_COOLDOWN_MS;
  for (const [k, ts] of cooldowns) {
    if (ts < cdCutoff) cooldowns.delete(k);
  }
}

// ── Lifecycle ──

function start() {
  // Register Mongoose post-save hook
  SecurityEvent.schema.post('save', function (doc) {
    try {
      ingestEvent(doc);
    } catch (err) {
      logger.error('Correlation engine ingestion error', { error: err.message, eventId: doc._id });
    }
  });

  // Periodic cleanup
  cleanupTimer = setInterval(cleanupAll, config.CORRELATION_CLEANUP_INTERVAL_MS);
  // Don't keep process alive just for cleanup
  if (cleanupTimer.unref) cleanupTimer.unref();

  logger.info('Security correlation engine started', {
    patterns: ['brute_force', 'credential_stuffing', 'privilege_probe', 'account_enumeration', 'session_hijacking'],
    cleanupIntervalMs: config.CORRELATION_CLEANUP_INTERVAL_MS,
    cooldownMs: config.CORRELATION_COOLDOWN_MS
  });
}

function stop() {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
  // Clear all maps
  bruteForceByIP.clear();
  credStuffByIP.clear();
  privProbeByUser.clear();
  acctEnumByIP.clear();
  sessionByUser.clear();
  cooldowns.clear();
  logger.info('Security correlation engine stopped');
}

module.exports = { start, stop };
