// routes/me.js

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const User = require('../models/User');

// Apply rate limiting
router.use(readOperationsLimiter);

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
    
    // Role information - FIXED: Return object instead of string
    primaryRole: plainUser.dynamicRole ? {
      id: plainUser.dynamicRole._id,
      name: plainUser.dynamicRole.name,
      key: plainUser.dynamicRole.key,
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
    loginCount: plainUser.loginCount || 0
  };
};

/**
 * GET /api/auth/me
 * Retrieve current user information with roles and permissions
 */
router.get('/', auth(), catchAsync(async (req, res) => {
  const startTime = Date.now();
  
  // Set cache headers
  res.setHeader('Cache-Control', 'private, must-revalidate, max-age=300'); // 5 minute cache
  
  try {
    // Fetch user with properly populated roles and permissions
    const user = await User.findById(req.user.id)
      .select('-password -refreshToken -verificationToken -resetPasswordToken')
      .populate({
        path: 'dynamicRole',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'name key description category deletedAt'
        },
        select: 'name key description deletedAt'
      })
      .populate({
        path: 'additionalRoles',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'name key description category deletedAt'
        },
        select: 'name key description deletedAt'
      });
    
    if (!user) {
      throw APIError.userNotFound('User session invalid - user not found');
    }

    // Check if user account is active
    if (user.deletedAt) {
      throw APIError.unauthorized('User account is deactivated');
    }

    // Handle users without assigned roles
    if (!user.dynamicRole) {
      logger.warn('User accessed /me without assigned role', {
        userId: user._id,
        email: user.email,
        requestTime: new Date().toISOString()
      });
      
      return responsePatterns.success(res, {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          isVerified: user.isVerified,
          isActive: !user.deletedAt,
          roleStatus: 'unassigned',
          primaryRole: {
            id: null,
            name: 'No Role',
            key: 'no_role',
            description: 'No role assigned',
            isActive: false
          },
          role: 'no_role',
          additionalRoles: [],
          permissions: [],
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          lastLoginAt: user.lastLoginAt,
          loginCount: user.loginCount || 0
        }
      }, 'User information retrieved - role assignment required');
    }

    // Convert to plain object for ETag and processing
    const plainUser = user.toObject();
    
    // Generate ETag for caching based on user and role data
    const roleIds = [
      plainUser.dynamicRole._id,
      ...(plainUser.additionalRoles?.map(r => r._id) || [])
    ].join(',');
    const permissionHash = plainUser.dynamicRole.permissions?.length || 0;
    const etag = `W/"${plainUser._id}-${plainUser.updatedAt.getTime()}-${roleIds}-${permissionHash}"`;
    res.setHeader('ETag', etag);

    // Check if client has valid cached version
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    // Format user response with calculated permissions
    const userResponse = formatUserResponse(plainUser);

    // Performance and debug logging
    const processingTime = Date.now() - startTime;
    logger.info('User info retrieved successfully', { 
      userId: req.user.id,
      email: plainUser.email,
      primaryRole: plainUser.dynamicRole.key,
      additionalRolesCount: plainUser.additionalRoles?.length || 0,
      totalPermissions: userResponse.permissions.length,
      processingTimeMs: processingTime,
      cacheETag: etag
    });

    responsePatterns.success(res, {
      user: userResponse
    }, 'User information retrieved successfully');

  } catch (error) {
    logger.error('Error retrieving user information', {
      userId: req.user.id,
      error: error.message,
      stack: error.stack,
      processingTimeMs: Date.now() - startTime
    });
    throw error;
  }
}));

/**
 * GET /api/auth/me/permissions
 * Retrieve current user's permissions with detailed breakdown
 */
router.get('/permissions', auth(), catchAsync(async (req, res) => {
  const startTime = Date.now();
  
  try {
    const user = await User.findById(req.user.id)
      .populate({
        path: 'dynamicRole',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name category description'
        }
      })
      .populate({
        path: 'additionalRoles',
        match: { deletedAt: null },
        populate: {
          path: 'permissions',
          select: 'key name category description'
        }
      });

    if (!user) {
      throw APIError.userNotFound('User session invalid');
    }

    if (!user.dynamicRole) {
      return responsePatterns.success(res, {
        permissions: [],
        permissionsByCategory: {},
        roleStatus: 'unassigned',
        summary: {
          totalPermissions: 0,
          categoriesCount: 0,
          primaryRolePermissions: 0,
          additionalRolePermissions: 0
        }
      }, 'No permissions - role not assigned');
    }

    // Calculate permissions manually
    const plainUser = user.toObject();
    const allPermissions = calculateUserPermissions(plainUser);
    
    // Organize permissions by category for easier frontend consumption
    const permissionsByCategory = {};
    const permissionDetails = [];
    
    // Process primary role permissions
    if (plainUser.dynamicRole?.permissions) {
      plainUser.dynamicRole.permissions.forEach(perm => {
        if (!permissionsByCategory[perm.category]) {
          permissionsByCategory[perm.category] = [];
        }
        const permissionDetail = {
          key: perm.key,
          name: perm.name,
          description: perm.description,
          category: perm.category,
          source: 'primary'
        };
        permissionsByCategory[perm.category].push(permissionDetail);
        permissionDetails.push(permissionDetail);
      });
    }

    // Process additional role permissions
    if (plainUser.additionalRoles) {
      plainUser.additionalRoles.forEach(role => {
        if (role.permissions) {
          role.permissions.forEach(perm => {
            if (!permissionsByCategory[perm.category]) {
              permissionsByCategory[perm.category] = [];
            }
            const permissionDetail = {
              key: perm.key,
              name: perm.name,
              description: perm.description,
              category: perm.category,
              source: 'additional'
            };
            permissionsByCategory[perm.category].push(permissionDetail);
            permissionDetails.push(permissionDetail);
          });
        }
      });
    }

    const summary = {
      totalPermissions: allPermissions.length,
      categoriesCount: Object.keys(permissionsByCategory).length,
      primaryRolePermissions: plainUser.dynamicRole?.permissions?.length || 0,
      additionalRolePermissions: plainUser.additionalRoles?.reduce((sum, role) => 
        sum + (role.permissions?.length || 0), 0) || 0
    };

    logger.info('User permissions retrieved', {
      userId: req.user.id,
      ...summary,
      processingTimeMs: Date.now() - startTime
    });

    responsePatterns.success(res, {
      permissions: allPermissions,
      permissionDetails,
      permissionsByCategory,
      roleStatus: 'assigned',
      summary
    }, 'User permissions retrieved successfully');

  } catch (error) {
    logger.error('Error retrieving user permissions', {
      userId: req.user.id,
      error: error.message,
      processingTimeMs: Date.now() - startTime
    });
    throw error;
  }
}));

/**
 * GET /api/auth/me/roles
 * Retrieve current user's role information
 */
router.get('/roles', auth(), catchAsync(async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .populate('dynamicRole', 'name key description deletedAt')
      .populate('additionalRoles', 'name key description deletedAt');

    if (!user) {
      throw APIError.userNotFound('User session invalid');
    }

    const rolesResponse = {
      roleStatus: user.dynamicRole ? 'assigned' : 'unassigned',
      
      primaryRole: user.dynamicRole ? {
        id: user.dynamicRole._id,
        name: user.dynamicRole.name,
        key: user.dynamicRole.key,
        description: user.dynamicRole.description,
        isActive: !user.dynamicRole.deletedAt
      } : null,

      additionalRoles: user.additionalRoles?.filter(role => !role.deletedAt).map(role => ({
        id: role._id,
        name: role.name,
        key: role.key,
        description: role.description,
        isActive: !role.deletedAt
      })) || [],

      summary: {
        totalRoles: (user.dynamicRole ? 1 : 0) + (user.additionalRoles?.filter(r => !r.deletedAt).length || 0),
        hasMultipleRoles: (user.additionalRoles?.filter(r => !r.deletedAt).length || 0) > 0
      }
    };

    logger.info('User roles retrieved', {
      userId: req.user.id,
      ...rolesResponse.summary
    });

    responsePatterns.success(res, rolesResponse, 'User roles retrieved successfully');

  } catch (error) {
    logger.error('Error retrieving user roles', {
      userId: req.user.id,
      error: error.message
    });
    throw error;
  }
}));

module.exports = router;