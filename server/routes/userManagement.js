// routes/userManagement.js
// The plant's people: the directory, one person, their own settings, and what an
// administrator does to an account (lock, end, remove, bring in from a file).

const express = require('express');
const router = express.Router();
const { validationChains, validationRules } = require('../utils/validationRules');
const { auth, clearPermissionCache } = require('../middleware/auth');
const { genericLimiter, readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const { requireElectronicSignature } = require('../middleware/electronicSignature');
const User = require('../models/User');
const Issue = require('../models/Issue');
const UserActivitySession = require('../models/UserActivitySession');
const { idFrom: crewFrom } = require('../services/crewService');
const peopleService = require('../services/peopleService');
const formService = require('../services/formService');
const { validationResult, body, param } = require('express-validator');
const { searchRegex } = require('../utils/textSearch');
const { anonymiseUser } = require('../services/anonymiseService');
const { refuseBeyondPerson, rolesBeyond } = require('../services/reachService');

// Apply rate limiting to all routes
router.use(genericLimiter);

// Everyone on record, a page at a time
router.get('/', auth(['MANAGE_USERS']), catchAsync(async (req, res) => {
  // Pagination parameters
  // Capped, and sorted only by the fields a list shows
  const { MAX_PAGE_SIZE_LARGE } = require('../constants/pagination');
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 10), MAX_PAGE_SIZE_LARGE);
  const skip = (page - 1) * limit;
  
  // Search parameter (name only)
  const search = req.query.search || '';
  
  // Sorting parameters
  const SORT_FIELDS = ['name', 'email', 'createdAt', 'lastLoginAt'];
  const sortField = SORT_FIELDS.includes(req.query.sort) ? req.query.sort : 'name';
  const sortOrder = req.query.order === 'desc' ? -1 : 1;
  
  // Build query object - SIMPLIFIED
  const query = {};
  
  // Add search condition if search parameter exists
  if (search) {
    query.name = searchRegex(search); // Case-insensitive search by name only
  }
  
  // Build sort object
  const sort = {};
  sort[sortField] = sortOrder;
  
  // Execute query with populated dynamic roles AND lock fields
  const users = await User.find(query)
    .select('-password -refreshToken -verificationToken -resetPasswordToken')
    .populate({
      path: 'dynamicRole',
      select: 'name key'
    })
    .populate({
      path: 'additionalRoles',
      select: 'name key'
    })
    .populate(peopleService.PLACE_POPULATE)
    .sort(sort)
    .skip(skip)
    .limit(limit);

  // Get total count for pagination with the same filters
  const totalUsers = await User.countDocuments(query);
  const totalPages = Math.ceil(totalUsers / limit);

  // Transform user data for response
  let transformedUsers = users.map(user => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    // People without an email sign in with this (the list left it out, so the edit form
    // took a badge user for someone with a missing email and asked for one)
    badgeNumber: user.badgeNumber,
    // On record with no sign-in (a temp, a contractor); and the account's last day, if it has one
    noSignIn: user.noSignIn === true,
    endsOn: user.endsOn || null,
    ended: user.hasEnded(),
    requiresTwoFactor: user.requiresTwoFactor === true,
    // The edit form opens on these. The list left them out, so the form showed "No fixed
    // shift" for everyone, and saving any other change cleared the person's shift.
    shift: user.shift || null,
    language: user.language || null,
    crew: user.crew ? { id: user.crew._id, name: user.crew.name, names: user.crew.names } : null,
    // Their trades, and the areas and lines they work in
    ...peopleService.placeOf(user),
    // What they answer to the plant's own fields on the person form
    answers: user.answers || [],
    isActive: !user.deletedAt,
    isVerified: user.isVerified,
    isDisplayAccount: !!user.isDisplayAccount,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    // Lock-related fields for unlock functionality
    loginAttempts: user.loginAttempts || 0,
    lockUntil: user.lockUntil,
    lastLoginAttempt: user.lastLoginAttempt,
    // Dynamic role information
    primaryRole: user.dynamicRole ? {
      id: user.dynamicRole._id,
      name: user.dynamicRole.name,
      key: user.dynamicRole.key
    } : null,
    additionalRoles: user.additionalRoles?.map(role => ({
      id: role._id,
      name: role.name,
      key: role.key
    })) || [],
    roleStatus: user.dynamicRole ? 'assigned' : 'unassigned'
  }));

  logger.info('Users retrieved successfully', { 
    userId: req.user.id, 
    page, 
    limit, 
    search: !!search,
    sortField,
    sortOrder: sortOrder === 1 ? 'asc' : 'desc',
    totalUsers
  });

  responsePatterns.success(res, {
    users: transformedUsers,
    pagination: {
      totalUsers,
      totalPages,
      currentPage: page,
      limit
    }
  }, 'Users retrieved successfully');
}));

// ==================== LIGHTWEIGHT DROPDOWN ENDPOINTS ====================

/**
 * GET /api/users/me/analytics
 * Get current user's analytics (issues reported and resolved) with rankings
 * IMPORTANT: Must be before /:id route to prevent ID matching
 */
router.get('/me/analytics', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const userId = req.user.id;

  const user = await User.findById(userId).select('name email');
  if (!user) {
    throw APIError.notFound('User not found');
  }

  // Count issues reported by this user
  const issuesReported = await Issue.countDocuments({
    createdBy: userId
  });

  // Count issues resolved by this user
  const issuesResolved = await Issue.countDocuments({
    resolvedBy: userId,
    status: 'resolved'
  });

  // Calculate ranking for issues reported
  const reportedRankings = await Issue.aggregate([
    {
      $group: {
        _id: '$createdBy',
        count: { $sum: 1 }
      }
    },
    {
      $sort: { count: -1 }
    }
  ]);

  const reportedRank = reportedRankings.findIndex(r => r._id.toString() === userId) + 1;
  const totalUsersReported = reportedRankings.length;

  // Calculate ranking for issues resolved
  const resolvedRankings = await Issue.aggregate([
    {
      $match: { status: 'resolved' }
    },
    {
      $unwind: '$resolvedBy'
    },
    {
      $group: {
        _id: '$resolvedBy',
        count: { $sum: 1 }
      }
    },
    {
      $sort: { count: -1 }
    }
  ]);

  const resolvedRank = resolvedRankings.findIndex(r => r._id.toString() === userId) + 1;
  const totalUsersResolved = resolvedRankings.length;

  logger.info('Current user analytics retrieved', {
    userId,
    issuesReported,
    issuesResolved,
    reportedRank,
    resolvedRank
  });

  responsePatterns.success(res, {
    user: {
      _id: user._id,
      name: user.name,
      email: user.email
    },
    analytics: {
      issuesReported,
      issuesResolved,
      reportedRank: reportedRank || null,
      totalUsersReported,
      resolvedRank: resolvedRank || null,
      totalUsersResolved
    }
  }, 'User analytics retrieved successfully');
}));

/**
 * GET /api/users/for-dropdown
 * Get users for dropdown assignments across modules - Minimal data, lightweight query
 * Used by: Safety module, PM module, SMED assignments, etc.
 * IMPORTANT: Must be before /:id route to prevent ID matching
 */
router.get('/for-dropdown', [
  auth(['VIEW_USERS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  // Get all active, verified users with minimal data needed for dropdowns
  const users = await User.find({
    deletedAt: null,
    isVerified: true
  })
  .select('name email')
  .populate('dynamicRole', 'name')
  .sort({ name: 1 })
  .lean();

  // Transform to simple dropdown format
  const dropdownUsers = users.map(user => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.dynamicRole?.name || 'No Role'
  }));

  logger.info('Users for dropdown retrieved', {
    requestedBy: req.user.id,
    count: dropdownUsers.length
  });

  responsePatterns.success(res, {
    users: dropdownUsers,
    count: dropdownUsers.length
  }, 'Users for dropdown retrieved successfully');
}));

// EXISTING: Get a single user by ID (unchanged)
/**
 * POST /api/users/import
 * People from a spreadsheet saved as CSV (services/peopleImport.js). Body: { rows: [{ name,
 * email, badge, role, crew, shift, trades, areas, lines, reportsTo, language, lastDay }],
 * check?: true }. With check nothing is saved. The answer of a save carries each new
 * person's first PIN or first password, once.
 */
const MAX_IMPORT_ROWS = 2000;
const IMPORT_COLUMNS = ['name', 'email', 'badge', 'role', 'crew', 'shift', 'trades', 'areas', 'lines', 'reportsTo', 'language', 'lastDay'];
router.post('/import', [
  auth(['MANAGE_USERS']),
  body('rows').isArray({ min: 1, max: MAX_IMPORT_ROWS }).withMessage(`rows must hold 1 to ${MAX_IMPORT_ROWS} rows`),
  body('rows.*').isObject().withMessage('A row is an object'),
  ...IMPORT_COLUMNS.map(column => body(`rows.*.${column}`).optional({ nullable: true }).isString().withMessage(`${column} is text`).isLength({ max: 600 }).withMessage(`${column} is too long`)),
  body('check').optional().isBoolean().withMessage('check is true or false')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
  const save = req.body.check !== true && req.body.check !== 'true';
  const rows = req.body.rows.map((row, i) => ({ ...row, line: Number.isInteger(row.line) ? row.line : i + 2 }));
  const result = await require('../services/peopleImport').importPeople(rows, {
    save, userId: req.user.id, mayGiveRoles: req.user.hasPermission('ASSIGN_ROLES'), rolesBeyond: await rolesBeyond(req)
  });
  for (const person of result.created) {
    auditLog(req, {
      action: 'CREATE', category: 'user', entityType: 'User', entityId: person._id, entityName: person.name,
      after: { name: person.name, role: person.role, fromFile: true, signIn: person.signIn ? 'yes' : 'none' }
    });
  }
  if (result.created.length) logger.info('People brought in from a file', { adminId: req.user.id, added: result.created.length });
  responsePatterns.success(res, result, save ? 'People brought in' : 'File checked');
}));

/**
 * GET /api/users/choices
 * What the form for a person offers: trades, areas, lines, and people to report to
 */
router.get('/choices', [auth(['MANAGE_USERS']), readOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await peopleService.choices(), 'Choices for a person');
}));

/**
 * GET /api/users/report-to-nobody
 * Everyone with no person they report to and nobody in the role above who shares their crew
 * or an area, for whoever sets the plant up
 */
router.get('/report-to-nobody', [auth(['MANAGE_USERS']), readOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, { people: await peopleService.reportToNobody() }, 'People who report to nobody');
}));

router.get('/:id', auth(['MANAGE_USERS']), catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('-password -refreshToken')
    .populate({
      path: 'dynamicRole',
      populate: { path: 'permissions', select: 'name key description category' }
    })
    .populate({
      path: 'additionalRoles',
      populate: { path: 'permissions', select: 'name key description category' }
    });

  if (!user) {
    throw APIError.userNotFound();
  }

  // Detailed user information with permissions
  const userResponse = {
    _id: user._id,
    name: user.name,
    email: user.email,
    isActive: !user.deletedAt,
    isVerified: user.isVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    primaryRole: user.dynamicRole ? {
      id: user.dynamicRole._id,
      name: user.dynamicRole.name,
      key: user.dynamicRole.key,
      permissions: user.dynamicRole.permissions || []
    } : null,
    additionalRoles: user.additionalRoles?.map(role => ({
      id: role._id,
      name: role.name,
      key: role.key,
      permissions: role.permissions || []
    })) || [],
    allPermissions: user.allPermissions || [],
    roleStatus: user.dynamicRole ? 'assigned' : 'unassigned'
  };

  logger.info('User retrieved successfully', { 
    userId: req.user.id, 
    targetUserId: req.params.id 
  });

  responsePatterns.success(res, { user: userResponse }, 'User retrieved successfully');
}));

// EXISTING: Create a new user - NO ROLE ASSIGNMENT (unchanged)
router.post('/', [
  auth(['MANAGE_USERS']),
  ...validationChains.createUser
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const { name, email, password, shift, language } = req.body;
  const crew = await crewFrom(req.body.crew);

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    throw APIError.userExists();
  }

  // Create user WITHOUT role assignment
  const user = new User({
    name,
    email: email.toLowerCase(),
    password,
    ...(shift && { shift }),
    ...(crew && { crew }),
    ...(language && { language }),
    isVerified: true
  });

  await user.save();

  // Response without role information
  const userObject = {
    _id: user._id,
    name: user.name,
    email: user.email,
    isVerified: user.isVerified,
    isActive: !user.deletedAt,
    createdAt: user.createdAt,
    roleStatus: 'unassigned'
  };

  logger.info('User created successfully (role assignment required)', {
    adminId: req.user.id,
    createdUserId: user._id,
    createdUserEmail: email
  });

  auditLog(req, {
    action: 'CREATE',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    after: { name: user.name, email: user.email }
  });

  emitSecurityEvent(req, {
    eventType: 'USER_CREATED',
    severity: 'info',
    description: `User "${user.name}" (${user.email}) created by ${req.user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { email: user.email, createdBy: req.user.name }
  });

  responsePatterns.created(res, {
    user: userObject,
    message: 'User created successfully. Please assign a role via the RBAC interface.'
  }, 'User created - role assignment required');
}));

// EXISTING: Update a user - NO ROLE UPDATES (unchanged)
router.put('/:id', [
  auth(['MANAGE_USERS']),
  ...validationChains.updateUser
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  // Nobody changes the account of someone who holds more than they do (services/reachService.js)
  await refuseBeyondPerson(req, req.params.id);
  const user = await User.findById(req.params.id)
    .populate('dynamicRole', 'name key')
    .populate('additionalRoles', 'name key');

  if (!user) {
    throw APIError.userNotFound();
  }

  // Prevent self-modification of critical account
  if (user._id.toString() === req.user.id) {
    throw APIError.forbidden('Cannot modify your own account via this endpoint');
  }

  const { name, email, isDisplayAccount, shift, language } = req.body;

  // Snapshot before state for audit
  const beforeSnapshot = { name: user.name, email: user.email, isDisplayAccount: user.isDisplayAccount, shift: user.shift, crew: user.crew ? String(user.crew) : undefined, language: user.language };

  // Check email uniqueness if being updated
  if (email && email.toLowerCase() !== user.email) {
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw APIError.userExists('Email already in use');
    }
  }

  // Update only allowed fields
  if (name) user.name = name;
  if (email) user.email = email.toLowerCase();
  if (typeof isDisplayAccount === 'boolean') user.isDisplayAccount = isDisplayAccount;
  // An empty shift clears it (no fixed shift), an empty language too (the plant's default)
  if (shift !== undefined) user.shift = shift || undefined;
  // The account's last day; empty for no end
  if (req.body.endsOn !== undefined) user.endsOn = req.body.endsOn || undefined;
  // Their trades, areas and lines, who they report to and who stands in for them: each as
  // sent, and left alone when it is not sent
  Object.assign(user, await peopleService.placeFrom(req.body), await peopleService.reportingFrom(req.body, user._id));
  // The plant's own fields on the person form; the form's save is asked for what is needed
  user.answers = await formService.onSave('person', req.body, {
    was: user.toObject().answers,
    by: req.user.id,
    values: { trades: user.trades, areas: user.areas, lines: user.lines, reportsTo: user.reportsTo, standIn: user.standIn }
  });
  // A person put in a crew works what the crew's pattern says: their own shift goes.
  // A person given a shift leaves their crew.
  if (req.body.crew !== undefined) {
    user.crew = await crewFrom(req.body.crew);
    if (user.crew) user.shift = undefined;
  } else if (shift) {
    user.crew = undefined;
  }
  // Two-factor required for this person, whatever their roles say
  if (typeof req.body.requiresTwoFactor === 'boolean') user.requiresTwoFactor = req.body.requiresTwoFactor;
  if (language !== undefined) user.language = language || undefined;

  await user.save();

  // Response with dynamic role information
  const userObject = {
    _id: user._id,
    name: user.name,
    email: user.email,
    isActive: !user.deletedAt,
    isVerified: user.isVerified,
    updatedAt: user.updatedAt,
    primaryRole: user.dynamicRole ? {
      id: user.dynamicRole._id,
      name: user.dynamicRole.name,
      key: user.dynamicRole.key
    } : null,
    additionalRoles: user.additionalRoles?.map(role => ({
      id: role._id,
      name: role.name,
      key: role.key
    })) || [],
    roleStatus: user.dynamicRole ? 'assigned' : 'unassigned'
  };

  logger.info('User updated successfully', {
    adminId: req.user.id,
    updatedUserId: user._id,
    updatedFields: Object.keys(req.body).filter(key => ['name', 'email', 'shift', 'crew', 'trades', 'areas', 'lines', 'reportsTo', 'standIn', 'endsOn', 'language'].includes(key))
  });

  auditLog(req, {
    action: 'UPDATE',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: beforeSnapshot,
    after: { name: user.name, email: user.email, isDisplayAccount: user.isDisplayAccount, shift: user.shift, crew: user.crew ? String(user.crew) : undefined, language: user.language }
  });

  responsePatterns.success(res, { user: userObject }, 'User updated successfully');
}));

/**
 * GET /api/users/:id/open-work
 * What a person holds that someone will have to pick up if they are removed: people who
 * report to them, people they stand in for, issues in progress they are on
 */
router.get('/:id/open-work', [auth(['MANAGE_USERS']), param('id').isMongoId().withMessage('Invalid user ID')], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Validation error', errors.array());
  responsePatterns.success(res, await peopleService.openWorkOf(req.params.id), 'What this person holds');
}));

// Remove a person (they are kept, deactivated). ?handTo=<a person's id> hands their open
// work on in the same step (services/peopleService.js).
router.delete('/:id', auth(['MANAGE_USERS']), catchAsync(async (req, res) => {
  await refuseBeyondPerson(req, req.params.id);
  const user = await User.findById(req.params.id);
  if (!user) {
    throw APIError.userNotFound();
  }

  if (user._id.toString() === req.user.id) {
    throw APIError.forbidden('Cannot delete your own account');
  }

  // Their open work goes to the person named, or is let go of, before they do
  const handedOn = await peopleService.handOn(user, req.query.handTo || null, req.user.id);

  // Get user info for logging before deletion
  const userInfo = {
    id: user._id,
    name: user.name,
    email: user.email
  };

  // Soft delete instead of hard delete
  await user.softDelete(req.user.id);

  // Invalidate all sessions and permission cache
  user.refreshToken = [];
  await user.save();
  clearPermissionCache(user._id.toString());

  // The id, not the email: logs outlive an erasure
  logger.info('User soft-deleted successfully', {
    adminId: req.user.id,
    deletedUserId: req.params.id
  });

  auditLog(req, {
    action: 'DELETE',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: userInfo.name,
    before: { name: userInfo.name, email: userInfo.email, isActive: true },
    after: { isActive: false, deletedAt: user.deletedAt, handedTo: handedOn.to?.name || null, reports: handedOn.reports, standIns: handedOn.standIns, issues: handedOn.issues }
  });

  emitSecurityEvent(req, {
    eventType: 'USER_DEACTIVATED',
    severity: 'critical',
    description: `User ${user._id} deactivated by ${req.user.name}`,
    entityType: 'User',
    entityId: user._id,
    entityName: userInfo.name,
    details: { deactivatedBy: req.user.name }
  });

  responsePatterns.success(res, { handedOn }, 'User deactivated successfully');
}));

// Erase a person: keep their records, remove what identifies them
router.post('/:id/anonymise', [
  auth(['MANAGE_USERS']),
  writeOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid user ID')
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  if (req.params.id === String(req.user.id)) {
    throw APIError.validation('You cannot erase your own account', [{ field: 'id', message: 'Ask another administrator' }]);
  }
  await refuseBeyondPerson(req, req.params.id);
  const result = await anonymiseUser(req.params.id, req.user.id);
  if (!result) throw APIError.resourceNotFoundWithContext('User', req.params.id, 'erasing a person');
  clearPermissionCache(req.params.id);

  logger.info('User anonymised', { adminId: req.user.id, userId: req.params.id, removed: result.removed });
  auditLog(req, {
    action: 'DELETE',
    category: 'user',
    entityType: 'User',
    entityId: req.params.id,
    entityName: result.name,
    after: { anonymised: true, ...result.removed }
  });

  responsePatterns.success(res, result, 'Person erased');
}));

// Formal user termination endpoint
router.post('/:id/terminate', [
  auth(['MANAGE_USERS']),
  requireElectronicSignature('user_termination'),
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('reason').trim().notEmpty().withMessage('Termination reason is required')
    .isLength({ max: 500 }).withMessage('Reason cannot exceed 500 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  await refuseBeyondPerson(req, req.params.id);
  const user = await User.findById(req.params.id).select('+refreshToken');
  if (!user) {
    throw APIError.userNotFound();
  }

  if (user._id.toString() === req.user.id) {
    throw APIError.forbidden('Cannot terminate your own account');
  }

  if (user.deletedAt) {
    throw APIError.validation('User is already deactivated');
  }

  const { reason } = req.body;
  const beforeSnapshot = {
    name: user.name,
    email: user.email,
    isActive: true
  };

  // Their open work goes to the person named (handTo), or is let go of, before they do
  const handedOn = await peopleService.handOn(user, req.body.handTo || null, req.user.id);

  // Soft delete the user
  await user.softDelete(req.user.id);

  // Invalidate all sessions
  user.refreshToken = [];
  await user.save();

  // Clear permission cache and end activity sessions
  clearPermissionCache(user._id.toString());
  await UserActivitySession.endUserSessions(user._id);

  logger.info('User terminated', {
    adminId: req.user.id,
    terminatedUserId: user._id,
    terminatedUserName: user.name,
    reason
  });

  auditLog(req, {
    action: 'USER_TERMINATION',
    category: 'user',
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    before: beforeSnapshot,
    after: {
      isActive: false,
      deletedAt: user.deletedAt
    },
    reason
  });

  emitSecurityEvent(req, {
    eventType: 'USER_TERMINATED',
    severity: 'critical',
    description: `User "${user.name}" terminated by ${req.user.name}: ${reason}`,
    entityType: 'User',
    entityId: user._id,
    entityName: user.name,
    details: { reason, terminatedBy: req.user.name, email: user.email }
  });

  responsePatterns.success(res, {
    userId: user._id,
    name: user.name,
    terminatedAt: user.deletedAt,
    handedOn
  }, `User ${user.name} has been terminated successfully`);
}));

// EXISTING: Get users without roles assigned (unchanged)
router.get('/status/unassigned', auth(['MANAGE_USERS']), catchAsync(async (req, res) => {
  const usersWithoutRoles = await User.find({
    dynamicRole: { $exists: false },
    deletedAt: null
  })
  .select('name email createdAt')
  .sort({ createdAt: -1 });

  logger.info('Unassigned users retrieved', {
    userId: req.user.id,
    count: usersWithoutRoles.length
  });

  responsePatterns.success(res, {
    users: usersWithoutRoles,
    count: usersWithoutRoles.length
  }, 'Users without role assignments retrieved');
}));

// EXISTING: Get role distribution statistics (unchanged)
router.get('/stats/roles', auth(['MANAGE_USERS']), catchAsync(async (req, res) => {
  try {
    const roleStats = await User.getRoleDistribution();
    const totalUsers = await User.countDocuments({ deletedAt: null });
    const unassignedUsers = await User.countDocuments({
      dynamicRole: { $exists: false },
      deletedAt: null
    });

    logger.info('Role statistics retrieved', {
      userId: req.user.id,
      totalUsers,
      unassignedUsers
    });

    responsePatterns.success(res, {
      totalUsers,
      unassignedUsers,
      roleDistribution: roleStats,
      assignmentPercentage: totalUsers > 0 ? 
        Math.round(((totalUsers - unassignedUsers) / totalUsers) * 100) : 0
    }, 'Role statistics retrieved successfully');
  } catch (error) {
    logger.error('Failed to get role statistics', {
      userId: req.user.id,
      error: error.message
    });
    throw APIError.operationFailed('Failed to retrieve role statistics');
  }
}));

// What Merlin remembers about the person asking, and a way to clear it.
// Here, not under /ai, so it can be seen and cleared while Merlin is switched off
router.get('/me/merlin-memory', auth(), catchAsync(async (req, res) => {
  const MerlinUserProfile = require('../models/MerlinUserProfile');
  const profile = await MerlinUserProfile.findOne({ userId: req.user.id }).lean();
  responsePatterns.success(res, {
    profile: profile ? {
      communicationStyle: profile.communicationStyle || null,
      lines: (profile.lineAffinity || []).map(m => m.lineName).filter(Boolean),
      notes: [
        ...(profile.knowledgeObservations || []).filter(o => ['interest', 'preference'].includes(o.type)).map(o => o.observation),
        ...(profile.agentNotes || []).map(n => n.note)
      ].filter((note, i, all) => note && all.indexOf(note) === i),
      updatedAt: profile.updatedAt
    } : null
  }, 'What Merlin remembers about you');
}));

router.delete('/me/merlin-memory', auth(), catchAsync(async (req, res) => {
  const MerlinUserProfile = require('../models/MerlinUserProfile');
  await MerlinUserProfile.deleteOne({ userId: req.user.id });
  responsePatterns.success(res, null, 'Cleared');
}));

/**
 * PUT /api/users/me/language
 * Body: { language: "es" }, or "" for the plant's default. Anyone signed in, for
 * themselves. (The demo keeps the choice in the browser: its accounts are shared.)
 */
router.put('/me/language', [
  auth(),
  writeOperationsLimiter,
  body('language').exists().withMessage('Pick a language from the list'),
  validationRules.user.language
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    throw APIError.userNotFound();
  }
  user.language = req.body.language || undefined;
  await user.save();

  logger.info('Language changed', { userId: req.user.id, language: user.language || 'plant default' });
  responsePatterns.success(res, { language: user.language || '' }, 'Language saved');
}));

/**
 * PUT /api/users/me/reports-seen
 * This person has been shown what happened to their reports up to now (they closed the
 * strip on the board, or opened "My reports"). Anyone signed in, for themselves.
 */
router.put('/me/reports-seen', [
  auth(),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  await require('../services/myReportsService').markSeen(req.user.id);
  responsePatterns.success(res, { seen: true }, 'Noted');
}));

// Which lines this person is on today: what they said today, else their usual lines.
// PUT { lines: [ids] } says it for the plant's day; DELETE goes back to the usual ones.
router.get('/me/lines-today', [auth(['VIEW_LINES']), readOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await peopleService.linesToday(req.user.id), 'Lines today');
}));

router.put('/me/lines-today', [auth(['VIEW_LINES']), writeOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await peopleService.sayLinesToday(req.user.id, req.body.lines), 'Noted');
}));

router.delete('/me/lines-today', [auth(['VIEW_LINES']), writeOperationsLimiter], catchAsync(async (req, res) => {
  responsePatterns.success(res, await peopleService.forgetLinesToday(req.user.id), 'Back to the usual lines');
}));

/**
 * PUT /api/users/me/tour
 * This person took or turned down the first-use tour, so it isn't offered again. They can
 * still start it from Help. Anyone signed in, for themselves.
 */
router.put('/me/tour', [
  auth(),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  await User.updateOne({ _id: req.user.id, tourSeenAt: { $exists: false } }, { $set: { tourSeenAt: new Date() } });
  responsePatterns.success(res, { tourSeen: true }, 'Tour noted');
}));

/**
 * GET /api/users/:id/analytics
 * Get user analytics (issues reported and resolved)
 */
router.get('/:id/analytics', [
  auth(['VIEW_USERS']),
  readOperationsLimiter,
  param('id').isMongoId().withMessage('Invalid user ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const userId = req.params.id;
  
  // Allow users to view their own analytics, admins can view anyone's
  if (userId !== req.user.id && !req.user.hasPermission('MANAGE_USERS')) {
    throw APIError.forbidden('You can only view your own analytics');
  }

  const user = await User.findById(userId).select('name email');
  if (!user) {
    throw APIError.notFound('User not found');
  }

  // Count issues reported by this user
  const issuesReported = await Issue.countDocuments({
    createdBy: userId
  });

  // Count issues resolved by this user
  const issuesResolved = await Issue.countDocuments({
    resolvedBy: userId,
    status: 'resolved'
  });

  logger.info('User analytics retrieved', {
    requestedBy: req.user.id,
    targetUserId: userId,
    issuesReported,
    issuesResolved
  });

  responsePatterns.success(res, {
    user: {
      _id: user._id,
      name: user.name,
      email: user.email
    },
    analytics: {
      issuesReported,
      issuesResolved
    }
  }, 'User analytics retrieved successfully');
}));

module.exports = router;