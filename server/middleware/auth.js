// middleware/auth.js - COMPLETE PRODUCTION-READY VERSION

const jwt = require('jsonwebtoken');
const readCookies = require('cookie-parser')();
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const User = require('../models/User');
const Role = require('../models/Role');
const UserActivitySession = require('../models/UserActivitySession');
const config = require('../config');
const { accessTokenCookie } = require('../config/cookieConfig');

const { PERMISSION_CACHE_TTL_MS } = require('../config/complianceConfig');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');

// The sign-in token a request carries: only from its cookie, no fallback.
// The API's cookies are read before it gets here (app.js). An uploaded file and a live-update
// connection come in by doors of their own, so theirs are read here, by the same reader: a
// cookie it can't decode is left as it is, so another program's cookie on the same host name,
// or one sent on purpose, neither fails the request nor hides the sign-in beside it.
const extractToken = (req) => {
  if (!req.cookies) readCookies(req, null, () => {});
  const cookieToken = req.cookies?.[accessTokenCookie];
  if (cookieToken) {
    logger.debug('Token extracted from cookie');
    return cookieToken;
  }

  return null;
};

// Helper function to verify JWT token
const verifyToken = async (token) => {
  try {
    return jwt.verify(token, config.JWT_SECRET);
  } catch (err) {
    logger.error('Token verification failed', {
      error: err.message,
      errorType: err.constructor.name
    });
    
    if (err instanceof jwt.TokenExpiredError) {
      throw APIError.unauthorized('Session expired, please login again');
    }
    throw APIError.unauthorized('Invalid authentication token');
  }
};

/**
 * Whose sign-in a token is: the person's id, or null for a token that signs nobody in (one
 * waiting for the two-factor code, a refresh token, and the two that only let a person set up
 * two-factor or choose a new password). Every door but auth() asks this; auth() lets the last
 * two do what they are for.
 */
const signInUserId = (decoded) => {
  if (decoded.pendingMFA || decoded.user?.type === 'refresh') return null;
  if (decoded.twoFactorSetupRequired || decoded.passwordChangeRequired) return null;
  return decoded.user?.id || decoded.id || null;
};

// Roles, with the keys of the permissions they hold, by id. Every request reads the person
// fresh (removed, ended, password changed: refused at once), but their roles come
// from here: a role changes rarely, and whatever changes one clears this
// (clearPermissionCache), so it is otherwise kept at most CACHE_TTL. This took two of the
// four queries each request made to sign the person in.
const roleCache = new Map();
const CACHE_TTL = PERMISSION_CACHE_TTL_MS; // 30 seconds: a role changed elsewhere takes effect within half a minute
const { PERMISSION_CACHE_MAX_SIZE: MAX_CACHE_SIZE } = require('../constants/time');
const fresh = hit => hit && Date.now() - hit.timestamp < CACHE_TTL;

/** These roles, as stored with their permissions: Map(id -> role), leaving out any not found or deleted */
async function rolesById(ids) {
  const missing = [...new Set(ids)].filter(id => !fresh(roleCache.get(id)));
  if (missing.length) {
    const found = await Role.find({ _id: { $in: missing } })
      .populate({ path: 'permissions', match: { deletedAt: null }, select: 'key deletedAt' })
      .lean();
    const byId = new Map(found.map(role => [String(role._id), Object.freeze(role)]));
    if (roleCache.size + missing.length > MAX_CACHE_SIZE) roleCache.clear();
    missing.forEach(id => roleCache.set(id, { role: byId.get(id) || null, timestamp: Date.now() }));
  }
  return new Map(ids.map(id => [id, roleCache.get(id)?.role]).filter(([, role]) => role));
}

/**
 * Whoever this id is, read now, with their roles and the permission keys those hold:
 * { user, dynamicRole, additionalRoles, permissions }, or null where there is no such person.
 * The one way a request learns who it is (the API, the optional sign-in, live updates).
 */
async function signedInAs(userId) {
  const user = await User.findById(userId);
  if (!user) return null;
  const primaryId = user.dynamicRole ? String(user.dynamicRole) : null;
  const additionalIds = (user.additionalRoles || []).map(String);
  const roles = await rolesById([primaryId, ...additionalIds].filter(Boolean));
  const held = {
    dynamicRole: (primaryId && roles.get(primaryId)) || null,
    additionalRoles: additionalIds.map(id => roles.get(id)).filter(Boolean)
  };
  return { user, ...held, permissions: User._extractPermissions({ _id: user._id, ...held }) };
}

/** Clears the roles kept (all of them; a person's own permissions are never kept apart) */
const clearPermissionCache = () => roleCache.clear();

/** What a route sees as req.user */
function requestUser({ user, dynamicRole, additionalRoles, permissions }) {
  const holds = key => permissions.includes('SUPER_ADMIN') || permissions.includes(String(key).toUpperCase());
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: dynamicRole?.key || 'no_role',
    permissions,
    // The roles themselves, for what is shown by role (documents to read, checks by role)
    dynamicRole,
    additionalRoles,
    // SUPER_ADMIN holds every permission
    hasPermission: key => Boolean(key) && holds(key),
    hasAnyPermission: keys => Array.isArray(keys) && keys.length > 0 && keys.some(holds),
    hasAllPermissions: keys => !Array.isArray(keys) || keys.length === 0 || keys.every(holds)
  };
}

// DYNAMIC AUTH MIDDLEWARE - SUPPORTS BOTH PATTERNS
// auth([...]) requires ALL the listed permissions; authAny([...]) (or { any: true })
// requires at least one, for routes open to either viewers or managers.
const auth = (requiredPermissions = [], { any = false } = {}) => {
  return catchAsync(async (req, res, next) => {
    try {
      // Extract token from cookie or header
      const token = extractToken(req);
      
      if (!token) {
        logger.warn('No authentication cookie provided', {
          url: req.url,
          method: req.method,
          hasCookie: !!req.cookies?.[accessTokenCookie]
        });
        throw APIError.unauthorized('Authentication required - please login');
      }

      // Verify token
      const decoded = await verifyToken(token);
      
      // Get user ID from token
      const userId = decoded.user?.id || decoded.id;
      if (!userId) {
        throw APIError.unauthorized('Invalid token format');
      }

      // Only a sign-in token signs in. The "waiting for the 2FA code"
      // and refresh tokens never do, and the two limited tokens open only what they are for.
      if (decoded.pendingMFA || decoded.user?.type === 'refresh') {
        throw APIError.unauthorized('Authentication required - please login');
      }
      const url = (req.originalUrl || '').split('?')[0];
      const allowed = paths => paths.some(p => url.endsWith(p));
      // A wall display signed in by its link (routes/displayLinks.js) only reads
      if (decoded.display && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !allowed(['/auth/logout'])) {
        throw APIError.forbidden('A wall display only reads');
      }
      // What the app reads before it can show any page, the Profile among them, and the way out
      const PROFILE = ['/auth/me', '/auth/logout', ...(['GET', 'HEAD'].includes(req.method) ? ['/plant-settings'] : [])];
      if (decoded.twoFactorSetupRequired && !allowed(['/auth/setup-2fa', '/auth/verify-setup-2fa', ...PROFILE])) {
        throw APIError.forbidden('Set up two-factor authentication to continue.');
      }
      if (decoded.passwordChangeRequired && !allowed(['/auth/change-password', ...PROFILE])) {
        throw APIError.forbidden('Password has expired. Please change your password to continue.');
      }

      // The person, read now, with their roles
      const found = await signedInAs(userId);
      const user = found?.user;

      if (!user || user.deletedAt) {
        throw APIError.unauthorized('User account not found or inactive');
      }
      // An account past its last day, or a person on record who never signs in: nothing lets them in
      if (user.noSignIn || user.hasEnded()) {
        throw APIError.unauthorized('This account ended');
      }

      // A token issued before the password last changed no longer works: a copied token
      // can't outlive a password change. Token times are in whole
      // seconds, so allow one.
      if (user.passwordChangedAt && decoded.iat
        && decoded.iat * 1000 + 1000 < new Date(user.passwordChangedAt).getTime()) {
        throw APIError.unauthorized('Your password was changed. Please sign in again.');
      }

      // (A locked account is not refused here: too many wrong passwords stop new sign-ins,
      // not the work of someone already signed in. Anyone can type a wrong PIN for a name.)

      // A new password is due: only choosing one goes through. Not for the two limited tokens,
      // held to their own routes above, or setting up two-factor would be refused here; nor for
      // a wall display signed in by its link, which has no keyboard to change one with
      const limited = decoded.twoFactorSetupRequired || decoded.passwordChangeRequired;
      req.onlySetsUpTwoFactor = decoded.twoFactorSetupRequired === true;
      if (user.needsNewPassword() && !limited && !decoded.display && !allowed(['/auth/change-password', ...PROFILE])) {
        throw APIError.forbidden('Password has expired. Please change your password to continue.');
      }

      // Check idle session timeout — skip for display/kiosk accounts (shop floor)
      // How long is the plant's rule (config/rules.js: idleMinutes)
      const SESSION_IDLE_TIMEOUT_MS = (await require('../services/ruleService').get('idleMinutes')) * 60 * 1000;
      if (SESSION_IDLE_TIMEOUT_MS > 0 && !user.isDisplayAccount) {
        try {
          const lastSession = await UserActivitySession.findOne({
            userId: user._id,
            status: { $in: ['active', 'idle'] }
          }).sort({ lastHeartbeat: -1 }).lean();

          if (lastSession && lastSession.lastHeartbeat) {
            const idleTime = Date.now() - new Date(lastSession.lastHeartbeat).getTime();
            if (idleTime > SESSION_IDLE_TIMEOUT_MS) {
              throw APIError.unauthorized('Session expired due to inactivity. Please log in again.');
            }
          }
        } catch (idleErr) {
          // Only rethrow if it's our own APIError (not a DB query issue)
          if (idleErr.status === 401) throw idleErr; // APIError keeps its code in status
          logger.debug('Idle timeout check skipped', { error: idleErr.message });
        }
      }

      const userPermissions = found.permissions;
      req.user = requestUser(found);

      if (requiredPermissions && requiredPermissions.length > 0) {
        // SUPER_ADMIN bypasses all permission checks
        const isSuperAdmin = userPermissions.includes('SUPER_ADMIN');
        const holds = permission => userPermissions.includes(permission.toUpperCase());
        const hasAccess = isSuperAdmin || (any ? requiredPermissions.some(holds) : requiredPermissions.every(holds));

        // Log SUPER_ADMIN permission bypasses for compliance
        if (isSuperAdmin && hasAccess) {
          logger.warn('SUPER_ADMIN permission bypass', {
            userId: req.user.id,
            userName: req.user.name,
            url: req.url,
            method: req.method,
            requiredPermissions
          });
        }

        if (!hasAccess) {
          logger.warn('Insufficient permissions', {
            userId: req.user.id,
            required: requiredPermissions,
            userPermissions: userPermissions,
            url: req.url,
            method: req.method,
            // DEBUG: Add detailed role information
            userRole: found.dynamicRole?.key || 'no_role'
          });
          emitSecurityEvent(req, {
            eventType: 'PERMISSION_ESCALATION_ATTEMPT',
            severity: 'warning',
            description: `User ${req.user.name} attempted access requiring [${requiredPermissions.join(', ')}]`,
            details: { required: requiredPermissions, userPermissions: userPermissions.length }
          });
          throw APIError.forbidden('Insufficient permissions');
        }
      }

      logger.debug('Authentication successful', {
        userId: req.user.id,
        role: req.user.role,
        permissionCount: req.user.permissions.length
      });

      next();
    } catch (error) {
      logger.error('Authentication middleware error', {
        url: req.url,
        method: req.method,
        error: error.message,
        isApiError: error.isApiError
      });
      
      if (error.isApiError) {
        throw error;
      } else {
        throw APIError.unauthorized('Authentication failed');
      }
    }
  });
};

// Helper function to check if user has specific permission
const hasPermission = async (userId, permissionKey) => {
  try {
    const found = await signedInAs(userId);
    return Boolean(found) && requestUser(found).hasPermission(permissionKey);
  } catch (error) {
    logger.error('Permission check failed', { userId, permissionKey, error: error.message });
    return false;
  }
};

// OPTIONAL AUTH MIDDLEWARE - Attaches user if authenticated, but doesn't require it
const optionalAuth = catchAsync(async (req, res, next) => {
  try {
    const token = extractToken(req);
    
    if (!token) {
      // No token, continue without user
      req.user = null;
      return next();
    }

    // Verify token
    const decoded = await verifyToken(token);
    
    const userId = signInUserId(decoded);
    if (!userId) {
      req.user = null;
      return next();
    }

    // The person, read now: someone who could not sign in now is nobody here
    const found = await signedInAs(userId);
    req.user = found?.user.mayStillEnter(decoded.iat) ? requestUser(found) : null;

    next();
  } catch (error) {
    // On any error, continue without user
    logger.debug('Optional auth failed, continuing without user', { error: error.message });
    req.user = null;
    next();
  }
});

/**
 * Separation of duties middleware.
 * Prevents users from modifying their own roles, permissions, or critical account settings.
 * @param {string} paramName - The request param that contains the target user/entity ID
 */
const separationOfDuties = (paramName = 'userId') => {
  return catchAsync(async (req, res, next) => {
    const targetId = req.params[paramName] || req.body[paramName];
    if (targetId && targetId === req.user?.id) {
      throw APIError.forbidden('Separation of duties: you cannot modify your own role or permission assignments.');
    }
    next();
  });
};

/** Requires at least one of the listed permissions (e.g. view OR manage). */
const authAny = requiredPermissions => auth(requiredPermissions, { any: true });

module.exports = {
  auth,
  authAny,
  optionalAuth,
  hasPermission,
  extractToken,
  signInUserId,
  signedInAs,
  clearPermissionCache,
  separationOfDuties
};