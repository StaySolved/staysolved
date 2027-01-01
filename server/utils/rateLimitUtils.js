// utils/rateLimitUtils.js
const rateLimit = require('express-rate-limit');
const { APIError, catchAsync } = require('./APIError');
const User = require('../models/User');
const { emitSecurityEvent } = require('./securityEventEmitter');
const { isDemoMode } = require('../config/demoMode');
const {
  WINDOW_30S_MS, WINDOW_1MIN_MS, WINDOW_5MIN_MS, WINDOW_15MIN_MS,
  READ_MAX_AUTHENTICATED, READ_MAX_ANONYMOUS,
  WRITE_MAX_AUTHENTICATED, WRITE_MAX_ANONYMOUS,
  DASHBOARD_MAX_AUTHENTICATED, DASHBOARD_MAX_ANONYMOUS,
  GENERIC_MAX,
  CONNECTOR_MAX_PER_MINUTE,
  LOGIN_MAX_PER_WINDOW,
  LOGIN_MAX_PER_WINDOW_ALLOWED,
  MFA_MAX_ATTEMPTS,
  HEARTBEAT_MAX_PER_MINUTE,
  PROGRESSIVE_THRESHOLDS,
} = require('../constants/rateLimits');

/**
 * Who a limit counts against: the address, and the signed-in person when there is one.
 * Not the browser's user agent, which anyone can change on every request to get around
 * a limit. The address and person together keep people behind one plant network (or
 * visitors sharing a demo role) from using up each other's limits.
 */
const address = (ip = '') => (ip.includes(':') && !ip.startsWith('::ffff:')
  // One IPv6 network (/64) is one address: its owner can pick any address inside it
  ? ip.split(':').slice(0, 4).join(':')
  : ip);
const limitKey = (kind, req) => `${kind}_${address(req.ip)}${req.user ? `_${req.user.id}` : ''}`;

// Read operations - More permissive
const readOperationsLimiter = rateLimit({
  windowMs: WINDOW_1MIN_MS, // 1 minute
  max: (req) => {
    return req.user ? READ_MAX_AUTHENTICATED : READ_MAX_ANONYMOUS; // Increased from 1000/300
  },
  handler: (_req, _res) => {
    throw new APIError({
      message: 'Too many read requests, please try again later.',
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED'
    });
  },
  keyGenerator: req => limitKey('read', req)
});

// Write operations
const writeOperationsLimiter = rateLimit({
  windowMs: WINDOW_1MIN_MS,
  max: (req) => {
    return req.user ? WRITE_MAX_AUTHENTICATED : WRITE_MAX_ANONYMOUS; // Increased from 500/150
  },
  handler: (_req, _res) => {
    throw new APIError({
      message: 'Too many write requests, please try again later.',
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED'
    });
  },
  keyGenerator: req => limitKey('write', req)
});

// Dashboard burst limiter for real-time updates
const dashboardBurstLimiter = rateLimit({
  windowMs: WINDOW_30S_MS, // 30 seconds instead of 60
  max: (req) => {
    return req.user ? DASHBOARD_MAX_AUTHENTICATED : DASHBOARD_MAX_ANONYMOUS; // Per 30 seconds instead of per minute
  },
  handler: (_req, _res) => {
    throw new APIError({
      message: 'Too many dashboard refresh requests, please wait a moment.',
      status: 429,
      code: 'DASHBOARD_RATE_LIMIT_EXCEEDED'
    });
  },
  keyGenerator: req => limitKey('dashboard', req),
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false
});

// Generic rate limiter
const genericLimiter = rateLimit({
  windowMs: WINDOW_1MIN_MS, // 60 minutes
  max: GENERIC_MAX, // Increased from 500
  handler: (_req, _res) => {
    throw new APIError({
      message: 'Too many requests from this IP, please try again after an hour.',
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED'
    });
  },
  keyGenerator: req => limitKey('generic', req)
});

/**
 * How many failed sign-ins one address may have in 15 minutes. Where every tablet of a plant
 * arrives from one address (Docker Desktop, or a proxy the server is not told of), the plant
 * can raise it with LOGIN_FAILURES_PER_ADDRESS in server/.env: a whole number from 20 to 1000,
 * and anything else leaves it at 20. Each account still locks by itself after a few.
 */
const loginFailuresPerAddress = () => {
  const asked = (process.env.LOGIN_FAILURES_PER_ADDRESS || '').trim();
  const number = /^\d+$/.test(asked) ? Number(asked) : 0;
  return number >= LOGIN_MAX_PER_WINDOW && number <= LOGIN_MAX_PER_WINDOW_ALLOWED ? number : LOGIN_MAX_PER_WINDOW;
};

// Login rate limiter
const loginLimiter = rateLimit({
  windowMs: WINDOW_15MIN_MS, // 15 minutes
  max: loginFailuresPerAddress,
  handler: (req, res) => {
    res.set('Retry-After', '900'); // 15 minutes in seconds
    return res.status(429).json({
      status: 'error',
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many login attempts, please try again after 15 minutes.',
      details: {
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: 900,
        timeRemaining: 'approximately 15 minutes'
      }
    });
  },
  // Count failed sign-ins only: many people behind one network (a plant, or visitors to the
  // demo) sign in successfully all day
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false
});

// MFA verification rate limiter - strict to prevent brute force on TOTP codes
const mfaVerifyLimiter = rateLimit({
  windowMs: WINDOW_5MIN_MS, // 5 minutes
  max: MFA_MAX_ATTEMPTS, // 5 attempts per 5 minutes
  handler: (req, res) => {
    res.set('Retry-After', '300');
    return res.status(429).json({
      status: 'error',
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many verification attempts. Please try again in 5 minutes.',
      details: {
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: 300,
        timeRemaining: 'approximately 5 minutes'
      }
    });
  },
  // Wrong codes only: each request is counted as it comes in and only a right code takes its
  // own count back, so guessing, many at once included, is held to the same number
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false
});

// The Claude connector: counted per token, so one busy conversation can't use up another
// person's share (routes/mcp.js)
const connectorLimiter = rateLimit({
  windowMs: WINDOW_1MIN_MS,
  max: CONNECTOR_MAX_PER_MINUTE,
  handler: () => {
    throw new APIError({
      message: 'Too many requests from this connector token, please wait a minute.',
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED'
    });
  },
  keyGenerator: req => `connector_${req.user?.tokenId || address(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false
});

// Heartbeat rate limiter - activity tracking heartbeats (5s interval expected)
// Allows 15 per minute per user (generous for 5s interval = 12 expected)
const heartbeatLimiter = rateLimit({
  windowMs: WINDOW_1MIN_MS, // 1 minute
  max: HEARTBEAT_MAX_PER_MINUTE, // 15 requests per minute per user (allows for slight timing variance)
  handler: (req, res) => {
    // Silent failure for heartbeats — don't disrupt user experience
    return res.status(200).json({
      status: 'success',
      data: { status: 'rate_limited', retryAfter: 5000 }
    });
  },
  keyGenerator: (req) => {
    return `heartbeat_${req.user ? req.user.id : req.ip}`;
  },
  skipFailedRequests: true,
  standardHeaders: false, // Don't leak rate limit info for heartbeats
  legacyHeaders: false
});

// Progressive login attempt limiter: slows sign-in to one account after many failures.
// Not on the demo: its password is public and its accounts are shared, so one visitor's
// wrong passwords would lock that role for everyone. The per-address
// limit (loginLimiter) still applies there.
const progressiveLoginLimiter = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  if (!email) {
    throw APIError.validation('Email is required');
  }
  if (isDemoMode()) return next();

  // An email, or a badge number
  const signInName = String(email).toLowerCase().trim();
  const user = await User.findOne({ $or: [{ email: signInName }, { badgeNumber: signInName }] });
  if (!user) {
    return next();
  }

  const currentTime = Date.now();
  const lastLoginAttempt = user.lastLoginAttempt || 0;
  const timeSinceLastAttempt = currentTime - lastLoginAttempt;

  const timeWindows = PROGRESSIVE_THRESHOLDS.map(t => ({
    attempts: t.attempts,
    window: t.windowMs,
  }));

  const applicableWindow = timeWindows.find(w => user.loginAttempts >= w.attempts);

  if (applicableWindow && timeSinceLastAttempt < applicableWindow.window) {
    const timeLeft = Math.ceil((applicableWindow.window - timeSinceLastAttempt) / 60000);
    const retryAfter = Math.ceil((applicableWindow.window - timeSinceLastAttempt) / 1000);

    // Set retry-after header
    res.set('Retry-After', retryAfter.toString());

    const errorDetails = {
      code: 'RATE_LIMIT_EXCEEDED',
      timeLeft: timeLeft,
      retryAfter: retryAfter,
      timeRemaining: timeLeft > 60 ? 'more than an hour' :
                    timeLeft > 15 ? 'several minutes' : 'a few minutes'
    };

    emitSecurityEvent(req, {
      eventType: 'BRUTE_FORCE_DETECTED',
      severity: 'critical',
      description: `Account temporarily locked for ${email} after ${user.loginAttempts} failed attempts`,
      entityType: 'User',
      entityId: user._id,
      entityName: email,
      details: { attempts: user.loginAttempts, lockDurationMinutes: timeLeft }
    });

    return res.status(429).json({
      status: 'error',
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Account temporarily locked. Please try again in ${timeLeft} minutes.`,
      details: errorDetails
    });
  }

  await User.findByIdAndUpdate(user._id, {
    lastLoginAttempt: currentTime
  });

  next();
});

// Reset login attempts on successful login - unchanged
const resetLoginAttempts = catchAsync(async (email) => {
  await User.findOneAndUpdate(
    { $or: [{ email }, { badgeNumber: email }] },
    {
      $set: {
        loginAttempts: 0,
        lastLoginAttempt: null,
        lockUntil: null
      }
    }
  );
});

/**
 * The demo site's limit on changes per visitor's address: enough to report and fix a
 * handful of problems and run a changeover, not enough for a script to bury the shared
 * plant in made-up issues before the nightly reset (middleware/demoLock.js).
 */
const demoChangeLimiter = rateLimit({
  windowMs: WINDOW_15MIN_MS,
  max: 60,
  keyGenerator: req => limitKey('demo_change', { ip: req.ip }),
  handler: (req, res) => res.status(429).json({
    status: 'error',
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'That\'s a lot of changes for the demo. Take a look around, and try again in a few minutes.'
  }),
  standardHeaders: true,
  legacyHeaders: false
});

module.exports = {
  demoChangeLimiter,
  connectorLimiter,
  readOperationsLimiter,
  writeOperationsLimiter,
  genericLimiter,
  loginLimiter,
  progressiveLoginLimiter,
  resetLoginAttempts,
  dashboardBurstLimiter,
  mfaVerifyLimiter,
  heartbeatLimiter
};
