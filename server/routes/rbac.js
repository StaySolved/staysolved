// routes/rbac.js - PURE DYNAMIC RBAC VERSION (Migration logic removed)
const express = require('express');
const router = express.Router();
const { auth, authAny, clearPermissionCache, separationOfDuties } = require('../middleware/auth');
const { genericLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { verifyElectronicSignature } = require('../middleware/electronicSignature');
const { validationResult } = require('express-validator');
const { check, body, param } = require('express-validator');
const mongoose = require('mongoose');

const User = require('../models/User');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { handleRoleTransition, handleAdditionalRoleAssignment, handleAdditionalRoleRemoval } = require('../services/roleTransitionService');
const { paginateQuery, validatePermissionIds } = require('../utils/queryHelpers');
const { CORE, SWITCH_KEYS, getModule } = require('../modules');
const { isModuleOn } = require('../services/plantSettingsService');
const moduleGrants = require('../services/moduleGrantService');
const roleService = require('../services/roleService');
const { refuseBeyondPerson, refuseBeyondRole, refuseBeyondPermissions } = require('../services/reachService');
const { STARTER_ROLES } = require('../modules');

/** The modules whose permissions a role can use now: the core and every module that is on */
const modulesThatAreOn = async () => {
  const on = await Promise.all(SWITCH_KEYS.map(isModuleOn));
  return [CORE, ...SWITCH_KEYS.filter((key, i) => on[i])];
};

/** Permissions by their keys, for the audit log: a list of database ids tells a reader nothing */
const permissionKeys = async ids => (await Permission.find({ _id: { $in: ids || [] } }).select('key').lean()).map(p => p.key).sort();

/** The roles the asking person holds: nobody changes a role that is their own */
const ownRoleIds = async (req) => {
  const me = await User.findById(req.user.id).select('dynamicRole additionalRoles').lean();
  return me ? [me.dynamicRole, ...(me.additionalRoles || [])].filter(Boolean) : [];
};

// Apply rate limiting
router.use(genericLimiter);

/**
 * A role's start page from a request: a page a module declares, with nothing to fill in
 * (no ":id", no "*"); '' or nothing for the usual place.
 */
function startPageFrom(sent) {
  if (sent === undefined || sent === null || sent === '') return '';
  const page = require('../modules').PAGES.find(one => one.path === sent && !/[:*]/.test(one.path));
  if (!page) throw APIError.validation('Pick the page from the list');
  return page.path;
}

// ============= PERMISSION MANAGEMENT =============

// The permissions a role can be given: those of the core and of the modules that are on.
// A module that is off is not offered (?modules=all lists every one); what a role already
// holds of it stays with the role, and comes back when the module does.
router.get('/permissions', auth(['MANAGE_PERMISSIONS']), catchAsync(async (req, res) => {
  const { category, isActive = 'true', page = 1, limit = 50, modules = 'on' } = req.query;

  const on = await modulesThatAreOn();
  const query = {};
  if (category) query.category = category;
  if (modules !== 'all') query.module = { $in: on };
  if (isActive !== 'all') {
    if (isActive === 'true') {
      query.deletedAt = null;
    } else {
      query.deletedAt = { $ne: null };
    }
  }

  const { items: permissions, pagination } = await paginateQuery(Permission, query, {
    page, limit, sort: { category: 1, name: 1 }
  });

  const categories = await Permission.distinct('category', modules === 'all' ? {} : { module: { $in: on } });

  // Brought by a newer version to a plant already running, and given to no role yet
  const brought = await Permission.find({ addedInVersion: { $ne: null }, module: { $in: on } }).select('key name addedInVersion').lean();
  const held = new Set((await Role.distinct('permissions', { permissions: { $in: brought.map(p => p._id) } })).map(String));
  const newPermissions = brought.filter(p => !held.has(String(p._id)));

  responsePatterns.success(res, {
    permissions, pagination, categories, newPermissions
  }, 'Permissions retrieved successfully');
}));

// ============= WHO USES A MODULE =============

// A module's permissions, and what each role holds of them and would get as a starter role
router.get('/modules/:key/grants', [
  auth(['MANAGE_ROLES']),
  param('key').custom(key => !!getModule(key)).withMessage('Unknown module')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
  responsePatterns.success(res, await moduleGrants.grantsFor(req.params.key, { ownRoleIds: await ownRoleIds(req) }));
}));

// Give a module's permissions to several roles in one go. Signed, like any change to what
// a role may do.
router.put('/modules/:key/grants', [
  auth(['MANAGE_ROLES']),
  param('key').custom(key => !!getModule(key)).withMessage('Unknown module'),
  body('grants').isArray({ min: 1 }).withMessage('grants must be a list'),
  body('grants.*.role').isMongoId().withMessage('Invalid role ID'),
  body('grants.*.permissions').isArray().withMessage('permissions must be a list'),
  body('grants.*.permissions.*').isMongoId().withMessage('Invalid permission ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
  // Nobody gives a role, or changes one, past what they hold (services/reachService.js)
  for (const grant of req.body.grants) {
    await refuseBeyondRole(req, grant.role);
    await refuseBeyondPermissions(req, grant.permissions);
  }
  await verifyElectronicSignature(req, 'role_permission_change');

  const changed = await moduleGrants.giveOut(req.params.key, req.body.grants, { ownRoleIds: await ownRoleIds(req) });
  if (changed.length) clearPermissionCache();
  for (const { role, before, after } of changed) {
    auditLog(req, {
      action: 'UPDATE', category: 'role', entityType: 'Role', entityId: role._id, entityName: role.name,
      before: { permissions: await permissionKeys(before) }, after: { permissions: await permissionKeys(after) }
    });
    emitSecurityEvent(req, {
      eventType: 'ROLE_UPDATED', severity: 'warning',
      description: `Role "${role.name}" updated by ${req.user.name}`,
      entityType: 'Role', entityId: role._id, entityName: role.name,
      details: { updatedFields: ['permissions'], permissionsChanged: true, module: req.params.key }
    });
  }
  logger.info('Module permissions given out', { adminId: req.user.id, module: req.params.key, roles: changed.map(c => c.role.key) });

  responsePatterns.success(res, {
    changed: changed.length,
    ...(await moduleGrants.grantsFor(req.params.key, { ownRoleIds: await ownRoleIds(req) }))
  }, 'Saved');
}));

// ============= ROLE MANAGEMENT =============

// Get all roles
router.get('/roles', auth(['MANAGE_ROLES']), catchAsync(async (req, res) => {
  const { isActive = 'true', page = 1, limit = 50 } = req.query;

  const query = {};
  if (isActive !== 'all') {
    if (isActive === 'true') {
      query.deletedAt = null;
    } else {
      query.deletedAt = { $ne: null };
    }
  }

  const { items: roles, pagination } = await paginateQuery(Role, query, {
    page, limit, sort: { name: 1 },
    populate: [
      { path: 'permissions', select: 'name key description category module' },
      { path: 'reportsTo', select: 'name key' }
    ]
  });

  responsePatterns.success(res, { roles, pagination }, 'Roles retrieved successfully');
}));

// Get single role with details
// The kinds of role the app knows how to start, and whether this plant has one of each
router.get('/roles/starters', auth(['MANAGE_ROLES']), catchAsync(async (req, res) => {
  responsePatterns.success(res, { starters: await roleService.starters() }, 'Starting roles');
}));

// Add a role for each kind this plant has none of (a new install gets them by itself)
router.post('/roles/starters', auth(['MANAGE_ROLES']), catchAsync(async (req, res) => {
  const added = await roleService.addStarterRoles();
  for (const role of added) {
    auditLog(req, { action: 'CREATE', category: 'role', entityType: 'Role', entityId: role._id, entityName: role.name, after: { name: role.name, key: role.key, starter: role.starter, permissionCount: role.permissions.length } });
  }
  responsePatterns.created(res, { added: added.map(role => ({ _id: role._id, name: role.name, key: role.key })) }, 'Starting roles added');
}));

router.get('/roles/:id', [
  auth(['MANAGE_ROLES']),
  param('id').isMongoId().withMessage('Invalid role ID')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const role = await Role.findById(req.params.id)
    .populate('permissions', 'name key description category deletedAt')
    .populate('reportsTo', 'name key');

  if (!role) {
    throw APIError.validation('Role not found');
  }

  // Get users count for this role
  const userCount = await User.countDocuments({ 
    $or: [
      { dynamicRole: role._id },
      { additionalRoles: role._id }
    ]
  });
  
  // Get roles that report to this role
  const directReportRoles = await Role.find({ reportsTo: role._id, deletedAt: null })
    .select('name key');

  responsePatterns.success(res, { 
    role,
    userCount,
    directReportRoles
  }, 'Role retrieved successfully');
}));

// Create new role
router.post('/roles', [
  auth(['MANAGE_ROLES']),
  check('name').trim().notEmpty().withMessage('Role name is required'),
  check('key').trim().notEmpty().matches(/^[a-z_]+$/).withMessage('Role key must be lowercase with underscores'),
  check('description').trim().notEmpty().withMessage('Description is required'),
  check('duties').optional().trim().isString().withMessage('Duties must be a string'),

  check('permissions').isArray().withMessage('Permissions must be an array'),
  check('permissions.*').isMongoId().withMessage('Invalid permission ID'),
  // The kind of role it was made from: a copy of a starting role keeps being offered the
  // permissions of a module that is switched on later
  check('starter').optional({ nullable: true }).isIn(Object.keys(STARTER_ROLES)).withMessage('Unknown kind of starting role'),
  // The role above this one: where its people report when nobody is set for them
  check('reportsTo').optional({ nullable: true }).custom(value => !value || mongoose.Types.ObjectId.isValid(value)).withMessage('Invalid reportsTo role ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { name, key, description, duties, permissions } = req.body;

  // Check if role key already exists
  const existingRole = await Role.findOne({ key: key.toLowerCase() });
  if (existingRole) {
    throw APIError.validation('Role key already exists');
  }

  // Verify all permissions exist, and that the person making the role holds each
  await validatePermissionIds(permissions);
  await refuseBeyondPermissions(req, permissions);

  const role = await Role.create({
    name: name.trim(),
    key: key.toLowerCase(),
    description: description.trim(),
    duties: duties ? duties.trim() : '',
    permissions,
    starter: req.body.starter || null,
    reportsTo: req.body.reportsTo && (await Role.exists({ _id: req.body.reportsTo })) ? req.body.reportsTo : null,
    isSystem: false,
    requiresTwoFactor: req.body.requiresTwoFactor || false,
    startPage: startPageFrom(req.body.startPage) || ''
  });

  await role.populate('permissions', 'name key description category');

  logger.info('Role created', {
    adminId: req.user.id,
    roleId: role._id,
    roleKey: role.key,
    permissionCount: permissions.length
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'role',
    entityType: 'Role',
    entityId: role._id,
    entityName: role.name,
    after: { name: role.name, key: role.key, permissionCount: permissions.length }
  });

  emitSecurityEvent(req, {
    eventType: 'ROLE_CREATED',
    severity: 'warning',
    description: `Role "${role.name}" (${role.key}) created with ${permissions.length} permissions`,
    entityType: 'Role',
    entityId: role._id,
    entityName: role.name,
    details: { roleKey: role.key, permissionCount: permissions.length }
  });

  responsePatterns.created(res, { role }, 'Role created successfully');
}));

// Update role
router.put('/roles/:id', [
  auth(['MANAGE_ROLES']),
  param('id').isMongoId().withMessage('Invalid role ID'),
  check('name').optional().trim().notEmpty().withMessage('Role name cannot be empty'),
  check('description').optional().trim().notEmpty().withMessage('Description cannot be empty'),
  check('duties').optional().trim().isString().withMessage('Duties must be a string'),

  check('permissions').optional().isArray().withMessage('Permissions must be an array'),
  check('permissions.*').optional().isMongoId().withMessage('Invalid permission ID'),
  check('reportsTo').optional({ nullable: true }).custom((value) => {
    return value === null || mongoose.Types.ObjectId.isValid(value);
  }).withMessage('Invalid reportsTo role ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const role = await Role.findById(req.params.id);
  if (!role) {
    throw APIError.validation('Role not found');
  }

  // Separation of duties: prevent users from modifying their own assigned role
  const requestingUser = await User.findById(req.user.id).select('dynamicRole additionalRoles');
  if (requestingUser) {
    const roleIdStr = req.params.id;
    const isOwnPrimaryRole = requestingUser.dynamicRole?.toString() === roleIdStr;
    const isOwnAdditionalRole = requestingUser.additionalRoles?.some(r => r.toString() === roleIdStr);
    if (isOwnPrimaryRole || isOwnAdditionalRole) {
      throw APIError.forbidden('Separation of duties: you cannot modify a role that is assigned to you.');
    }
  }

  // Nobody changes a role that holds more than they do, or gives it more than they hold
  await refuseBeyondRole(req, role._id);
  if (req.body.permissions) await refuseBeyondPermissions(req, req.body.permissions);

  // Prevent modification of system roles' key
  if (role.isSystem && req.body.key && req.body.key !== role.key) {
    throw APIError.forbidden('Cannot modify system role key');
  }

  // Snapshot before state for audit
  const beforeSnapshot = {
    name: role.name,
    description: role.description,
    duties: role.duties || '',
    permissions: await permissionKeys(role.permissions),
    reportsTo: role.reportsTo?.toString() || null
  };

  const updateData = {};
  if (req.body.name) updateData.name = req.body.name.trim();
  if (req.body.description) updateData.description = req.body.description.trim();
  if (req.body.duties !== undefined) updateData.duties = req.body.duties.trim();

  // A role is removed by DELETE only, which refuses a role people still hold. (An update
  // with isActive false used to remove it without that check, and left them with no role.)

  // Handle reportsTo update
  if (req.body.reportsTo !== undefined) {
    // Prevent circular references
    if (req.body.reportsTo && req.body.reportsTo === req.params.id) {
      throw APIError.validation('A role cannot report to itself');
    }
    
    // Check for circular hierarchy
    if (req.body.reportsTo) {
      const targetRole = await Role.findById(req.body.reportsTo);
      if (targetRole) {
        const chain = await targetRole.getApprovalChain();
        const chainIds = chain.map(r => r._id.toString());
        if (chainIds.includes(req.params.id)) {
          throw APIError.validation('This would create a circular hierarchy');
        }
      }
    }
    
    updateData.reportsTo = req.body.reportsTo || null;
  }

  // Where people with this role land when they sign in ('' for the usual place)
  if (req.body.startPage !== undefined) updateData.startPage = startPageFrom(req.body.startPage) || '';

  // Handle requiresTwoFactor update
  if (typeof req.body.requiresTwoFactor === 'boolean') {
    updateData.requiresTwoFactor = req.body.requiresTwoFactor;
  }

  // Handle permissions update — requires electronic signature
  if (req.body.permissions) {
    await verifyElectronicSignature(req, 'role_permission_change');
    await validatePermissionIds(req.body.permissions);
    updateData.permissions = req.body.permissions;
  }

  const updatedRole = await Role.findByIdAndUpdate(
    req.params.id,
    updateData,
    { returnDocument: 'after', runValidators: true }
  ).populate('permissions', 'name key description category');

  // If permissions or active status changed, clear ALL permission caches
  // since this affects all users with this role
  if (updateData.permissions || updateData.deletedAt !== undefined) {
    clearPermissionCache(); // Clear entire cache
    logger.info('Permission cache cleared due to role update', {
      roleId: role._id,
      roleKey: role.key,
      permissionsChanged: !!updateData.permissions,
      deletedAtChanged: updateData.deletedAt !== undefined
    });
  }

  logger.info('Role updated', {
    adminId: req.user.id,
    roleId: role._id,
    updates: Object.keys(updateData)
  });

  auditLog(req, {
    action: 'UPDATE',
    category: 'role',
    entityType: 'Role',
    entityId: role._id,
    entityName: updatedRole.name,
    before: beforeSnapshot,
    after: {
      name: updatedRole.name,
      description: updatedRole.description,
      duties: updatedRole.duties || '',
      permissions: (updatedRole.permissions || []).map(p => p.key).sort(),
      reportsTo: updatedRole.reportsTo?.toString() || null
    }
  });

  emitSecurityEvent(req, {
    eventType: 'ROLE_UPDATED',
    severity: 'warning',
    description: `Role "${updatedRole.name}" updated by ${req.user.name}`,
    entityType: 'Role',
    entityId: role._id,
    entityName: updatedRole.name,
    details: { updatedFields: Object.keys(updateData), permissionsChanged: !!updateData.permissions }
  });

  responsePatterns.success(res, { role: updatedRole }, 'Role updated successfully');
}));

// Delete role (only non-system roles)
router.delete('/roles/:id', [
  auth(['MANAGE_ROLES']),
  param('id').isMongoId().withMessage('Invalid role ID')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const role = await Role.findById(req.params.id);
  if (!role) {
    throw APIError.validation('Role not found');
  }

  if (role.isSystem) {
    throw APIError.forbidden('Cannot delete system role');
  }
  await refuseBeyondRole(req, role._id);

  // Check if role is assigned to any users
  const usersWithRole = await User.countDocuments({
    $or: [
      { dynamicRole: role._id },
      { additionalRoles: role._id }
    ]
  });

  if (usersWithRole > 0) {
    throw APIError.validation('Cannot delete role that is assigned to users');
  }

  // Soft delete instead of hard delete
  await role.softDelete(req.user.id);

  logger.info('Role soft-deleted', {
    adminId: req.user.id,
    roleId: role._id,
    roleKey: role.key
  });

  auditLog(req, {
    action: 'DELETE',
    category: 'role',
    entityType: 'Role',
    entityId: role._id,
    entityName: role.name,
    before: { name: role.name, key: role.key, isActive: true },
    after: { isActive: false, deletedAt: role.deletedAt }
  });

  emitSecurityEvent(req, {
    eventType: 'ROLE_DELETED',
    severity: 'critical',
    description: `Role "${role.name}" (${role.key}) deleted by ${req.user.name}`,
    entityType: 'Role',
    entityId: role._id,
    entityName: role.name,
    details: { roleKey: role.key }
  });

  responsePatterns.success(res, null, 'Role deleted successfully');
}));

// ============= USER ROLE ASSIGNMENT =============

// Get user's role assignments
router.get('/users/:userId/roles', [
  auth(['ASSIGN_ROLES']),
  param('userId').isMongoId().withMessage('Invalid user ID')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const user = await User.findById(req.params.userId)
    .populate('dynamicRole', 'name key description')
    .populate('additionalRoles', 'name key description');

  if (!user) {
    throw APIError.validation('User not found');
  }

  responsePatterns.success(res, {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      primaryRole: user.dynamicRole ? {
        id: user.dynamicRole._id,
        name: user.dynamicRole.name,
        key: user.dynamicRole.key,
        description: user.dynamicRole.description
      } : null,
      additionalRoles: user.additionalRoles?.map(role => ({
        id: role._id,
        name: role.name,
        key: role.key,
        description: role.description
      })) || []
    }
  }, 'User role assignments retrieved successfully');
}));

// Assign role to user
router.post('/users/:userId/roles', [
  auth(['ASSIGN_ROLES']),
  separationOfDuties('userId'),
  param('userId').isMongoId().withMessage('Invalid user ID'),
  check('roleId').isMongoId().withMessage('Invalid role ID'),
  check('isPrimary').optional().isBoolean().withMessage('isPrimary must be boolean')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { roleId, isPrimary = true } = req.body;

  const [user, role] = await Promise.all([
    User.findById(req.params.userId),
    Role.findById(roleId)
  ]);

  if (!user) {
    throw APIError.validation('User not found');
  }
  // A person on record who never signs in holds no permissions
  if (user.noSignIn) {
    throw APIError.validation('A person with no sign-in holds no role');
  }

  if (!role || role.deletedAt) {
    throw APIError.validation('Role not found or inactive');
  }
  // Nobody gives a role past what they hold, or changes the roles of someone who holds more
  await refuseBeyondRole(req, role._id);
  await refuseBeyondPerson(req, user._id);

  const roleIdStr = roleId.toString();

  // Snapshot before state for audit
  const roleBeforeSnapshot = {
    primaryRole: user.dynamicRole?.toString() || null,
    additionalRoles: user.additionalRoles?.map(id => id.toString()) || []
  };

  // Capture old primary role before changes (for training transition)
  const oldPrimaryRoleId = user.dynamicRole?.toString() || null;
  const isPrimaryRoleChanging = isPrimary && oldPrimaryRoleId !== roleIdStr;

  if (isPrimary) {
    // Setting as primary role
    user.dynamicRole = roleId;

    // Remove from additionalRoles if it was there (avoid duplication)
    if (user.additionalRoles && user.additionalRoles.length > 0) {
      user.additionalRoles = user.additionalRoles.filter(
        id => id.toString() !== roleIdStr
      );
    }
  } else {
    // Adding as additional role
    // Check if this role is already the primary role
    if (user.dynamicRole && user.dynamicRole.toString() === roleIdStr) {
      throw APIError.validation('This role is already assigned as the primary role');
    }
    
    // Initialize additionalRoles array if needed
    if (!user.additionalRoles) user.additionalRoles = [];
    
    // Check for duplicates using proper ObjectId comparison
    const alreadyHasRole = user.additionalRoles.some(
      id => id.toString() === roleIdStr
    );
    
    if (alreadyHasRole) {
      throw APIError.validation('This role is already assigned as an additional role');
    }
    
    user.additionalRoles.push(roleId);
  }

  await user.save();
  
  // Clear permission cache for this user so changes take effect immediately
  clearPermissionCache(user._id.toString());

  logger.info('Role assigned to user', {
    adminId: req.user.id,
    userId: user._id,
    roleId,
    isPrimary
  });

  auditLog(req, {
    action: 'ROLE_CHANGE',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: roleBeforeSnapshot,
    after: {
      primaryRole: user.dynamicRole?.toString() || null,
      additionalRoles: user.additionalRoles?.map(id => id.toString()) || [],
      assignedRole: role.name,
      isPrimary
    }
  });

  emitSecurityEvent(req, {
    eventType: 'ROLE_ASSIGNED',
    severity: 'critical',
    description: `Role "${role.name}" assigned to ${user.name} as ${isPrimary ? 'primary' : 'additional'} role by ${req.user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { roleName: role.name, roleId: role._id, isPrimary, assignedBy: req.user.name }
  });

  // Trigger training assignment for role changes (async, non-blocking)
  let trainingTransition = null;
  if (isPrimaryRoleChanging) {
    try {
      trainingTransition = await handleRoleTransition(
        user._id.toString(),
        oldPrimaryRoleId,
        roleIdStr,
        req.user.id
      );
    } catch (transitionError) {
      // Log but don't fail the role assignment
      logger.error('Training role transition failed (role assignment succeeded)', {
        userId: user._id,
        oldRoleId: oldPrimaryRoleId,
        newRoleId: roleIdStr,
        error: transitionError.message
      });
    }
  } else if (!isPrimary) {
    // Additional role assigned — create trainings for that role too
    try {
      trainingTransition = await handleAdditionalRoleAssignment(
        user._id.toString(),
        roleIdStr,
        req.user.id
      );
    } catch (transitionError) {
      logger.error('Additional role training assignment failed (role assignment succeeded)', {
        userId: user._id,
        roleId: roleIdStr,
        error: transitionError.message
      });
    }
  }

  responsePatterns.success(res, { trainingTransition }, 'Role assigned successfully');
}));

// Remove role from user
router.delete('/users/:userId/roles/:roleId', [
  auth(['ASSIGN_ROLES']),
  separationOfDuties('userId'),
  param('userId').isMongoId().withMessage('Invalid user ID'),
  param('roleId').isMongoId().withMessage('Invalid role ID')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const user = await User.findById(req.params.userId);
  if (!user) {
    throw APIError.validation('User not found');
  }

  const roleId = req.params.roleId;
  await refuseBeyondRole(req, roleId);
  await refuseBeyondPerson(req, user._id);

  // Cannot remove primary role - must assign a new one first
  if (user.dynamicRole && user.dynamicRole.toString() === roleId) {
    throw APIError.validation('Cannot remove primary role. Assign a new primary role first.');
  }

  // Remove from additional roles
  if (user.additionalRoles && user.additionalRoles.length > 0) {
    const originalLength = user.additionalRoles.length;
    user.additionalRoles = user.additionalRoles.filter(id => id.toString() !== roleId);
    
    if (user.additionalRoles.length === originalLength) {
      throw APIError.validation('Role not found in user\'s additional roles');
    }
    
    await user.save();
    
    // Clear permission cache for this user so changes take effect immediately
    clearPermissionCache(user._id.toString());
  } else {
    throw APIError.validation('User has no additional roles to remove');
  }

  logger.info('Role removed from user', {
    adminId: req.user.id,
    userId: user._id,
    roleId
  });

  auditLog(req, {
    action: 'ROLE_CHANGE',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: {
      additionalRoles: [...user.additionalRoles.map(id => id.toString()), roleId]
    },
    after: {
      additionalRoles: user.additionalRoles.map(id => id.toString()),
      removedRole: roleId
    }
  });

  emitSecurityEvent(req, {
    eventType: 'ROLE_REMOVED',
    severity: 'critical',
    description: `Additional role removed from ${user.name} by ${req.user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { removedRoleId: roleId, removedBy: req.user.name }
  });

  // Waive trainings from the removed role (non-blocking)
  let trainingTransition = null;
  try {
    trainingTransition = await handleAdditionalRoleRemoval(
      user._id.toString(),
      roleId,
      req.user.id
    );
  } catch (transitionError) {
    logger.error('Additional role training removal failed (role removal succeeded)', {
      userId: user._id,
      roleId,
      error: transitionError.message
    });
  }

  responsePatterns.success(res, { trainingTransition }, 'Role removed successfully');
}));

// ============= SYSTEM STATUS =============

// Get RBAC system status and statistics
router.get('/status', authAny(['MANAGE_PERMISSIONS', 'MANAGE_ROLES']), catchAsync(async (req, res) => {
  const [
    totalPermissions,
    totalRoles,
    totalUsers,
    usersWithRoles,
    activeRoles,
    activePermissions
  ] = await Promise.all([
    Permission.countDocuments(),
    Role.countDocuments(),
    User.countDocuments({ deletedAt: null }),
    User.countDocuments({ dynamicRole: { $exists: true }, deletedAt: null }),
    Role.countDocuments({ deletedAt: null }),
    Permission.countDocuments({ deletedAt: null })
  ]);

  const assignmentPercentage = totalUsers > 0 ? 
    Math.round((usersWithRoles / totalUsers) * 100) : 0;

  responsePatterns.success(res, {
    permissions: {
      total: totalPermissions,
      active: activePermissions
    },
    roles: {
      total: totalRoles,
      active: activeRoles
    },
    users: {
      total: totalUsers,
      withRoles: usersWithRoles,
      assignmentPercentage
    },
    systemStatus: 'operational'
  }, 'RBAC system status retrieved successfully');
}));

// ============= ROLE HIERARCHY =============

// Get all roles for hierarchy dropdown (simplified list)
router.get('/roles-for-hierarchy', auth(['MANAGE_ROLES']), catchAsync(async (req, res) => {
  const roles = await Role.find({ deletedAt: null })
    .select('_id name key reportsTo')
    .populate('reportsTo', 'name key')
    .sort({ name: 1 });
  
  responsePatterns.success(res, { roles }, 'Roles retrieved successfully');
}));

module.exports = router;