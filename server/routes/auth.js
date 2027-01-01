// routes/auth.js

const express = require('express');
const router = express.Router();
const { refuseBeyondPerson } = require('../services/reachService');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { validationResult, body } = require('express-validator');
const config = require('../config');
const { APP_NAME } = require('../constants');
const { accessTokenCookie, refreshTokenCookie, getCookieOptions } = require('../config/cookieConfig');
const responsePatterns = require('../utils/responseHelper');
const { loginLimiter, progressiveLoginLimiter, resetLoginAttempts, mfaVerifyLimiter } = require('../utils/rateLimitUtils');
const { validationChains } = require('../utils/validationRules');
const { auth, clearPermissionCache } = require('../middleware/auth');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { endLiveUpdates } = require('../utils/realTimeUpdates');
const { requireElectronicSignature } = require('../middleware/electronicSignature');
const { isDemoMode } = require('../config/demoMode');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const ruleService = require('../services/ruleService');
const { JWT_EXPIRATION, REFRESH_TOKEN_EXPIRATION, JWT_SECRET } = config;
const mongoose = require('mongoose');
const totp = require('../utils/totp'); // two-factor codes (RFC 6238)
const QRCode = require('qrcode');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const UserActivitySession = require('../models/UserActivitySession');

// A sign-in starts a fresh activity session. Without this, a session left open (a browser
// closed without signing out) made the idle check sign the person out again at once, and
// the heartbeat that would have closed it was refused by the same check.
// (activity is a record kept beside the sign-in, so a failure here never refuses one)
const startActivityAfresh = userId => UserActivitySession.endUserSessions(userId)
  .catch(error => logger.warn('Earlier activity sessions not ended at sign-in', { userId, error: error.message }));

const mfaPendingCookie = 'mfa_pending';

/** The two-factor code was given: what waited for it goes, with the options it was set with */
const clearMfaPending = (req, res) => {
  const { maxAge: _maxAge, ...clearOptions } = getCookieOptions('5m', req);
  res.clearCookie(mfaPendingCookie, clearOptions);
};

/**
 * The request as this person's, for the audit entry of a sign-in: nobody is signed in on the
 * request itself yet. It stands on the request instead of copying it, because a copy leaves
 * behind what a request reads through its prototype: its address and its headers.
 */
const asPerson = (req, user, permissions) => Object.assign(Object.create(req), {
  user: { id: user.id, name: user.name, role: user.dynamicRole?.key, permissions }
});

/**
 * Enhanced token signing with proper error handling
 * @param {Object} payload - Token payload
 * @param {String} secret - JWT secret
 * @param {String} expiresIn - Expiration time
 * @returns {Promise<String>} Signed JWT token
 */
const signToken = async (payload, secret = JWT_SECRET, expiresIn = JWT_EXPIRATION) => {
  return new Promise((resolve, reject) => {
    jwt.sign(
      payload,
      secret,
      { 
        expiresIn,
        issuer: 'staysolved-platform',
        audience: 'staysolved-users',
        // Every token is its own: two signed in the same second for one person used to be
        // the same string, so trading one in (or signing one device out) hit the other too
        jwtid: crypto.randomUUID()
      },
      (err, token) => {
        if (err) {
          logger.error('Token signing error', { 
            error: err.message,
            payload: { userId: payload.user?.id }
          });
          reject(APIError.operationFailed('Token generation failed', { operation: 'jwt_signing', originalError: err.message }));
        } else {
          resolve(token);
        }
      }
    );
  });
};

/**
 * Manually calculate user permissions from populated roles
 * This ensures permissions are correctly extracted even with .lean() queries
 * @param {Object} user - User object with populated roles
 * @returns {Array} Array of permission keys in UPPERCASE
 */
const calculateUserPermissions = (user) => {
  const permissions = new Set();
  
  try {
    // Add permissions from primary role
    if (user.dynamicRole && user.dynamicRole.permissions && Array.isArray(user.dynamicRole.permissions)) {
      user.dynamicRole.permissions.forEach(perm => {
        if (perm && !perm.deletedAt && perm.key) {
          permissions.add(perm.key.toUpperCase());
        }
      });
    }

    // Add permissions from additional roles
    if (user.additionalRoles && Array.isArray(user.additionalRoles)) {
      user.additionalRoles.forEach(role => {
        if (role && role.permissions && Array.isArray(role.permissions)) {
          role.permissions.forEach(perm => {
            if (perm && !perm.deletedAt && perm.key) {
              permissions.add(perm.key.toUpperCase());
            }
          });
        }
      });
    }
  } catch (error) {
    logger.error('Error calculating user permissions', {
      userId: user._id || user.id,
      error: error.message,
      stack: error.stack
    });
  }
  
  return Array.from(permissions).sort(); // Sort for consistency
};

/**
 * A full sign-in's two tokens. The renewal one is kept on the person (several at once: the
 * last few may be renewed); the caller saves the person, then sets the cookies. What the
 * person may do is not in them: middleware/auth.js reads it at each request.
 */
const fullSignIn = async (user, refreshExpiration = REFRESH_TOKEN_EXPIRATION) => {
  const [token, refreshToken] = await Promise.all([
    signToken({ user: { id: user.id, email: user.email, role: user.dynamicRole?.key || 'no_role' } }),
    signToken({ user: { id: user.id, type: 'refresh' } }, JWT_SECRET, refreshExpiration)
  ]);
  user.keepRefreshToken(refreshToken);
  return { token, refreshToken };
};

/**
 * The right password (and code) was given, and a new password comes before anything else:
 * answers the sign-in with a token that only chooses one. The person goes with it, for a page
 * that opens the Profile to choose it there.
 */
const askForNewPassword = async (req, res, user) => {
  const limitedToken = await signToken(
    { user: { id: user.id }, passwordChangeRequired: true },
    JWT_SECRET,
    '10m'
  );
  res.cookie(accessTokenCookie, limitedToken, getCookieOptions('10m', req));

  auditLog(asPerson(req, user, []), {
    action: 'PASSWORD_EXPIRED',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    after: {
      passwordExpired: Boolean(user.passwordExpiresAt && user.passwordExpiresAt < new Date()),
      mustChangePassword: !!user.mustChangePassword
    }
  });

  return responsePatterns.success(res, {
    passwordExpired: true,
    mustChangePassword: true,
    user: formatUserResponse(user)
  }, 'Password has expired. Please change your password to continue.');
};

/**
 * Format user object for API response with consistent structure
 * @param {Object} user - User object (plain object or Mongoose document)
 * @returns {Object} Formatted user response
 */
const formatUserResponse = (user) => {
  // Convert to plain object if it's a Mongoose document
  const plainUser = user.toObject ? user.toObject() : user;
  
  // Calculate permissions manually to ensure accuracy
  const permissions = calculateUserPermissions(plainUser);
  
  return {
    id: plainUser._id || plainUser.id,
    name: plainUser.name,
    email: plainUser.email,
    badgeNumber: plainUser.badgeNumber,
    requiresTwoFactor: plainUser.requiresTwoFactor === true,
    // Empty = the plant's default language
    language: plainUser.language || '',
    // The areas of the plant's tree this person works in (the board shows them first)
    areas: (plainUser.areas || []).map(String),
    // How this person is told (services/tellService.js): each is on until they say no
    tell: { app: plainUser.tell?.app !== false, email: plainUser.tell?.email !== false },
    
    // Role information - FIXED: Return object instead of string
    primaryRole: plainUser.dynamicRole ? {
      id: plainUser.dynamicRole._id,
      name: plainUser.dynamicRole.name,
      key: plainUser.dynamicRole.key,
      // Where this role lands when its people sign in ('' for the usual place)
      startPage: plainUser.dynamicRole.startPage || '',
      description: plainUser.dynamicRole.description,
      isActive: !plainUser.dynamicRole.deletedAt
    } : {
      id: null,
      name: 'No Role',
      key: 'no_role',
      description: 'No role assigned',
      isActive: false
    },
    role: plainUser.dynamicRole?.key || 'no_role', // Legacy compatibility
    additionalRoles: plainUser.additionalRoles?.map(r => ({
      id: r._id,
      name: r.name,
      key: r.key,
      description: r.description,
      isActive: !r.deletedAt
    })) || [],

    // Permissions - flat array for easy checking
    permissions: permissions,
    
    // Status fields
    isVerified: Boolean(plainUser.isVerified),
    isActive: !plainUser.deletedAt,
    roleStatus: plainUser.dynamicRole ? 'assigned' : 'unassigned',
    
    // Metadata
    createdAt: plainUser.createdAt,
    updatedAt: plainUser.updatedAt,
    lastLoginAt: plainUser.lastLoginAt,
    loginCount: plainUser.loginCount || 0,
    // None when a new password is due: the client then opens the Profile at its form. (Never
    // for a wall display, which has no keyboard: middleware/auth.js lets its link go on)
    passwordChangedAt: user.needsNewPassword?.() && !plainUser.isDisplayAccount ? null : plainUser.passwordChangedAt || null,
    twoFactorEnabled: Boolean(plainUser.twoFactorEnabled),
    isDisplayAccount: Boolean(plainUser.isDisplayAccount),
    // The first-use tour is offered once (PUT /api/users/me/tour)
    tourSeen: Boolean(plainUser.tourSeenAt)
  };
};

/**
 * Security headers middleware
 */
const securityHeaders = (req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-XSS-Protection': '1; mode=block',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  next();
};

router.use(securityHeaders);

// Login metrics for monitoring
const loginMetrics = {
  attempts: 0,
  failures: 0,
  locks: 0,
  successRate: () => {
    return loginMetrics.attempts === 0 ? 0 : 
      ((loginMetrics.attempts - loginMetrics.failures) / loginMetrics.attempts) * 100;
  },
  reset: () => {
    loginMetrics.attempts = 0;
    loginMetrics.failures = 0;
    loginMetrics.locks = 0;
  }
};

/**
 * POST /register
 * Create new user account (admin only)
 */
router.post('/register', [
  auth(['MANAGE_USERS']),
  ...validationChains.createUser
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validationWithGuidance(
        'Please fix the highlighted fields',
        errors.array(),
        ['Check all required fields', 'Ensure email format is correct', 'Password must meet requirements']
      );
    }

    let { name, email, password } = req.body;
    // A person on record who never signs in: no email, badge number or password
    const noSignIn = req.body.noSignIn === true;
    const badgeNumber = noSignIn ? '' : String(req.body.badgeNumber || '').trim().toLowerCase();
    // The person's language, e.g. "es"; none = the plant's default
    const { language } = req.body;
    email = badgeNumber || noSignIn ? undefined : email.toLowerCase().trim();
    name = name.trim();

    // Check for existing user
    const existingUser = noSignIn ? null : await User.findOne(badgeNumber ? { badgeNumber } : { email }).session(session);
    if (existingUser) {
      throw APIError.userExists(badgeNumber ? `Badge number ${badgeNumber} is already in use` : `User with email ${email} already exists`);
    }

    // Create user without role assignment (roles assigned via RBAC interface)
    // Their crew, or their usual shift (the rules refuse both at once)
    const crew = await require('../services/crewService').idFrom(req.body.crew);
    const user = new User({
      name,
      ...(noSignIn ? { noSignIn: true } : { ...(badgeNumber ? { badgeNumber } : { email }), password }),
      ...(req.body.endsOn && { endsOn: req.body.endsOn }),
      ...(language && { language }),
      ...(crew ? { crew } : req.body.shift && { shift: req.body.shift }),
      // Their trades, and the areas and lines they work in
      ...(await require('../services/peopleService').placeFrom(req.body)),
      ...(await require('../services/peopleService').reportingFrom(req.body)),
      // The plant's own fields on the person form, and the form's fields it made needed
      answers: await require('../services/formService').onSave('person', req.body, { by: req.user.id }),
      isVerified: true // Admin-created accounts are automatically verified
    });

    await user.save({ session });
    await session.commitTransaction();

    logger.info('User registered successfully', {
      adminId: req.user.id,
      adminEmail: req.user.email,
      createdUserId: user._id,
      createdUserEmail: email,
      createdUserName: name
    });

    // Return user object without sensitive data
    const userResponse = {
      id: user._id,
      name: user.name,
      email: user.email,
      badgeNumber: user.badgeNumber,
      noSignIn: user.noSignIn === true,
      endsOn: user.endsOn || null,
      isVerified: user.isVerified,
      isActive: !user.deletedAt,
      roleStatus: 'unassigned',
      primaryRole: 'No Role',
      role: 'no_role',
      additionalRoles: [],
      permissions: [],
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      loginCount: 0
    };

    responsePatterns.created(res, {
      user: userResponse,
      message: 'User created successfully. Please assign a role via the RBAC interface.'
    }, 'User created successfully - role assignment required');

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
}));

/**
 * POST /login
 * Authenticate user and return JWT tokens
 */
router.post('/login', [
  loginLimiter,
  progressiveLoginLimiter,
  ...validationChains.loginUser
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  const startTime = Date.now();

  try {
    loginMetrics.attempts++;

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      loginMetrics.failures++;
      throw APIError.validationWithGuidance(
        'Please check your login information',
        errors.array(),
        ['Ensure email is valid', 'Password is required']
      );
    }

    const { email, password, rememberMe = true } = req.body;
    const lowercaseEmail = email.toLowerCase().trim();

    // Find user with populated roles and permissions
    // By email, or by badge or employee number (for people without an email)
    const user = await User.findOne({ $or: [{ email: lowercaseEmail }, { badgeNumber: lowercaseEmail }] })
      .select('+password +loginAttempts +lockUntil +refreshToken')
      .populate({
        path: 'dynamicRole',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name description category deletedAt'
        },
        select: 'name key description startPage deletedAt requiresTwoFactor'
      })
      .populate({
        path: 'additionalRoles',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name description category deletedAt'
        },
        select: 'name key description startPage deletedAt requiresTwoFactor'
      })
      .session(session);

    if (!user) {
      loginMetrics.failures++;
      // Log failed attempt for security monitoring
      logger.warn('Login attempt with non-existent email', {
        email: lowercaseEmail,
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });
      emitSecurityEvent(req, {
        eventType: 'FAILED_LOGIN',
        severity: 'warning',
        description: `Login attempt with non-existent email: ${lowercaseEmail}`,
        details: { email: lowercaseEmail, reason: 'user_not_found' }
      });
      throw APIError.invalidCredentials();
    }

    // A locked account is refused whatever the password, so the lock really stops guessing
    // (before, the right password opened it early, and guessing went on during the lock)
    if (user.lockUntil && user.lockUntil > new Date()) {
      loginMetrics.failures++;
      loginMetrics.locks++;
      const timeRemaining = Math.ceil((user.lockUntil - new Date()) / 60000); // minutes
      logger.warn('Login attempt on a locked account', {
        userId: user._id,
        unlockTime: user.lockUntil.toISOString(),
        timeRemaining,
        ip: req.ip
      });
      throw APIError.accountLocked(timeRemaining, true);
    }

    const isPasswordValid = await user.comparePassword(password);

    // A wrong password, before anything about the account is said: whether it is verified,
    // deactivated or has no role is told only to someone who knew the password
    if (!isPasswordValid) {
      loginMetrics.failures++;
      
      // Increment login attempts
      user.loginAttempts = (user.loginAttempts || 0) + 1;
      user.lastLoginAttempt = new Date();
      
      // Lock account after exceeding max failed attempts. Not on the demo: its password is
      // public, and a lockout would shut every visitor out of that role.
      // (how many, and for how long, are the plant's rules: loginMaxAttempts, loginLockMinutes)
      if (user.loginAttempts >= await ruleService.get('loginMaxAttempts') && !isDemoMode()) {
        user.lockUntil = new Date(Date.now() + (await ruleService.get('loginLockMinutes')) * 60 * 1000);
        loginMetrics.locks++;
        
        logger.warn('Account locked due to failed login attempts', {
          userId: user._id,
          email: user.email,
          loginAttempts: user.loginAttempts,
          lockUntil: user.lockUntil,
          ip: req.ip
        });
        emitSecurityEvent(req, {
          eventType: 'ACCOUNT_LOCKED',
          severity: 'critical',
          description: `Account locked after ${user.loginAttempts} failed attempts: ${user.email}`,
          entityType: 'User',
          entityId: user._id,
          entityName: user.name,
          details: { loginAttempts: user.loginAttempts, lockUntil: user.lockUntil }
        });

        await user.save({ session });
        await session.commitTransaction();

        AuditLog.log({
          action: 'ACCOUNT_LOCK',
          category: 'auth',
          entityType: 'User',
          entityId: user._id,
          entityName: user.name,
          performedBy: user._id,
          performedByName: user.name,
          performedByRole: user.dynamicRole?.key || null,
          isSuperAdmin: false,
          after: { loginAttempts: user.loginAttempts, lockUntil: user.lockUntil },
          metadata: {
            ip: req.ip,
            userAgent: req.get('user-agent')
          }
        });

        const lockError = APIError.accountLockedFromAttempts(0, true, null, await ruleService.get('loginLockMinutes'));
        return responsePatterns.authError(res, lockError, 'login_user');
      }
      
      await user.save({ session });
      
      logger.warn('Failed login attempt', {
        userId: user._id,
        email: user.email,
        loginAttempts: user.loginAttempts,
        ip: req.ip
      });
      emitSecurityEvent(req, {
        eventType: 'FAILED_LOGIN',
        severity: 'warning',
        description: `Failed login attempt for ${user.email} (attempt ${user.loginAttempts})`,
        entityType: 'User',
        entityId: user._id,
        entityName: user.name,
        details: { loginAttempts: user.loginAttempts, reason: 'invalid_password' }
      });

      // Use AuditLog.log directly since req.user is not set for failed logins
      AuditLog.log({
        action: 'LOGIN_FAILED',
        category: 'auth',
        entityType: 'User',
        entityId: user._id,
        entityName: user.name,
        performedBy: user._id,
        performedByName: user.name,
        performedByRole: user.dynamicRole?.key || null,
        isSuperAdmin: false,
        after: { loginAttempts: user.loginAttempts },
        metadata: {
          ip: req.ip,
          userAgent: req.get('user-agent')
        }
      });

      await session.commitTransaction();
      
      const attemptsRemaining = (await ruleService.get('loginMaxAttempts')) - user.loginAttempts;
      const credentialsError = APIError.invalidCredentialsWithAttempts(
        attemptsRemaining,
        user.loginAttempts >= 2,
        attemptsRemaining <= 2 ? attemptsRemaining : null
      );
      
      return responsePatterns.authError(res, credentialsError, 'login_user');
    }

    // Check account status
    if (!user.isVerified) {
      loginMetrics.failures++;
      throw APIError.accountNotVerified(true);
    }

    // An account past its last day
    if (user.hasEnded()) {
      loginMetrics.failures++;
      logger.warn('Login attempt on an account past its end date', { userId: user._id, endsOn: user.endsOn, ip: req.ip });
      throw APIError.forbidden('This account ended. Ask an administrator if you still need it.');
    }

    if (user.deletedAt) {
      loginMetrics.failures++;
      logger.warn('Login attempt on deactivated account', {
        userId: user._id,
        email: user.email,
        ip: req.ip
      });
      emitSecurityEvent(req, {
        eventType: 'FAILED_LOGIN',
        severity: 'warning',
        description: `Login attempt on deactivated account: ${user.email}`,
        entityType: 'User',
        entityId: user._id,
        entityName: user.name,
        details: { reason: 'account_deactivated' }
      });
      throw APIError.accountDeactivated(true);
    }

    // Check if user has a role assigned
    if (!user.dynamicRole) {
      loginMetrics.failures++;
      logger.warn('Login attempt by user without assigned role', {
        userId: user._id,
        email: user.email,
        ip: req.ip
      });
      throw APIError.noRoleAssigned(user.email, true);
    }

    // Successful login - reset security fields
    user.loginAttempts = 0;
    user.lockUntil = null;
    user.lastLoginAttempt = null;
    user.lastLoginAt = new Date();
    user.loginCount = (user.loginCount || 0) + 1;

    // 2FA check — if enabled, issue a short-lived MFA pending token instead of full auth tokens
    if (user.twoFactorEnabled) {
      await user.save({ session });
      await session.commitTransaction();
      await resetLoginAttempts(lowercaseEmail);

      const mfaToken = await signToken(
        { pendingMFA: true, user: { id: user.id } },
        JWT_SECRET,
        '5m'
      );

      res.cookie(mfaPendingCookie, mfaToken, getCookieOptions('5m', req));

      logger.info('2FA verification required', {
        userId: user.id,
        email: user.email,
        ip: req.ip
      });

      return responsePatterns.success(res, {
        mfaRequired: true
      }, 'Two-factor authentication required');
    }

    // 2FA enforcement per role — if role requires 2FA but user hasn't set it up, force setup
    // Required for the person, or by any of their roles (an admin's choice)
    const roleRequires2FA = user.requiresTwoFactor || user.dynamicRole?.requiresTwoFactor ||
      (user.additionalRoles || []).some(r => r.requiresTwoFactor);
    if (roleRequires2FA && !user.twoFactorEnabled) {
      await user.save({ session });
      await session.commitTransaction();
      await resetLoginAttempts(lowercaseEmail);

      // Issue a limited token that only allows 2FA setup
      const limitedToken = await signToken(
        { user: { id: user.id }, twoFactorSetupRequired: true },
        JWT_SECRET,
        '10m'
      );
      res.cookie(accessTokenCookie, limitedToken, getCookieOptions('10m', req));

      logger.info('2FA setup required by role', {
        userId: user.id,
        email: user.email,
        role: user.dynamicRole?.key,
        ip: req.ip
      });

      // Include user data so the client can set auth state before redirecting to profile
      const userResponse = formatUserResponse(user);

      return responsePatterns.success(res, {
        twoFactorSetupRequired: true,
        user: userResponse
      }, 'Your role requires two-factor authentication. Please set up 2FA to continue.');
    }

    // Check if password has expired or must be changed
    if (user.needsNewPassword()) {
      await user.save({ session });
      await session.commitTransaction();
      await resetLoginAttempts(lowercaseEmail);
      return await askForNewPassword(req, res, user);
    }

    // Generate tokens — permissions are resolved per-request by auth middleware
    // (signedInAs, its roles kept 30 s), so the JWT only carries identity claims.
    // This keeps the token small and avoids oversized Set-Cookie headers.
    const refreshExpiration = rememberMe ? REFRESH_TOKEN_EXPIRATION : '1d';
    const { token, refreshToken } = await fullSignIn(user, refreshExpiration);
    await user.save({ session });
    await session.commitTransaction();
    await startActivityAfresh(user._id);

    // Reset rate limiting for successful login
    await resetLoginAttempts(lowercaseEmail);

    // Calculate permissions for logging and audit
    const permissions = calculateUserPermissions(user.toObject ? user.toObject() : user);

    const processingTime = Date.now() - startTime;

    logger.info('User logged in successfully', {
      userId: user.id,
      email: user.email,
      role: user.dynamicRole?.key || 'no_role',
      roleName: user.dynamicRole?.name,
      loginCount: user.loginCount,
      permissionCount: permissions.length,
      processingTimeMs: processingTime,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      successRate: loginMetrics.successRate()
    });

    // Audit log for successful login (use manual construction since req.user isn't set yet)
    auditLog(asPerson(req, user, permissions), {
      action: 'LOGIN',
      category: 'auth',
      entityType: 'User',
      entityId: user._id,
      entityName: user.name,
      after: { loginCount: user.loginCount, role: user.dynamicRole?.key }
    });

    // Format user response with calculated permissions
    const userResponse = formatUserResponse(user);

    // Set cookies for token-based authentication
    res.cookie(accessTokenCookie, token, getCookieOptions(JWT_EXPIRATION, req));
    res.cookie(refreshTokenCookie, refreshToken, getCookieOptions(refreshExpiration, req));

    responsePatterns.success(res, {
      user: userResponse
    }, 'Login successful');

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    logger.error('Login error', {
      email: req.body.email,
      error: error.message,
      processingTimeMs: Date.now() - startTime,
      ip: req.ip
    });
    throw error;
  } finally {
    session.endSession();
  }
}));

// ========== TWO-FACTOR AUTHENTICATION ROUTES ==========

/**
 * POST /verify-2fa
 * Verify TOTP code after successful password authentication
 * Uses the mfa_pending cookie (not access token) for session continuity
 */
router.post('/verify-2fa', [
  mfaVerifyLimiter,
  body('code').notEmpty().withMessage('Verification code is required')
    .isLength({ min: 6, max: 8 }).withMessage('Code must be 6-8 characters'),
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validation('Please enter a valid verification code');
    }

    // Extract MFA pending token from cookie
    const mfaToken = req.cookies?.[mfaPendingCookie];
    if (!mfaToken) {
      throw APIError.unauthorized('MFA session expired. Please login again.');
    }

    // Verify the MFA pending token
    let decoded;
    try {
      decoded = jwt.verify(mfaToken, JWT_SECRET);
    } catch (err) {
      throw APIError.unauthorized('MFA session expired or invalid. Please login again.');
    }

    if (!decoded.pendingMFA || !decoded.user?.id) {
      throw APIError.unauthorized('Invalid MFA session. Please login again.');
    }

    const { code } = req.body;

    // Find user with 2FA secret, backup codes, and role data
    const user = await User.findById(decoded.user.id)
      .select('+twoFactorSecret +twoFactorBackupCodes +refreshToken')
      .populate({
        path: 'dynamicRole',
        match: { deletedAt: null },
        populate: { path: 'permissions', select: 'key name description category deletedAt' },
        select: 'name key description startPage deletedAt'
      })
      .populate({
        path: 'additionalRoles',
        match: { deletedAt: null },
        populate: { path: 'permissions', select: 'key name description category deletedAt' },
        select: 'name key description startPage deletedAt'
      })
      .session(session);

    if (!user || !user.twoFactorEnabled) {
      throw APIError.unauthorized('User not found or 2FA not enabled');
    }
    // The account ended, or its password was reset, since the password was typed
    if (!user.mayStillEnter(decoded.iat)) {
      throw APIError.unauthorized('MFA session expired or invalid. Please login again.');
    }

    // Try TOTP verification first
    let isValid = totp.verify({ secret: user.twoFactorSecret, token: code, window: 1 });

    // If TOTP fails, try backup codes
    let usedBackupCode = false;
    if (!isValid && user.twoFactorBackupCodes?.length > 0) {
      for (let i = 0; i < user.twoFactorBackupCodes.length; i++) {
        const match = await bcrypt.compare(code, user.twoFactorBackupCodes[i]);
        if (match) {
          isValid = true;
          usedBackupCode = true;
          user.twoFactorBackupCodes.splice(i, 1);
          break;
        }
      }
    }

    if (!isValid) {
      await session.abortTransaction();
      throw APIError.unauthorized('Invalid verification code');
    }

    if (user.needsNewPassword()) {
      // (a backup code just used stays used)
      await user.save({ session });
      await session.commitTransaction();
      clearMfaPending(req, res);
      return await askForNewPassword(req, res, user);
    }

    const { token, refreshToken } = await fullSignIn(user);
    await user.save({ session });
    await session.commitTransaction();
    await startActivityAfresh(user._id);

    clearMfaPending(req, res);
    res.cookie(accessTokenCookie, token, getCookieOptions(JWT_EXPIRATION, req));
    res.cookie(refreshTokenCookie, refreshToken, getCookieOptions(REFRESH_TOKEN_EXPIRATION, req));

    const userResponse = formatUserResponse(user);

    auditLog(asPerson(req, user, userResponse.permissions), {
      action: 'LOGIN',
      category: 'auth',
      entityType: 'User',
      entityId: user._id,
      entityName: user.name,
      after: { loginCount: user.loginCount, role: user.dynamicRole?.key, twoFactor: true }
    });

    logger.info('2FA verification successful', {
      userId: user.id,
      email: user.email,
      usedBackupCode,
      remainingBackupCodes: user.twoFactorBackupCodes?.length || 0,
      ip: req.ip
    });

    responsePatterns.success(res, {
      user: userResponse,
      ...(usedBackupCode && {
        backupCodeWarning: `Backup code used. ${user.twoFactorBackupCodes?.length || 0} remaining.`
      })
    }, 'Login successful');

  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}));

/**
 * POST /setup-2fa
 * Generate TOTP secret and QR code for initial 2FA setup
 */
router.post('/setup-2fa', auth(), catchAsync(async (req, res) => {
  const user = await User.findById(req.user.id).select('+twoFactorSecret');
  if (!user) throw APIError.unauthorized('User not found');

  if (user.twoFactorEnabled) {
    throw APIError.validation('Two-factor authentication is already enabled. Disable it first to reconfigure.');
  }

  // Generate TOTP secret
  const secret = totp.generateSecret({ label: `${APP_NAME}:${user.email}`, issuer: APP_NAME });

  // Store secret (not enabled yet — enabled on verify-setup-2fa)
  user.twoFactorSecret = secret.base32;
  await user.save();

  // Generate QR code as base64 data URL
  const qrDataUrl = await QRCode.toDataURL(secret.otpauthUrl);

  logger.info('2FA setup initiated', { userId: user.id, ip: req.ip });

  responsePatterns.success(res, {
    qrCode: qrDataUrl,
    manualEntryKey: secret.base32
  }, 'Scan the QR code with your authenticator app');
}));

/**
 * POST /verify-setup-2fa
 * Verify TOTP code to confirm setup, then enable 2FA and generate backup codes
 */
router.post('/verify-setup-2fa', auth(), [
  body('code').notEmpty().withMessage('Verification code is required')
    .isLength({ min: 6, max: 6 }).withMessage('Code must be exactly 6 digits')
    .isNumeric().withMessage('Code must be numeric'),
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Please enter the 6-digit code from your authenticator app');
  }

  const user = await User.findById(req.user.id).select('+twoFactorSecret +twoFactorBackupCodes')
    .populate({ path: 'dynamicRole', select: 'key' });
  if (!user) throw APIError.unauthorized('User not found');

  if (user.twoFactorEnabled) {
    throw APIError.validation('Two-factor authentication is already enabled.');
  }

  if (!user.twoFactorSecret) {
    throw APIError.validation('No 2FA setup in progress. Please start setup first.');
  }

  const { code } = req.body;

  const isValid = totp.verify({ secret: user.twoFactorSecret, token: code, window: 1 });

  if (!isValid) {
    throw APIError.validation('Invalid verification code. Please try again with the current code from your authenticator app.');
  }

  // Generate 10 backup codes
  const rawBackupCodes = [];
  const hashedBackupCodes = [];
  for (let i = 0; i < 10; i++) {
    const rawCode = crypto.randomBytes(4).toString('hex');
    rawBackupCodes.push(rawCode);
    hashedBackupCodes.push(await bcrypt.hash(rawCode, 12));
  }

  // Enable 2FA
  user.twoFactorEnabled = true;
  user.twoFactorBackupCodes = hashedBackupCodes;
  user.twoFactorEnabledAt = new Date();
  // A sign-in that could only set this up becomes a full one: the password and the code were
  // both right. (Someone who still has to choose a new password does that at the next one.)
  const opens = req.onlySetsUpTwoFactor && !user.needsNewPassword() ? await fullSignIn(user) : null;
  await user.save();
  if (opens) {
    await startActivityAfresh(user._id);
    res.cookie(accessTokenCookie, opens.token, getCookieOptions(JWT_EXPIRATION, req));
    res.cookie(refreshTokenCookie, opens.refreshToken, getCookieOptions(REFRESH_TOKEN_EXPIRATION, req));
  }

  logger.info('2FA enabled successfully', { userId: user.id, ip: req.ip });

  auditLog(req, {
    action: 'TWO_FACTOR_ENABLE',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    after: { twoFactorEnabled: true, twoFactorEnabledAt: user.twoFactorEnabledAt }
  });

  emitSecurityEvent(req, {
    eventType: 'TWO_FACTOR_ENABLED',
    severity: 'info',
    description: `Two-factor authentication enabled for ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { twoFactorEnabledAt: user.twoFactorEnabledAt }
  });

  responsePatterns.success(res, {
    backupCodes: rawBackupCodes
  }, 'Two-factor authentication enabled. Save your backup codes securely — they will not be shown again.');
}));

/**
 * POST /disable-2fa
 * Disable 2FA (requires current password for security)
 */
router.post('/disable-2fa', auth(), [
  body('password').notEmpty().withMessage('Current password is required for security'),
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Password is required to disable two-factor authentication');
  }

  const user = await User.findById(req.user.id).select('+password +twoFactorSecret +twoFactorBackupCodes');
  if (!user) throw APIError.unauthorized('User not found');

  if (!user.twoFactorEnabled) {
    throw APIError.validation('Two-factor authentication is not enabled.');
  }

  const isMatch = await user.comparePassword(req.body.password);
  if (!isMatch) {
    throw APIError.validation('Incorrect password');
  }

  user.twoFactorEnabled = false;
  user.twoFactorSecret = undefined;
  user.twoFactorBackupCodes = [];
  user.twoFactorEnabledAt = null;
  await user.save();

  logger.info('2FA disabled', { userId: user.id, ip: req.ip });

  auditLog(req, {
    action: 'TWO_FACTOR_DISABLE',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: { twoFactorEnabled: true },
    after: { twoFactorEnabled: false }
  });

  emitSecurityEvent(req, {
    eventType: 'TWO_FACTOR_DISABLED',
    severity: 'warning',
    description: `Two-factor authentication disabled by user ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { disabledBy: 'self' }
  });

  responsePatterns.success(res, null, 'Two-factor authentication has been disabled');
}));

/**
 * POST /admin-reset-2fa
 * Admin resets a user's 2FA (MANAGE_USERS permission required)
 */
router.post('/admin-reset-2fa', [
  auth(['MANAGE_USERS']),
  body('userId').notEmpty().withMessage('User ID is required').isMongoId().withMessage('Invalid user ID'),
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Please provide a valid user ID');
  }

  const { userId } = req.body;

  if (userId === req.user.id) {
    throw APIError.forbidden('Cannot reset your own 2FA via admin endpoint. Use the Profile page instead.');
  }

  // Nobody resets the account of someone who holds more than they do (services/reachService.js)
  await refuseBeyondPerson(req, userId);
  const user = await User.findById(userId).select('+twoFactorSecret +twoFactorBackupCodes');
  if (!user) throw APIError.unauthorized('User not found');

  if (!user.twoFactorEnabled) {
    return responsePatterns.success(res, {
      userId: user._id,
      email: user.email,
      was2FAEnabled: false
    }, '2FA was not enabled for this user');
  }

  user.twoFactorEnabled = false;
  user.twoFactorSecret = undefined;
  user.twoFactorBackupCodes = [];
  user.twoFactorEnabledAt = null;
  await user.save();

  auditLog(req, {
    action: 'TWO_FACTOR_RESET',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: { twoFactorEnabled: true },
    after: { twoFactorEnabled: false }
  });

  emitSecurityEvent(req, {
    eventType: 'TWO_FACTOR_ADMIN_RESET',
    severity: 'critical',
    description: `Admin ${req.user.name} reset 2FA for user ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { adminId: req.user.id, adminName: req.user.name }
  });

  logger.info('Admin reset 2FA', {
    adminId: req.user.id,
    adminEmail: req.user.email,
    resetUserId: user._id,
    resetUserEmail: user.email,
    ip: req.ip
  });

  responsePatterns.success(res, {
    userId: user._id,
    email: user.email,
    was2FAEnabled: true
  }, `Two-factor authentication reset successfully for ${user.name}`);
}));

/**
 * POST /refresh-token
 * Refresh JWT tokens with updated user data
 */
router.post('/refresh-token', catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  const startTime = Date.now();

  try {
    // Only get refresh token from cookie
    const refreshToken = req.cookies?.[refreshTokenCookie];

    if (!refreshToken) {
      throw APIError.unauthorized('Session expired - please login again');
    }

    // Find user with current refresh token and populate roles
    const user = await User.findByRefreshToken(refreshToken)
      .select('+refreshToken')
      .populate({
        path: 'dynamicRole',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name description category deletedAt'
        }
      })
      .populate({
        path: 'additionalRoles',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name description category deletedAt'
        }
      })
      .session(session);

    if (!user) {
      throw APIError.unauthorized('Invalid refresh token - user not found');
    }
    // An account past its last day is not renewed
    if (user.hasEnded()) {
      throw APIError.unauthorized('This account ended');
    }

    // Verify refresh token
    let tokenError = null;
    let decoded = null;
    try {
      decoded = jwt.verify(refreshToken, JWT_SECRET);
    } catch (error) {
      tokenError = error;
    }

    // Handle token verification failure — remove only the bad token
    if (tokenError) {
      user.dropRefreshToken(refreshToken);
      await user.save({ session });

      logger.warn('Invalid refresh token used', {
        userId: user._id,
        email: user.email,
        tokenError: tokenError.message,
        ip: req.ip
      });

      if (tokenError instanceof jwt.TokenExpiredError) {
        throw APIError.refreshTokenExpired();
      } else if (tokenError instanceof jwt.JsonWebTokenError) {
        throw APIError.invalidRefreshToken('Invalid token format');
      } else {
        throw APIError.invalidRefreshToken('Token verification failed');
      }
    }

    // Verify token belongs to this user
    if (decoded.user.id !== user._id.toString()) {
      user.dropRefreshToken(refreshToken);
      await user.save({ session });
      throw APIError.tokenUserMismatch();
    }

    // Check user status
    if (user.deletedAt) {
      user.dropRefreshToken(refreshToken);
      await user.save({ session });
      throw APIError.accountDeactivated(true);
    }

    // Check if user still has role assigned
    if (!user.dynamicRole) {
      user.dropRefreshToken(refreshToken);
      await user.save({ session });
      throw APIError.noRoleAssigned(user.email, true);
    }

    // Generate new tokens — permissions resolved per-request by auth middleware
    const tokenPayload = {
      user: {
        id: user.id,
        email: user.email,
        role: user.dynamicRole?.key || 'no_role'
      },
      // (a wall display signed in by its link stays read only as it is renewed)
      ...(decoded.display ? { display: true } : {})
    };

    const [newToken, newRefreshToken] = await Promise.all([
      signToken(tokenPayload),
      signToken(
        { 
          user: { 
            id: user.id,
            type: 'refresh'
          },
          ...(decoded.display ? { display: true } : {})
        },
        JWT_SECRET,
        REFRESH_TOKEN_EXPIRATION
      )
    ]);

    // Rotate: remove old token, push new one
    user.dropRefreshToken(refreshToken);
    user.keepRefreshToken(newRefreshToken);
    await user.save({ session });
    await session.commitTransaction();

    const processingTime = Date.now() - startTime;

    logger.info('Token refreshed successfully', {
      userId: user.id,
      email: user.email,
      role: user.dynamicRole?.key || 'no_role',
      processingTimeMs: processingTime,
      ip: req.ip
    });

    // Return updated user data with new tokens
    const userResponse = formatUserResponse(user);

    // Set new cookies
    res.cookie(accessTokenCookie, newToken, getCookieOptions(JWT_EXPIRATION, req));
    res.cookie(refreshTokenCookie, newRefreshToken, getCookieOptions(REFRESH_TOKEN_EXPIRATION, req));

    responsePatterns.success(res, {
      user: userResponse // Include updated user data
    }, 'Token refreshed successfully');

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    logger.error('Token refresh error', {
      error: error.message,
      processingTimeMs: Date.now() - startTime,
      ip: req.ip
    });
    throw error;
  } finally {
    session.endSession();
  }
}));

/**
 * POST /logout
 * Logout user and invalidate refresh token for this session only
 */
router.post('/logout', auth(), catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const user = await User.findById(req.user.id).select('+refreshToken').session(session);
    if (user) {
      const currentToken = req.cookies?.[refreshTokenCookie];
      if (currentToken) user.dropRefreshToken(currentToken);
      await user.save({ session });
    }

    // Clear permission cache for this user
    clearPermissionCache(req.user.id);

    await session.commitTransaction();

    // Clear cookies
    const { maxAge: _maxAge, ...clearOptions } = getCookieOptions('1d', req);
    res.clearCookie(accessTokenCookie, clearOptions);
    res.clearCookie(refreshTokenCookie, clearOptions);

    logger.info('User logged out successfully', {
      userId: req.user.id,
      ip: req.ip
    });

    auditLog(req, {
      action: 'LOGOUT',
      category: 'auth',
      entityType: 'User',
      entityId: req.user.id,
      entityName: req.user.name
    });

    responsePatterns.success(res, null, 'Logged out successfully');

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    logger.error('Logout error', {
      userId: req.user.id,
      error: error.message,
      ip: req.ip
    });
    throw error;
  } finally {
    session.endSession();
  }
}));

/**
 * POST /change-password
 * Change authenticated user's password
 */
router.post('/change-password', auth(), [
  ...validationChains.changePassword
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please check your password requirements',
      errors.array(),
      ['At least 8 characters', 'Include uppercase, lowercase, number, and special character']
    );
  }

  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user.id).select('+password +refreshToken +passwordHistory');
  if (!user) {
    throw APIError.userNotFound();
  }
  // A PIN is reset by an administrator, never by the person
  if (user.badgeNumber && !user.email) {
    throw APIError.forbidden('Ask an administrator to reset your PIN.');
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw APIError.validation('Current password is incorrect');
  }

  const isSame = await user.comparePassword(newPassword);
  if (isSame) {
    throw APIError.validation('New password must be different from current password');
  }

  // Check password history — prevent reuse of recent passwords
  if (user.passwordHistory && user.passwordHistory.length > 0) {
    for (const entry of user.passwordHistory) {
      if (entry.hash) {
        const wasUsed = await bcrypt.compare(newPassword, entry.hash);
        if (wasUsed) {
          throw APIError.validation(`Cannot reuse any of your last ${await ruleService.get('passwordHistoryCount')} passwords. Please choose a new password.`);
        }
      }
    }
  }

  // Update password (auto-hashed by pre-save hook, which also sets passwordChangedAt and passwordExpiresAt)
  user.password = newPassword;

  // Clear all refresh tokens to force re-login on other devices
  user.refreshToken = [];

  await user.save();

  logger.info('Password changed successfully', {
    userId: req.user.id,
    email: user.email,
    ip: req.ip
  });

  auditLog(req, {
    action: 'PASSWORD_CHANGE',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    after: { passwordChangedAt: user.passwordChangedAt }
  });

  emitSecurityEvent(req, {
    eventType: 'PASSWORD_CHANGED',
    severity: 'info',
    description: `Password changed by user ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { changedBy: 'self', passwordChangedAt: user.passwordChangedAt }
  });

  // Sign-ins from before the change stop working (middleware/auth.js); this one carries on
  // with a fresh token
  const [token, refreshToken] = await Promise.all([
    signToken({ user: { id: user.id, email: user.email, role: req.user.role || 'no_role' } }),
    signToken({ user: { id: user.id, type: 'refresh' } }, JWT_SECRET, '1d')
  ]);
  await User.updateOne({ _id: user._id }, { $set: { refreshToken: [User.refreshHash(refreshToken)] } });
  res.cookie(accessTokenCookie, token, getCookieOptions(JWT_EXPIRATION, req));
  res.cookie(refreshTokenCookie, refreshToken, getCookieOptions('1d', req));

  responsePatterns.success(res, {
    passwordChangedAt: user.passwordChangedAt
  }, 'Password changed successfully');
}));

/**
 * POST /display
 * A wall display signs in with its link (routes/displayLinks.js): no password, no keyboard,
 * so it comes back by itself after a power cut. The sign-in only reads (middleware/auth.js).
 * { token }
 */
router.post('/display', loginLimiter, catchAsync(async (req, res) => {
  if (isDemoMode()) throw APIError.forbidden('This is switched off on the demo');
  const refused = () => APIError.unauthorized('This display link does not work. Ask whoever set up the display for a new one.');
  let who;
  try {
    who = await require('../services/connectorService').personForToken(req.body?.token, 'display');
  } catch (error) {
    throw refused();
  }
  const user = await User.findById(who.id).withPermissions();
  if (!user || !user.isDisplayAccount || user.noSignIn || user.hasEnded()) throw refused();
  const [token, refreshToken] = await Promise.all([
    signToken({ user: { id: user.id, email: user.email, role: user.dynamicRole?.key || 'no_role' }, display: true }),
    signToken({ user: { id: user.id, type: 'refresh' }, display: true }, JWT_SECRET, REFRESH_TOKEN_EXPIRATION)
  ]);
  // (several screens can share one display account: keep the newest few sign-ins)
  await User.updateOne({ _id: user._id }, { $push: { refreshToken: { $each: [User.refreshHash(refreshToken)], $slice: -10 } } });
  auditLog(asPerson(req, user, who.permissions), {
    action: 'LOGIN', category: 'auth', entityType: 'User', entityId: user._id, entityName: user.name, after: { by: 'display link' }
  });
  res.cookie(accessTokenCookie, token, getCookieOptions(JWT_EXPIRATION, req));
  res.cookie(refreshTokenCookie, refreshToken, getCookieOptions(REFRESH_TOKEN_EXPIRATION, req));
  responsePatterns.success(res, { user: formatUserResponse(user) }, 'Signed in');
}));

/**
 * POST /admin-reset-password
 * Admin-initiated password reset for a user
 * Every session they have ends at once. Someone with an email chooses a new password at the
 * next sign-in; a PIN stays as the administrator set it, since only an administrator changes one
 */
router.post('/admin-reset-password', [
  auth(['MANAGE_USERS']),
  requireElectronicSignature('admin_password_reset'),
  ...validationChains.adminResetPassword
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please check the password requirements',
      errors.array(),
      ['At least 8 characters', 'Include uppercase, lowercase, number, and special character']
    );
  }

  const { userId, newPassword } = req.body;

  // Prevent admin from resetting their own password through this endpoint
  if (userId === req.user.id) {
    throw APIError.forbidden('Cannot reset your own password via admin endpoint. Use the Change Password form instead.');
  }

  // Nobody resets the account of someone who holds more than they do (services/reachService.js)
  await refuseBeyondPerson(req, userId);
  const user = await User.findById(userId).select('+password +refreshToken');
  // A badge user gets a PIN, an email user a password
  const badgeOnly = Boolean(user && user.badgeNumber && !user.email);
  if (user && badgeOnly !== /^\d{4,8}$/.test(String(newPassword))) {
    throw APIError.validation(badgeOnly ? 'This person signs in with a badge number: give a PIN of 4 to 8 digits' : 'This person signs in with an email: give a password, not a PIN');
  }
  if (!user) {
    throw APIError.userNotFound();
  }

  // Set the new password (auto-hashed by the pre-save hook, which also sets passwordChangedAt:
  // every sign-in from before it stops working, middleware/auth.js)
  user.password = newPassword;

  // Invalidate all existing sessions
  user.refreshToken = [];

  await user.save();

  // The administrator knows this password, so the person chooses their own next. After the
  // save, because its hook clears this when a password changes
  const mustChangePassword = !badgeOnly;
  if (mustChangePassword) await User.updateOne({ _id: user._id }, { $set: { mustChangePassword } });
  endLiveUpdates(user._id);

  logger.info('Admin password reset', {
    adminId: req.user.id,
    adminEmail: req.user.email,
    resetUserId: user._id,
    resetUserEmail: user.email,
    ip: req.ip
  });

  auditLog(req, {
    action: 'PASSWORD_RESET',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    after: { mustChangePassword }
  });

  emitSecurityEvent(req, {
    eventType: 'PASSWORD_ADMIN_RESET',
    severity: 'critical',
    description: `Admin ${req.user.name} reset password for user ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { adminId: req.user.id, adminName: req.user.name, mustChangePassword }
  });

  responsePatterns.success(res, {
    userId: user._id,
    email: user.email
  }, mustChangePassword
    ? `Password reset successfully for ${user.name}. User will be required to change it on next login.`
    : `PIN reset successfully for ${user.name}`);
}));

/**
 * POST /unlock-account
 * Admin override to unlock a locked account
 */
router.post('/unlock-account', [
  auth(['MANAGE_USERS']),
  // (by id: someone who signs in with a badge has no email)
  body('userId').isMongoId().withMessage('The person to unlock is required')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('The person to unlock is required', errors.array());
  }

  const user = await User.findById(req.body.userId);
  if (!user || user.deletedAt) throw APIError.userNotFound('User not found');
  await refuseBeyondPerson(req, user._id);

  // Check if account is actually locked
  if (!user.lockUntil || user.lockUntil <= new Date()) {
    return responsePatterns.success(res, {
      user: {
        email: user.email,
        name: user.name,
        wasLocked: false
      }
    }, 'Account was not locked');
  }

  // Clear lockout fields
  user.loginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAttempt = null;
  await user.save();

  logger.info('Account unlocked by administrator', {
    adminId: req.user.id,
    adminEmail: req.user.email,
    unlockedUserId: user._id,
    unlockedUserEmail: user.email,
    ip: req.ip
  });

  auditLog(req, {
    action: 'ACCOUNT_UNLOCK',
    category: 'auth',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: { locked: true },
    after: { locked: false }
  });

  emitSecurityEvent(req, {
    eventType: 'ACCOUNT_UNLOCKED',
    severity: 'warning',
    description: `Admin ${req.user.name} unlocked account for ${user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { adminId: req.user.id, adminName: req.user.name }
  });

  responsePatterns.success(res, {
    user: {
      email: user.email,
      name: user.name,
      wasLocked: true,
      unlockedBy: req.user.email,
      unlockedAt: new Date()
    }
  }, 'Account unlocked successfully');
}));

/**
 * GET /health
 * Authentication service health check
 */
router.get('/health', (req, res) => {
  responsePatterns.success(res, {
    status: 'operational',
    timestamp: new Date().toISOString(),
    metrics: {
      loginAttempts: loginMetrics.attempts,
      loginFailures: loginMetrics.failures,
      accountLocks: loginMetrics.locks,
      successRate: `${loginMetrics.successRate().toFixed(2)}%`
    },
    features: {
      registration: true,
      authentication: true,
      tokenRefresh: true,
      rbacIntegration: true,
      securityMonitoring: true
    }
  }, 'Authentication service is operational');
});

/**
 * GET /metrics (development only)
 * Get detailed authentication metrics
 */
if (config.NODE_ENV === 'development') {
  router.get('/metrics', auth(['ACCESS_ADMIN_PANEL']), (req, res) => {
    responsePatterns.success(res, {
      loginMetrics,
      resetMetrics: () => {
        loginMetrics.reset();
        return 'Metrics reset successfully';
      }
    }, 'Authentication metrics retrieved');
  });
}

/**
 * GET /me
 * The signed-in person, with their permissions
 */
router.get('/me', auth(), catchAsync(async (req, res) => {
  const user = await User.findById(req.user.id)
    .populate({
      path: 'dynamicRole',
      populate: { 
        path: 'permissions', 
        select: 'key name description category deletedAt'
      }
    })
    .populate({
      path: 'additionalRoles',
      populate: { 
        path: 'permissions', 
        select: 'key name description category deletedAt'
      }
    });

  if (!user) {
    throw APIError.userNotFound();
  }

  const userResponse = formatUserResponse(user);
  
  logger.info('User info retrieved', {
    userId: req.user.id,
    permissionCount: userResponse.permissions.length
  });

  // No "debug" block: the person's permissions are already in user.permissions
  responsePatterns.success(res, { user: userResponse }, 'User information retrieved');
}));

/**
 * POST /clear-permission-cache (development only)
 * Clear permission cache for current user or all users
 */
if (config.NODE_ENV === 'development') {
  router.post('/clear-permission-cache', auth(['ACCESS_ADMIN_PANEL', 'MANAGE_USERS']), catchAsync(async (req, res) => {
    const { userId } = req.body;
    
    clearPermissionCache(userId);
    
    logger.info('Permission cache cleared', {
      clearedBy: req.user.id,
      targetUserId: userId || 'all'
    });
    
    responsePatterns.success(res, {
      clearedFor: userId || 'all_users',
      clearedBy: req.user.email
    }, 'Permission cache cleared successfully');
  }));
}

module.exports = router;