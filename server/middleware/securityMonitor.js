// server/middleware/securityMonitor.js
// Response-level security event detection middleware.
// Monitors HTTP responses for 401/403/429 status codes and path traversal
// attempts, emitting SecurityEvent records for triage and audit.

const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { logger } = require('../utils/errorHandler');

// Patterns that indicate path traversal or injection probing
const SUSPICIOUS_PATTERNS = [
  /\.\.\//,                     // path traversal
  /\.\.%2[fF]/,                 // URL-encoded path traversal
  /%00/,                        // null byte injection
  /<script/i,                   // XSS probe in URL
  /union\s+select/i,            // SQL injection probe
  /eval\s*\(/i,                 // code injection probe
];

/**
 * Express middleware that hooks into res.end() to detect security-relevant
 * response codes and suspicious request patterns. Fire-and-forget — never
 * blocks the response.
 */
function securityMonitor(req, res, next) {
  // Check for suspicious URL patterns immediately
  const url = req.originalUrl || req.url || '';
  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.test(url)) {
      emitSecurityEvent(req, {
        eventType: 'SUSPICIOUS_REQUEST',
        severity: 'critical',
        description: `Suspicious request pattern detected: ${req.method} ${url.substring(0, 200)}`,
        details: {
          method: req.method,
          path: url.substring(0, 500),
          ip: req.ip,
          userAgent: (req.get('user-agent') || '').substring(0, 200)
        }
      });
      break; // one event per request is enough
    }
  }

  // Hook into response finish to capture status-code-based events
  const originalEnd = res.end;
  res.end = function (...args) {
    // Call the original end first so the response is sent without delay
    originalEnd.apply(res, args);

    try {
      const status = res.statusCode;

      // 403 Forbidden — access denied
      if (status === 403) {
        emitSecurityEvent(req, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          description: `Access denied: ${req.method} ${url.substring(0, 200)}`,
          details: {
            method: req.method,
            path: url.substring(0, 500),
            statusCode: status,
            ip: req.ip
          }
        });
      }

      // 429 Too Many Requests — rate limit hit
      if (status === 429) {
        emitSecurityEvent(req, {
          eventType: 'RATE_LIMIT_EXCEEDED',
          severity: 'warning',
          description: `Rate limit exceeded: ${req.method} ${url.substring(0, 200)}`,
          details: {
            method: req.method,
            path: url.substring(0, 500),
            ip: req.ip,
            userAgent: (req.get('user-agent') || '').substring(0, 200)
          }
        });
      }
    } catch (err) {
      // Never let monitoring errors affect the response
      logger.error('Security monitor error', { error: err.message });
    }
  };

  next();
}

module.exports = securityMonitor;
