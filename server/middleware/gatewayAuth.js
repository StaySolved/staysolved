// server/middleware/gatewayAuth.js
// Authentication middleware for PLC Gateway Service communication

const crypto = require('crypto');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const PLCGateway = require('../models/PLCGateway');
const { auth } = require('./auth');

/**
 * Gateway Authentication Middleware
 * Authenticates requests from Gateway Service using X-Gateway-ID and X-Gateway-Token headers
 * 
 * Usage in routes:
 *   router.post('/endpoint', gatewayAuth, async (req, res) => {
 *     // req.gateway contains the authenticated gateway document
 *   });
 */
const gatewayAuth = catchAsync(async (req, res, next) => {
  // Extract gateway credentials from headers
  const gatewayId = req.headers['x-gateway-id'];
  const gatewayToken = req.headers['x-gateway-token'];

  // Check for required headers
  if (!gatewayId || !gatewayToken) {
    logger.warn('Gateway auth failed - missing credentials', {
      hasGatewayId: !!gatewayId,
      hasGatewayToken: !!gatewayToken,
      url: req.url,
      method: req.method,
      ip: req.ip
    });
    throw APIError.unauthorized('Gateway authentication required - missing credentials');
  }

  // Find gateway and include auth token (normally excluded by select: false)
  const gateway = await PLCGateway.findById(gatewayId)
    .select('+security.authToken');

  if (!gateway) {
    logger.warn('Gateway auth failed - gateway not found', {
      gatewayId,
      url: req.url,
      ip: req.ip
    });
    throw APIError.notFound('Gateway not found');
  }

  // Verify auth token: compared as hashes in constant time; a token stored before hashing is
  // checked as it is and then stored hashed
  const stored = gateway.security?.authToken || '';
  const presentedHash = `sha256:${crypto.createHash('sha256').update(String(gatewayToken)).digest('hex')}`;
  const legacy = stored && !stored.startsWith('sha256:');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const valid = stored && (legacy ? same(stored, String(gatewayToken)) : same(stored, presentedHash));
  if (valid && legacy) {
    await PLCGateway.updateOne({ _id: gateway._id }, { $set: { 'security.authToken': presentedHash } });
  }
  // A gateway speaks only for itself: its token can't post another gateway's status
  if (valid && req.params?.gatewayId && String(req.params.gatewayId) !== String(gateway._id)) {
    throw APIError.forbidden('A gateway can only report for itself');
  }
  if (!valid) {
    logger.warn('Gateway auth failed - invalid token', {
      gatewayId,
      gatewayName: gateway.name,
      url: req.url,
      ip: req.ip
    });
    throw APIError.unauthorized('Invalid gateway authentication token');
  }

  // A gateway an administrator switched off ("Active" in its window) is refused until it
  // is switched on again. Said only to a caller that holds the gateway's token.
  if (gateway.switchedOffAt) {
    logger.warn('Gateway auth failed - gateway inactive', {
      gatewayId,
      gatewayName: gateway.name,
      url: req.url
    });
    throw APIError.forbidden('Gateway is inactive');
  }

  // Attach gateway to request (without auth token)
  const gatewayObj = gateway.toObject();
  delete gatewayObj.security?.authToken;
  req.gateway = gatewayObj;

  logger.debug('Gateway authenticated successfully', {
    gatewayId: gateway._id,
    gatewayName: gateway.name,
    url: req.url
  });

  next();
});

/**
 * Combined auth middleware - accepts either user auth OR gateway auth
 * Useful for endpoints that can be accessed by both admin users and gateway services
 * 
 * Priority: Gateway auth first (if headers present), then user auth
 * 
 * Usage:
 *   router.post('/endpoint', userOrGatewayAuth(['MANAGE_PLC_CONFIG']), async (req, res) => {
 *     if (req.user) {
 *       // User-authenticated request
 *     } else if (req.gateway) {
 *       // Gateway-authenticated request
 *     }
 *   });
 */
const userOrGatewayAuth = (requiredPermissions = []) => {
  return catchAsync(async (req, res, next) => {
    // Check if gateway auth headers are present
    const gatewayId = req.headers['x-gateway-id'];
    const gatewayToken = req.headers['x-gateway-token'];

    if (gatewayId && gatewayToken) {
      // Try gateway authentication
      try {
        await new Promise((resolve, reject) => {
          gatewayAuth(req, res, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
        // Gateway auth successful
        return next();
      } catch (gatewayError) {
        // A gateway that is known and not allowed (switched off, or speaking for another
        // gateway) is told so: its program's log should say why
        if (gatewayError.status === 403) throw gatewayError;
        // Gateway auth failed, will try user auth
        logger.debug('Gateway auth failed, trying user auth', {
          error: gatewayError.message
        });
      }
    }

    // Fall back to user authentication
    const userAuthMiddleware = auth(requiredPermissions);
    return userAuthMiddleware(req, res, next);
  });
};

module.exports = {
  gatewayAuth,
  userOrGatewayAuth
};
