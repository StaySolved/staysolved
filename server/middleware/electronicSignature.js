// middleware/electronicSignature.js - Electronic signature middleware
// Re-authenticates the user for critical operations (user termination, admin password reset, role permission changes)

const totp = require('../utils/totp'); // two-factor codes (RFC 6238)
const User = require('../models/User');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog, auditLogOrRefuse } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');

/**
 * Core verification logic (shared by middleware and inline callers).
 * Verifies password + optional TOTP and creates audit entries.
 *
 * @param {object} req - Express request (must have req.user set by auth middleware)
 * @param {string} operationDescription
 * @throws {APIError} on failure
 */
async function verifyElectronicSignature(req, operationDescription = 'critical operation') {
  const { signature_password, signature_totp, signature_reason } = req.body;
  // What was signed: the request itself, so the entry leads to the record it changed
  // (the entry's entity is the person who signed)
  const signed = { method: req.method, path: (req.originalUrl || '').split('?')[0] };

  if (!signature_password) {
    throw APIError.validation('Electronic signature required: please provide your password to confirm this action.');
  }

  const user = await User.findById(req.user.id)
    .select('+password +twoFactorEnabled +twoFactorSecret');

  if (!user) {
    throw APIError.unauthorized('User not found');
  }

  // Verify password
  const isPasswordValid = await user.comparePassword(signature_password);
  if (!isPasswordValid) {
    logger.warn('Electronic signature failed: incorrect password', {
      userId: req.user.id, operation: operationDescription, ip: req.ip
    });
    auditLog(req, {
      action: 'SIGNATURE_FAILED',
      category: 'compliance',
      entityType: 'ElectronicSignature',
      entityId: req.user.id,
      entityName: req.user.name,
      after: { operation: operationDescription, signed, reason: 'incorrect_password' }
    });
    emitSecurityEvent(req, {
      eventType: 'FAILED_ELECTRONIC_SIGNATURE',
      severity: 'warning',
      description: `Electronic signature failed (incorrect password) for: ${operationDescription}`,
      details: { operation: operationDescription, reason: 'incorrect_password' }
    });
    throw APIError.forbidden('Electronic signature failed: incorrect password.');
  }

  // If 2FA is enabled, require TOTP verification
  if (user.twoFactorEnabled) {
    if (!signature_totp) {
      throw APIError.validation('Two-factor verification code is required for this action.');
    }
    const isValid = totp.verify({ secret: user.twoFactorSecret, token: signature_totp, window: 1 });
    if (!isValid) {
      logger.warn('Electronic signature failed: invalid TOTP', {
        userId: req.user.id, operation: operationDescription, ip: req.ip
      });
      auditLog(req, {
        action: 'SIGNATURE_FAILED',
        category: 'compliance',
        entityType: 'ElectronicSignature',
        entityId: req.user.id,
        entityName: req.user.name,
        after: { operation: operationDescription, signed, reason: 'invalid_totp' }
      });
      emitSecurityEvent(req, {
        eventType: 'FAILED_ELECTRONIC_SIGNATURE',
        severity: 'warning',
        description: `Electronic signature failed (invalid TOTP) for: ${operationDescription}`,
        details: { operation: operationDescription, reason: 'invalid_totp' }
      });
      throw APIError.forbidden('Electronic signature failed: invalid verification code.');
    }
  }

  // Signature verified: attach metadata to request
  req.electronicSignature = {
    signedBy: req.user.id,
    signedByName: req.user.name,
    signedByEmail: req.user.email,
    signedAt: new Date(),
    operation: operationDescription,
    signed,
    reason: signature_reason || null,
    twoFactorVerified: !!user.twoFactorEnabled,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  };

  logger.info('Electronic signature verified', {
    userId: req.user.id,
    operation: operationDescription,
    twoFactorVerified: !!user.twoFactorEnabled,
    ip: req.ip
  });

  // Written before the signed action, which is refused when it can't be
  await auditLogOrRefuse(req, {
    action: 'SIGNATURE_VERIFIED',
    category: 'compliance',
    entityType: 'ElectronicSignature',
    entityId: req.user.id,
    entityName: req.user.name,
    after: {
      operation: operationDescription,
      signed,
      reason: signature_reason || null,
      twoFactorVerified: !!user.twoFactorEnabled
    }
  });
}

/**
 * Express middleware wrapper: requires an electronic signature (always, unless a rule of
 * the plant's is named and says this is not signed).
 * For conditional verification (e.g. only when permissions change),
 * call verifyElectronicSignature() directly inside the route handler.
 */
/**
 * @param {string} operationDescription
 * @param {object} [options]
 * @param {string} [options.rule] - one of the plant's rules (config/rules.js) that says
 *   whether this is signed at all; where the plant said no, the request goes on unsigned
 */
const requireElectronicSignature = (operationDescription = 'critical operation', { rule } = {}) => {
  return catchAsync(async (req, res, next) => {
    if (rule && !(await require('../services/ruleService').get(rule))) return next();
    await verifyElectronicSignature(req, operationDescription);
    return next();
  });
};

module.exports = { requireElectronicSignature, verifyElectronicSignature };
