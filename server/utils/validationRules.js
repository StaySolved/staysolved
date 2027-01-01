// server/utils/validationRules.js - UPDATED FOR NEW SAFETY SYSTEM

const { check, body, param, query } = require('express-validator');
const mongoose = require('mongoose');

// ADDED: Import centralized file validation utilities
const { validateImageFile } = require('./fileUtils');

const {
  MIN_KEY, MIN_NAME, MIN_TITLE, MIN_DESCRIPTION_SHORT, MIN_DESCRIPTION_MEDIUM,
  MAX_KEY, MAX_NAME_SHORT, MAX_NAME_MEDIUM,
  MAX_DESCRIPTION_SHORT, MAX_DESCRIPTION_LONG,
  MIN_PASSWORD, MAX_REASON, MAX_NOTES, MAX_COMMENT,
  MIN_DURATION_MINUTES, MAX_DURATION_MINUTES,
} = require('../constants/textLimits');
const { MAX_TOTAL_UPLOAD_SIZE } = require('../constants/fileLimits');
const { SHIFT_KEYS } = require('../config/timezone.config');
const { isValidLanguage } = require('../constants/languages');
const { BELONGS_TO, KAIZEN_STATUS } = require('../constants/statusEnums');

// Helper function to validate MongoDB ObjectIDs
const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

// Helper function to validate dynamic role references
const validateRoleId = async (roleId) => {
  if (!roleId) return true; // Optional validation
  
  if (!isValidObjectId(roleId)) {
    throw new Error('Invalid role ID format');
  }
  
  try {
    const Role = mongoose.model('Role');
    const role = await Role.findById(roleId);
    if (!role) {
      throw new Error('Role not found');
    }
    if (role.deletedAt) {
      throw new Error('Role is not active');
    }
    return true;
  } catch (error) {
    throw new Error(`Role validation failed: ${error.message}`);
  }
};

// Helper function to validate array of role IDs
const validateRoleIdArray = async (roleIds) => {
  if (!Array.isArray(roleIds)) {
    throw new Error('Roles must be an array');
  }
  
  if (roleIds.length === 0) return true; // Empty array is valid
  
  // Check each role ID
  for (const roleId of roleIds) {
    if (!isValidObjectId(roleId)) {
      throw new Error(`Invalid role ID format: ${roleId}`);
    }
  }
  
  try {
    const Role = mongoose.model('Role');
    const roles = await Role.find({
      _id: { $in: roleIds },
      deletedAt: null
    });
    
    if (roles.length !== roleIds.length) {
      throw new Error('One or more roles not found or inactive');
    }
    
    return true;
  } catch (error) {
    throw new Error(`Role array validation failed: ${error.message}`);
  }
};

// Free text is text. A list crashed the check below ("value.match is not a function"), and an
// object was turned into the words "[object Object]" by .trim() and saved.
// It goes first in a rule, before anything changes the value.
const validateIsText = (value) => {
  if (value !== null && typeof value === 'object') throw new Error('Must be text');
  return true;
};

// Helper function to validate safe text (XSS prevention)
const validateSafeText = (value) => {
  if (!value) return true;
  validateIsText(value);
  
  // Check for script injection attempts
  if (/<script[^>]*>|javascript:|on\w+\s*=/i.test(value)) {
    throw new Error('Content contains potentially unsafe elements');
  }
  
  // Check for excessive HTML tags
  const htmlTagCount = (value.match(/<[^>]+>/g) || []).length;
  if (htmlTagCount > 3) {
    throw new Error('Content contains too much markup');
  }
  
  return true;
};

// Helper function to validate issue existence
const validateIssueExists = async (issueId) => {
  if (!isValidObjectId(issueId)) {
    throw new Error('Invalid issue ID format');
  }
  
  try {
    const Issue = mongoose.model('Issue');
    const issue = await Issue.findById(issueId);
    if (!issue) {
      throw new Error('Issue not found');
    }
    return true;
  } catch (error) {
    throw new Error(`Issue validation failed: ${error.message}`);
  }
};

// What a fix names is in the plant's lists and offered now (services/listService.js)
const validateDynamicRootCause = async (rootCause) => {
  if (!rootCause) return true; // Let other validators handle required check
  const offered = await require('../services/listService').entries('root_causes');
  if (!offered.some(entry => entry.key === rootCause)) throw new Error('Invalid root cause selected');
  return true;
};

const validateDynamicActionsTaken = async (actionsTaken) => {
  if (!actionsTaken || !Array.isArray(actionsTaken) || actionsTaken.length === 0) {
    return true; // Let other validators handle required check
  }
  const offered = new Set((await require('../services/listService').entries('actions_taken')).map(entry => entry.key));
  const invalidActions = actionsTaken.filter(action => !offered.has(action));
  if (invalidActions.length > 0) throw new Error(`Invalid action(s) selected: ${invalidActions.join(', ')}`);
  return true;
};

// Helper function to validate line name for station clients
const validateLineName = (lineName) => {
  if (!lineName) {
    throw new Error('Line name is required');
  }
  
  const trimmed = lineName.trim();
  
  if (trimmed.length < 1 || trimmed.length > 50) {
    throw new Error('Line name must be between 1 and 50 characters');
  }
  
  // Allow alphanumeric, hyphens, and underscores only
  if (!/^[a-zA-Z0-9\-_]+$/.test(trimmed)) {
    throw new Error('Line name can only contain letters, numbers, hyphens, and underscores');
  }
  
  return true;
};

// ADDED: Helper function to parse JSON for validation
const parseJSONField = (field) => {
  if (!field) return null;
  try {
    return typeof field === 'string' ? JSON.parse(field) : field;
  } catch (error) {
    return null;
  }
};

// A document's tags, sent in an upload's form as JSON text: a list of texts, or nothing.
// Anything else is the caller's mistake (400), not a server error.
const tagsFromForm = (field) => {
  if (field === undefined || field === null || field === '') return [];
  const tags = parseJSONField(field);
  if (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string')) {
    const { APIError } = require('./APIError');
    throw APIError.validation('Tags must be a list of words');
  }
  return tags;
};

// Common name validation function with consistent rules
const validateEntityName = (fieldName) => {
  return check(fieldName)
    .trim()
    .notEmpty().withMessage(`${fieldName} is required`)
    .isLength({ min: MIN_NAME, max: MAX_NAME_MEDIUM }).withMessage(`${fieldName} must be between ${MIN_NAME} and ${MAX_NAME_MEDIUM} characters`)
    // Letters and numbers of any language (Línea 2, Fräse 3, 2号线)
    .matches(/^[\p{L}\p{M}\p{N}\s\-'()[\]._#&]+$/u).withMessage(`${fieldName} can only contain letters, numbers, spaces, hyphens, and apostrophes`);
};

// Base validation rules for each entity
const validationRules = {
  user: {
    name: check('name')
      .trim()
      .notEmpty().withMessage('Name is required')
      .isLength({ min: MIN_NAME, max: MAX_NAME_SHORT }).withMessage('Name must be between 1 and 50 characters')
      .matches(/^[\p{L}\p{M}\s'-]+$/u).withMessage('Name can only contain letters, spaces, hyphens, and apostrophes'),
    
    email: check('email')
      .trim()
      .notEmpty().withMessage('Email is required')
      .isEmail().withMessage('Please enter a valid email address')
      .normalizeEmail(),

    // Signing in: an email, or a badge or employee number
    signInName: check('email')
      .trim()
      .notEmpty().withMessage('Enter your email or badge number')
      .isLength({ max: 254 }).withMessage('That is too long'),

    // A new person signs in with an email, or with a badge number when they have none
    emailOrBadge: check('email').custom((value, { req }) => {
      // A person on record who never signs in has neither
      if (req.body.noSignIn === true) {
        if (String(value || '').trim() || String(req.body.badgeNumber || '').trim() || req.body.password) throw new Error('A person with no sign-in has no email, badge number or password');
        return true;
      }
      const badge = String(req.body.badgeNumber || '').trim();
      if (badge) {
        if (String(value || '').trim()) throw new Error('Give an email or a badge number, not both');
        if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,29}$/.test(badge)) throw new Error('A badge number can hold letters, numbers, dots and dashes');
        return true;
      }
      if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(String(value || '').trim())) throw new Error('Enter an email address, or a badge number for someone without one');
      return true;
    }),

    // With a badge number: a PIN of 4 to 8 digits. With an email: a strong password
    passwordOrPin: field => check(field).custom((value, { req }) => {
      if (req.body.noSignIn === true) return true;
      const text = String(value || '');
      if (String(req.body.badgeNumber || '').trim() || req.body.pin === true) {
        if (!/^\d{4,8}$/.test(text)) throw new Error('A PIN is 4 to 8 digits');
        return true;
      }
      if (text.length < MIN_PASSWORD) throw new Error('Password must be at least 8 characters long');
      if (!/[a-z]/.test(text) || !/[A-Z]/.test(text) || !/[0-9]/.test(text) || !/[!@#$%^&*(),.?":{}|<>]/.test(text)) {
        throw new Error('Password needs a lowercase letter, an uppercase letter, a number and a special character');
      }
      return true;
    }),
    
    // Base password validation - used for LOGIN (existing users may have older passwords)
    password: check('password')
      .notEmpty().withMessage('Password is required'),
    
    // Strong password validation - extends base, used for NEW user registration only
    strongPassword: check('password')
      .notEmpty().withMessage('Password is required')
      .isLength({ min: MIN_PASSWORD }).withMessage('Password must be at least 8 characters long')
      .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
      .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
      .matches(/[0-9]/).withMessage('Password must contain at least one number')
      .matches(/[!@#$%^&*(),.?":{}|<>]/).withMessage('Password must contain at least one special character'),

    // New password validation - same strength rules but for 'newPassword' field (used in change-password)
    newPassword: check('newPassword')
      .notEmpty().withMessage('New password is required')
      .isLength({ min: MIN_PASSWORD }).withMessage('Password must be at least 8 characters long')
      .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
      .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
      .matches(/[0-9]/).withMessage('Password must contain at least one number')
      .matches(/[!@#$%^&*(),.?":{}|<>]/).withMessage('Password must contain at least one special character'),

    // UPDATED: Dynamic role validation instead of legacy ROLES
    dynamicRole: check('dynamicRole')
      .optional()
      .custom(validateRoleId)
      .withMessage('Invalid or inactive role selected'),
    
    additionalRoles: check('additionalRoles')
      .optional()
      .custom(validateRoleIdArray)
      .withMessage('Invalid additional roles provided'),

    // The shift the person usually works; empty for no fixed shift
    shift: body('shift')
      .optional({ values: 'null' })
      // Read when asked: the plant's shifts can change while the server runs
      .custom(value => value === '' || SHIFT_KEYS.includes(value))
      .withMessage('Pick one of the plant\'s shifts'),

    // The crew the person is in; empty for none. A person is in a crew or on a shift
    crew: body('crew')
      .optional({ values: 'null' })
      .custom(value => value === '' || isValidObjectId(value))
      .withMessage('Pick one of the plant\'s crews')
      .custom((value, { req }) => !(value && req.body.shift))
      .withMessage('A person is in a crew or on a shift, not both'),

    // The last day the account can be used; empty for no end
    endsOn: body('endsOn')
      .optional({ values: 'null' })
      .custom(value => value === '' || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value))
      .withMessage('An end date is a day'),

    // The person's language, e.g. "es"; empty for the plant's default
    language: body('language')
      .optional({ values: 'null' })
      .custom(value => value === '' || isValidLanguage(value))
      .withMessage('Pick a language from the list'),
    
    // Legacy role field validation (for backward compatibility during migration)
    role: check('role')
      .optional()
      .isString()
      .withMessage('Role must be a string')
      .custom(() => {
        // Accept any string value but log deprecation warning
        console.warn('DEPRECATED: Legacy role field used. Please use dynamicRole instead.');
        return true;
      })
  },

  // Role and Permission validation for admin operations
  role: {
    name: check('name')
      .trim()
      .notEmpty().withMessage('Role name is required')
      .isLength({ min: MIN_KEY, max: MAX_NAME_SHORT }).withMessage('Role name must be between 2 and 50 characters')
      .matches(/^[\p{L}\p{M}\s\-']+$/u).withMessage('Role name can only contain letters, spaces, hyphens, and apostrophes'),
    
    key: check('key')
      .trim()
      .notEmpty().withMessage('Role key is required')
      .isLength({ min: MIN_KEY, max: MAX_KEY }).withMessage('Role key must be between 2 and 50 characters')
      .matches(/^[A-Z_]+$/).withMessage('Role key must be uppercase letters and underscores only'),
    
    description: check('description')
      .trim()
      .notEmpty().withMessage('Role description is required')
      .isLength({ min: MIN_DESCRIPTION_MEDIUM, max: MAX_DESCRIPTION_SHORT }).withMessage('Description must be between 10 and 500 characters'),

    permissions: check('permissions')
      .isArray({ min: 1 }).withMessage('At least one permission is required')
      .custom((permissions) => {
        return permissions.every(permId => isValidObjectId(permId));
      })
      .withMessage('All permission IDs must be valid'),
    
    isActive: check('isActive')
      .optional()
      .isBoolean().withMessage('isActive must be a boolean')
  },

  permission: {
    name: check('name')
      .trim()
      .notEmpty().withMessage('Permission name is required')
      .isLength({ min: MIN_TITLE, max: MAX_NAME_MEDIUM }).withMessage('Permission name must be between 3 and 100 characters'),

    key: check('key')
      .trim()
      .notEmpty().withMessage('Permission key is required')
      .isLength({ min: MIN_TITLE, max: MAX_NAME_MEDIUM }).withMessage('Permission key must be between 3 and 100 characters')
      .matches(/^[A-Z_:]+$/).withMessage('Permission key must be uppercase letters, underscores, and colons only'),

    description: check('description')
      .trim()
      .notEmpty().withMessage('Permission description is required')
      .isLength({ min: MIN_DESCRIPTION_MEDIUM, max: MAX_DESCRIPTION_SHORT }).withMessage('Description must be between 10 and 500 characters'),
    
    category: check('category')
      .notEmpty().withMessage('Category is required')
      .isIn(['dashboard', 'lines', 'issues', 'users', 'reports', 'kaizen', 'sixs', 'analytics', 'safety', 'pm', 'smed', 'rankings', 'notifications', 'purchase'])
      .withMessage('Invalid permission category'),
    
    isActive: check('isActive')
      .optional()
      .isBoolean().withMessage('isActive must be a boolean'),
    
    isSystem: check('isSystem')
      .optional()
      .isBoolean().withMessage('isSystem must be a boolean')
  },

  line: {
    name: validateEntityName('name'),
    status: check('status')
      .optional()
      .isIn(['running', 'idle', 'changing_tooling', 'maintenance'])
      .withMessage('Invalid line status'),
    currentTooling: check('currentTooling')
      .optional()
      .custom(isValidObjectId)
      .withMessage('Invalid tooling ID format')
  },

  tooling: {
    name: validateEntityName('name'),
    associatedLines: check('associatedLines')
      .isArray()
      .withMessage('Associated lines must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid line ID format')
  },

  product: {
    name: validateEntityName('productName'),
    associatedToolings: check('associatedToolings')
      .isArray()
      .withMessage('Associated tooling must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid tooling ID format'),
    
    associatedLines: check('associatedLines')
      .isArray()
      .withMessage('Associated lines must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid line ID format')
  },

  // ENHANCED: Issue validation with centralized file validation
  issue: {
    description: check('description').custom(validateIsText)
      .trim()
      .notEmpty().withMessage('Description is required')
      // What is reported is the problem's name, and a plant may name one "Jam" or "Leak":
      // as short as a problem's name can be (it asked for five, and refused those)
      .isLength({ min: MIN_NAME, max: MAX_DESCRIPTION_SHORT }).withMessage('Description must be between 1 and 500 characters')
      .custom(validateSafeText),

    // Additional comments validation
    additionalComments: check('additionalComments').custom(validateIsText)
      .optional()
      .trim()
      .isLength({ max: MAX_DESCRIPTION_LONG }).withMessage('Additional comments must be 1000 characters or less')
      .custom(validateSafeText),

    // Edit reason validation
    editReason: check('editReason').custom(validateIsText)
      .optional()
      .trim()
      .isLength({ max: MAX_REASON }).withMessage('Edit reason must be 200 characters or less')
      .custom(validateSafeText),

    status: check('status')
      .isIn(['open', 'in_progress', 'resolved'])
      .withMessage('Status must be open, in_progress, or resolved'),
    
    // UPDATED: File attachments validation using centralized fileUtils
    attachments: check('attachments')
      .optional()
      .custom((value, { req }) => {
        if (req.files && req.files.length > 5) {
          throw new Error('Maximum 5 images allowed per issue');
        }
        
        if (req.files) {
          for (const file of req.files) {
            validateImageFile(file); // Use centralized validation from fileUtils
          }
          
          // Check total size
          const totalSize = req.files.reduce((sum, file) => sum + file.size, 0);
          if (totalSize > MAX_TOTAL_UPLOAD_SIZE) {
            throw new Error('Total file size must be 20MB or less');
          }
        }
        
        return true;
      }),
    
    resolution: {
      rootCause: check('resolution.rootCause')
        .if((value, { req }) => req.body.status === 'resolved')
        .notEmpty()
        .withMessage('Root cause is required when resolving an issue')
        .custom(validateDynamicRootCause)
        .withMessage('Invalid root cause selected'),

      actionsTaken: check('resolution.actionsTaken')
        .if((value, { req }) => req.body.status === 'resolved')
        .isArray({ min: 1 })
        .withMessage('At least one action taken must be selected')
        .custom(validateDynamicActionsTaken)
        .withMessage('Invalid action(s) selected'),

      additionalComments: check('resolution.additionalComments').custom(validateIsText)
        .optional()
        .isLength({ max: MAX_DESCRIPTION_SHORT })
        .withMessage('Additional comments cannot exceed 500 characters')
        .custom(validateSafeText)
    }
  },

  kaizen: {
    title: check('title')
      .trim()
      .notEmpty().withMessage('Title is required')
      .isLength({ min: MIN_TITLE, max: MAX_NAME_MEDIUM }).withMessage('Title must be between 3 and 100 characters')
      // A line of ordinary writing: any language, numbers and everyday punctuation
      .matches(/^[\p{L}\p{M}\p{N}\s\-'.,:;!?()/&#%+"°]+$/u).withMessage('Title contains invalid characters'),

    description: check('description')
      .trim()
      .notEmpty().withMessage('Description is required')
      .isLength({ min: MIN_DESCRIPTION_MEDIUM, max: MAX_DESCRIPTION_LONG }).withMessage('Description must be between 10 and 1000 characters'),
    
    impactArea: check('impactArea')
      .notEmpty().withMessage('Impact area is required')
      .custom((value) => require('../services/listService').offered('kaizen_impact_areas')(value))
      .withMessage('Invalid impact area'),
    
    expectedOutcome: check('expectedOutcome')
      .optional()
      .isLength({ max: MAX_DESCRIPTION_SHORT })
      .withMessage('Expected outcome cannot exceed 500 characters'),
    
    priorityLevel: check('priorityLevel')
      .optional()
      .isIn(['high', 'medium', 'low'])
      .withMessage('Invalid priority level'),
    
    status: check('status')
      .optional()
      .isIn(['pending', 'approved', 'in_progress', 'rejected'])
      .withMessage('Invalid status value')
  },

  // UPDATED: Aligned Safety System validations with pure data model
  safety: {
    incident: {
      // (the report form's own fields are checked by routes/safety.js, which reads its JSON)
      // Investigation validation
      investigation: {
        rootCause: check('rootCause')
          .notEmpty().withMessage('Root cause is required')
          .isIn([
            'unsafe_condition', 'equipment_failure', 'procedure_violation', 
            'inadequate_procedure', 'inadequate_training', 'human_error', 
            'ppe_issue', 'environmental_factor', 'other'
          ])
          .withMessage('Invalid root cause selected'),
        
        contributingFactors: check('contributingFactors')
          .optional()
          .isArray()
          .withMessage('Contributing factors must be an array')
          .custom((factors) => {
            const validFactors = [
              'fatigue', 'time_pressure', 'inadequate_lighting', 'weather_conditions',
              'equipment_maintenance', 'training_gaps', 'communication_failure',
              'workplace_organization', 'other'
            ];
            
            if (factors && factors.some(factor => !validFactors.includes(factor))) {
              throw new Error('Invalid contributing factor(s) selected');
            }
            
            return true;
          }),
        
        findings: check('findings')
          .trim()
          .notEmpty().withMessage('Investigation findings are required')
          .isLength({ min: MIN_DESCRIPTION_MEDIUM, max: MAX_DESCRIPTION_LONG }).withMessage('Findings must be between 10 and 1000 characters')
      },
      
      // Corrective action validation
      correctiveAction: {
        action: check('action')
          .trim()
          .notEmpty().withMessage('Action description is required')
          .isLength({ min: MIN_DESCRIPTION_SHORT, max: MAX_DESCRIPTION_SHORT }).withMessage('Action description must be between 5 and 500 characters'),
        
        type: check('type')
          .notEmpty().withMessage('Action type is required')
          .custom((value) => require('../services/listService').offered('corrective_action_kinds')(value))
          .withMessage('Invalid action type selected'),
        
        assignedTo: check('assignedTo')
          .notEmpty().withMessage('Assigned person is required')
          .custom(isValidObjectId)
          .withMessage('Invalid assigned user ID'),
        
        targetDate: check('targetDate')
          .notEmpty().withMessage('Target date is required')
          .isISO8601()
          .withMessage('Invalid target date format')
          .custom((value) => {
            const targetDate = new Date(value);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            if (targetDate < today) {
              throw new Error('Target date cannot be in the past');
            }
            
            return true;
          })
      },
      
      // Type-specific details validation
      damageDetails: {
        equipmentAffected: check('damageDetails.equipmentAffected')
          .custom((value, { req }) => {
            const incidentTypes = parseJSONField(req.body.incidentTypes) || [];
            if (incidentTypes.includes('property_damage') && !value?.trim()) {
              throw new Error('Equipment affected is required for property damage incidents');
            }
            return true;
          })
      },
      
      environmental: {
        materialInvolved: check('environmentalDetails.materialInvolved')
          .custom((value, { req }) => {
            const types = parseJSONField(req.body.incidentTypes) || [];
            if (types.includes('environmental') && !value?.trim()) {
              throw new Error('Material involved is required for environmental incidents');
            }
            return true;
          }),
        
        environmentalImpact: check('environmentalDetails.environmentalImpact')
          .optional()
          .isIn(['contained', 'soil_contamination', 'water_contamination', 'air_emission'])
          .withMessage('Invalid environmental impact type')
      },
      
      security: {
        incidentType: check('securityDetails.incidentType')
          .custom((value, { req }) => {
            const types = parseJSONField(req.body.incidentTypes) || [];
            if (types.includes('security')) {
              if (!value) {
                throw new Error('Security incident type is required for security incidents');
              }
              const validTypes = ['unauthorized_access', 'theft', 'vandalism', 'workplace_violence', 'other'];
              if (!validTypes.includes(value)) {
                throw new Error('Invalid security incident type');
              }
            }
            return true;
          })
      },
      
      fireDetails: {
        extinguisherType: check('fireDetails.extinguisherType')
          .custom((value, { req }) => {
            const incidentTypes = parseJSONField(req.body.incidentTypes) || [];
            const fireDetails = parseJSONField(req.body.fireDetails) || {};
            if (incidentTypes.includes('fire') && fireDetails.extinguisherUsed && !value) {
              throw new Error('Extinguisher type is required if an extinguisher was used');
            }
            return true;
          })
      },
    }
  },

};

// Validation chain combinations for different operations
// What a form says an issue belongs to (services/belongsToService.js): a kind, and the id of
// the thing where the kind is not the line itself
const belongsToRules = [
  check('belongsToKind').optional().isIn(BELONGS_TO.values).withMessage('What it belongs to is the line, a station, a tooling, a product, something else in the plant, or one of the plant\'s own choices'),
  check('belongsToId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid id for what it belongs to')
];

const validationChains = {
  // User operations - UPDATED for dynamic roles
  createUser: [
    validationRules.user.name,
    validationRules.user.emailOrBadge,
    validationRules.user.passwordOrPin('password'),  // a strong password, or a PIN with a badge number
    validationRules.user.dynamicRole,
    validationRules.user.shift,
    validationRules.user.crew,
    validationRules.user.endsOn,
    validationRules.user.language
  ],

  updateUser: [
    validationRules.user.name.optional(),
    validationRules.user.email.optional(),
    validationRules.user.dynamicRole.optional(),
    validationRules.user.additionalRoles.optional(),
    validationRules.user.shift,
    validationRules.user.crew,
    validationRules.user.endsOn,
    validationRules.user.language
  ],

  loginUser: [
    validationRules.user.signInName,
    validationRules.user.password,  // Base validation - existing users may have older passwords
    body('rememberMe').optional().isBoolean().withMessage('rememberMe must be a boolean')
  ],

  changePassword: [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    validationRules.user.newPassword
  ],

  adminResetPassword: [
    body('userId').notEmpty().withMessage('User ID is required').isMongoId().withMessage('Invalid user ID'),
    // pin: true when resetting a badge user's PIN (the route checks it matches the person)
    validationRules.user.passwordOrPin('newPassword')
  ],

  // Role and Permission operations
  createRole: [
    validationRules.role.name,
    validationRules.role.key,
    validationRules.role.description,
    validationRules.role.permissions,
    validationRules.role.isActive
  ],

  updateRole: [
    validationRules.role.name.optional(),
    validationRules.role.key.optional(),
    validationRules.role.description.optional(),
    validationRules.role.permissions.optional(),
    validationRules.role.isActive.optional()
  ],

  createPermission: [
    validationRules.permission.name,
    validationRules.permission.key,
    validationRules.permission.description,
    validationRules.permission.category,
    validationRules.permission.isActive,
    validationRules.permission.isSystem
  ],

  updatePermission: [
    validationRules.permission.name.optional(),
    validationRules.permission.description.optional(),
    validationRules.permission.category.optional(),
    validationRules.permission.isActive.optional()
  ],

  assignRoleToUser: [
    check('userId')
      .custom(isValidObjectId)
      .withMessage('Invalid user ID format'),
    check('roleId')
      .custom(validateRoleId)
      .withMessage('Invalid or inactive role ID'),
    check('assignedBy')
      .custom(isValidObjectId)
      .withMessage('Invalid assignedBy user ID')
  ],

  // Line operations
  createOrUpdateLine: [
    validateEntityName('name'),
    // Its kind (a type of the tree of role "line") and the node it sits under (null: the top)
    body('typeId').optional().custom(isValidObjectId).withMessage('Invalid kind'),
    body('parentId').optional({ nullable: true }).custom(isValidObjectId).withMessage('Invalid place')
  ],

  validateLineId: [
    param('lineId')
      .custom(isValidObjectId)
      .withMessage('Invalid line ID format')
  ],

  // Tooling operations
  createOrUpdateTooling: [
    validateEntityName('name'),
    // The lines it fits; none is allowed (a die on the rack that fits nothing yet)
    body('associatedLines')
      .optional()
      .isArray()
      .withMessage('Associated lines must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid line ID format')
  ],

  // Product operations
  createOrUpdateProduct: [
    validateEntityName('productName'),
    // Tooling is optional: many lines run none. Its lines are picked on the product.
    body('associatedToolings')
      .optional()
      .isArray()
      .withMessage('Associated tooling must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid tooling ID format'),
    body('associatedLines')
      .optional()
      .isArray()
      .withMessage('Associated lines must be an array')
      .custom((value) => value.every(isValidObjectId))
      .withMessage('Invalid line ID format')
  ],

  // Issue operations
  createIssue: [
    validationRules.issue.description,
    validationRules.issue.additionalComments,
    validationRules.issue.attachments,
    body('stationId')
      .optional({ checkFalsy: true })
      .isMongoId().withMessage('Invalid station')
  ],

  updateIssue: [
    validationRules.issue.description.optional(),
    validationRules.issue.additionalComments,
    validationRules.issue.editReason,
    validationRules.issue.attachments
  ],

  updateIssueStatus: [
    validationRules.issue.status,
    validationRules.issue.resolution.rootCause,
    validationRules.issue.resolution.actionsTaken,
    validationRules.issue.resolution.additionalComments,
    // "This is a temporary fix", what the proper fix needs, and "this makes the temporary
    // fix that is in place permanent" (true or "true": the form with photos sends text)
    check('resolution.isTemporary').optional().isBoolean().withMessage('Temporary fix must be yes or no'),
    check('resolution.temporaryNeeds').custom(validateIsText)
      .optional()
      .isLength({ max: MAX_REASON }).withMessage('What the proper fix needs must be 200 characters or less')
      .custom(validateSafeText),
    check('makesPermanent').optional().isBoolean().withMessage('Makes permanent must be yes or no'),
    ...belongsToRules
  ],

  // Correcting a recorded fix: the whole fix again, and why (routes/lineManagement.js)
  correctFix: [
    check('resolution.rootCause')
      .notEmpty().withMessage('Root cause is required')
      .custom(validateDynamicRootCause).withMessage('Invalid root cause selected'),
    check('resolution.actionsTaken')
      .isArray({ min: 1 }).withMessage('At least one action taken must be selected')
      .custom(validateDynamicActionsTaken).withMessage('Invalid action(s) selected'),
    validationRules.issue.resolution.additionalComments,
    check('reason').custom(validateIsText)
      .trim()
      .notEmpty().withMessage('Say why the fix is being corrected')
      .isLength({ max: MAX_REASON }).withMessage('The reason must be 200 characters or less')
      .custom(validateSafeText),
    ...belongsToRules
  ],

  // Work note validation
  addWorkNote: [
    check('text').custom(validateIsText)
      .trim()
      .notEmpty().withMessage('Note text is required')
      .isLength({ min: MIN_NAME, max: MAX_NOTES }).withMessage('Note must be between 1 and 500 characters')
      .custom(validateSafeText)
  ],

  // Waiting for parts: which part, in a few words (optional)
  startPartsWait: [
    check('note').custom(validateIsText)
      .optional()
      .trim()
      .isLength({ max: MAX_REASON }).withMessage('The note must be 200 characters or less')
      .custom(validateSafeText),
    // One of the plant's kinds of wait (checked against the list by the route)
    check('kind').optional({ values: 'falsy' }).isString().matches(/^[a-z0-9_]{1,60}$/).withMessage('That is not a kind of wait'),
    check('expectedAt').optional({ values: 'falsy' }).isISO8601().withMessage('Say when it is expected as a date and time')
  ],

  // Monitoring validation
  startMonitoring: [
    check('fixApplied').custom(validateIsText)
      .trim()
      .notEmpty().withMessage('Fix description is required')
      .isLength({ min: MIN_NAME, max: MAX_NOTES }).withMessage('Fix description must be between 1 and 500 characters')
      .custom(validateSafeText),
    check('expectedMinutes')
      .optional()
      .isInt({ min: MIN_DURATION_MINUTES, max: MAX_DURATION_MINUTES }).withMessage('Expected time must be between 1 and 480 minutes')
  ],

  markMonitoringIneffective: [
    check('reason').custom(validateIsText)
      .trim()
      .notEmpty().withMessage('Reason is required')
      .isLength({ min: MIN_NAME, max: MAX_NOTES }).withMessage('Reason must be between 1 and 500 characters')
      .custom(validateSafeText)
  ],

  // Issue ID validation
  validateIssueId: [
    param('issueId')
      .custom(validateIssueExists)
      .withMessage('Invalid issue ID')
  ],

  // Priority related validations
  validatePriorityParams: [
    param('lineId')
      .exists()
      .withMessage('Line ID is required')
      .custom(isValidObjectId)
      .withMessage('Invalid line ID format'),
    query('date')
      .optional()
      .isISO8601()
      .withMessage('Invalid date format')
  ],

  // Message validation for AI chat
  validateMessage: [
    body('message')
      .trim()
      .notEmpty()
      .withMessage('Message cannot be empty')
      .isLength({ max: MAX_COMMENT })
      .withMessage('Message cannot exceed 500 characters')
  ],

  validateOptionalLineId: [
    query('lineId')
      .optional()
      .custom((value) => {
        if (value === 'all' || value === '' || !value) return true;
        return isValidObjectId(value);
      })
      .withMessage('Invalid line ID format')
  ],

  validateAnalyticsParams: [
    param('type')
      .isIn(['lines', 'issues', 'audits', 'workOrders', 'inventory'])
      .withMessage('Invalid analytics type'),
      
    query('groupBy')
      .optional()
      .isIn(['day', 'week', 'month'])
      .withMessage('Invalid grouping parameter')
      .default('day'),
      
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100')
      .default(30),
      
    query('category')
      .optional()
      .isIn(['performance', 'issues', 'maintenance', 'quality'])
      .withMessage('Invalid category selection')
  ],

  exportAnalytics: [
    body('format')
      .isIn(['csv', 'xlsx', 'json'])
      .withMessage('Invalid export format'),
      
    body('filters')
      .optional()
      .isObject()
      .withMessage('Filters must be an object'),
      
    body('dateRange')
      .optional()
      .isObject()
      .custom((value) => {
        if (value.start && value.end) {
          const start = new Date(value.start);
          const end = new Date(value.end);
          if (isNaN(start.getTime()) || isNaN(end.getTime())) {
            throw new Error('Invalid date format');
          }
          if (end <= start) {
            throw new Error('End date must be after start date');
          }
          const daysDiff = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
          if (daysDiff > 90) {
            throw new Error('Date range cannot exceed 90 days');
          }
        }
        return true;
      })
      .withMessage('Invalid date range')
  ],

  // 6S Validation
  
  validateId: [
    param('id')
      .isMongoId()
      .withMessage('Invalid ID format')
  ],

  // Kaizen operations
  getKaizens: [
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('sortBy')
      .optional()
      .isIn(['createdAt', 'priorityLevel', 'votes.total'])
      .withMessage('Invalid sort field'),
    query('sortOrder')
      .optional()
      .isIn(['asc', 'desc'])
      .withMessage('Invalid sort order'),
    query('status')
      .optional()
      // (every status a kaizen can have: "completed" was left out, so the list could never show the done ones)
      .isIn(KAIZEN_STATUS.values)
      .withMessage('Invalid status filter'),
    // (any key: a list entry that was switched off still filters what used it)
    query('impactArea')
      .optional()
      .isLength({ max: 80 }).matches(/^[a-z0-9_]+$/)
      .withMessage('Invalid impact area filter')
  ],

  createKaizen: [
    validationRules.kaizen.title,
    validationRules.kaizen.description,
    validationRules.kaizen.impactArea,
    validationRules.kaizen.expectedOutcome,
    validationRules.kaizen.priorityLevel
  ],

  updateKaizenStatus: [
    param('id')
        .custom(isValidObjectId)
        .withMessage('Invalid Kaizen ID'),
    body('status')
        .isIn(['approved', 'in_progress', 'completed', 'rejected'])
        .withMessage('Invalid status')
  ],

  voteKaizen: [
      param('id')
          .custom(isValidObjectId)
          .withMessage('Invalid Kaizen ID'),
      body('voteType')
          .isIn(['like', 'love', 'dislike'])
          .withMessage('Invalid vote type')
  ],

  submitPMCompletion: [
    param('areaId').custom(isValidObjectId).withMessage('Invalid PM area ID'),
    check('tasks').isArray().withMessage('Tasks are required'),
    check('tasks.*.taskId').custom(isValidObjectId).withMessage('Invalid task ID'),
    check('tasks.*.completed').isBoolean().withMessage('Completed status must be boolean'),
    check('tasks.*.imageUrl').optional().isURL().withMessage('Invalid image URL'),
    check('tasks.*.notes').optional().trim().isLength({ max: MAX_NOTES }).withMessage('Notes cannot exceed 500 characters')
  ],

  createProblem: [
    body('problemName')
      .trim()
      .notEmpty().withMessage('Problem name is required')
      .isLength({ min: MIN_NAME, max: MAX_NAME_MEDIUM }).withMessage('Problem name must be between 1 and 100 characters'),
    body('isQualityRelated')
      .optional()
      .isBoolean().withMessage('isQualityRelated must be a boolean')
  ],

  updateProblem: [
    param('problemId')
      .custom(isValidObjectId).withMessage('Invalid problem ID'),
    body('problemName')
      .optional()
      .trim()
      .isLength({ min: MIN_NAME, max: MAX_NAME_MEDIUM }).withMessage('Problem name must be between 1 and 100 characters'),
    body('isQualityRelated')
      .optional()
      .isBoolean().withMessage('isQualityRelated must be a boolean'),
    body('isActive')
      .optional()
      .isBoolean().withMessage('isActive must be a boolean')
  ],

  bulkCreateProblems: [
    body('problems')
      .isArray({ min: 1 }).withMessage('Problems must be an array with at least one item')
      .custom((problems) => {
        return problems.every(p => typeof p === 'string' && p.trim().length > 0);
      }).withMessage('All problems must be non-empty strings')
  ],

  pagination: [
      query('page')
          .optional()
          .isInt({ min: 1 })
          .withMessage('Page must be a positive integer'),
      query('limit')
          .optional()
          .isInt({ min: 1, max: 100 })
          .withMessage('Limit must be between 1 and 100'),
      query('sortField')
          .optional()
          .isString()
          .withMessage('Sort field must be a string'),
      query('sortOrder')
          .optional()
          .isIn(['asc', 'desc'])
          .withMessage('Sort order must be either asc or desc')
  ],

  // Get purchase request statistics
  getPurchaseStats: [
    query('startDate')
      .optional()
      .isISO8601().withMessage('Invalid start date format'),
    query('endDate')
      .optional()
      .isISO8601().withMessage('Invalid end date format')
      .custom((endDate, { req }) => {
        if (req.query.startDate && endDate) {
          const start = new Date(req.query.startDate);
          const end = new Date(endDate);
          if (end <= start) {
            throw new Error('End date must be after start date');
          }
          const daysDiff = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
          if (daysDiff > 365) {
            throw new Error('Date range cannot exceed 365 days');
          }
        }
        return true;
      })
  ]
};

// Safety Incident validation chains - CLEANED UP AND ALIGNED
const SafetyValidationChains = {
  addIncidentInvestigation: [
    validationRules.safety.incident.investigation.rootCause,
    validationRules.safety.incident.investigation.contributingFactors,
    validationRules.safety.incident.investigation.findings
  ],

  addCorrectiveAction: [
    validationRules.safety.incident.correctiveAction.action,
    validationRules.safety.incident.correctiveAction.type,
    validationRules.safety.incident.correctiveAction.assignedTo,
    validationRules.safety.incident.correctiveAction.targetDate
  ],

  updateCorrectiveAction: [
    check('status')
      .isIn(['open', 'done', 'verified'])
      .withMessage('Invalid status'),
    
    check('completedDate')
      .optional()
      .isISO8601()
      .withMessage('Invalid completion date format'),
    
    check('effectiveness')
      .optional()
      .isIn(['effective', 'partially_effective', 'ineffective'])
      .withMessage('Invalid effectiveness rating'),
    
    check('notes')
      .optional()
      .trim()
      .isLength({ max: MAX_DESCRIPTION_LONG })
      .withMessage('Notes cannot exceed 1000 characters')
  ],

  bulkStatusUpdate: [
    body('incidentIds')
      .isArray({ min: 1 })
      .withMessage('Incident IDs array is required')
      .custom((ids) => {
        return ids.every(id => isValidObjectId(id));
      })
      .withMessage('All incident IDs must be valid'),
    
    body('status')
      .isIn(['reported', 'under_investigation', 'action_required', 'monitored'])
      .withMessage('Invalid status for bulk update'),
    
    body('notes')
      .optional()
      .trim()
      .isLength({ max: MAX_NOTES })
      .withMessage('Notes cannot exceed 500 characters')
  ],

  searchIncidents: [
    query('q')
      .optional()
      .trim()
      .isLength({ min: MIN_NAME, max: MAX_NAME_MEDIUM })
      .withMessage('Search query must be between 1 and 100 characters'),
    
    query('type')
      .optional()
      .isIn(['injury', 'near_miss', 'property_damage', 'environmental', 'security', 'fire'])
      .withMessage('Invalid incident type filter'),
    
    query('status')
      .optional()
      .isIn(['reported', 'under_investigation', 'action_required', 'monitored', 'closed'])
      .withMessage('Invalid status filter'),
    
    query('department')
      .optional()
      .trim()
      .isLength({ max: MAX_NAME_MEDIUM })
      .withMessage('Department filter cannot exceed 100 characters'),
    
    query('dateFrom')
      .optional()
      .isISO8601()
      .withMessage('Invalid dateFrom format'),
    
    query('dateTo')
      .optional()
      .isISO8601()
      .withMessage('Invalid dateTo format')
      .custom((dateTo, { req }) => {
        if (req.query.dateFrom && dateTo) {
          const from = new Date(req.query.dateFrom);
          const to = new Date(dateTo);
          if (to <= from) {
            throw new Error('dateTo must be after dateFrom');
          }
        }
        return true;
      }),
    
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100')
  ],

  getIncidentStats: [
    query('period')
      .optional()
      .isInt({ min: 1, max: 365 })
      .withMessage('Period must be between 1 and 365 days')
  ],

  exportSafetyAnalytics: [
    body('format')
      .isIn(['csv', 'xlsx', 'pdf'])
      .withMessage('Invalid export format. Must be csv, xlsx, or pdf'),
    
    body('startDate')
      .optional()
      .isISO8601()
      .withMessage('Invalid start date format'),
    
    body('endDate')
      .optional()
      .isISO8601()
      .withMessage('Invalid end date format')
      .custom((endDate, { req }) => {
        if (req.body.startDate && endDate) {
          const start = new Date(req.body.startDate);
          const end = new Date(endDate);
          if (end <= start) {
            throw new Error('End date must be after start date');
          }
          const daysDiff = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
          if (daysDiff > 365) {
            throw new Error('Date range cannot exceed 365 days');
          }
        }
        return true;
      }),
    
    body('filters')
      .optional()
      .isObject()
      .withMessage('Filters must be an object')
  ]
};

// ============= CHANGE MANAGEMENT EVIDENCE =============
// Reusable validators for mandatory change justification on production-critical operations

const requiredReason = body('reason')
  .trim()
  .notEmpty().withMessage('Reason for change is required')
  .isLength({ min: MIN_DESCRIPTION_SHORT, max: MAX_DESCRIPTION_SHORT }).withMessage('Reason must be 5-500 characters');

const optionalReason = body('reason')
  .optional()
  .trim()
  .isLength({ max: MAX_DESCRIPTION_SHORT }).withMessage('Reason must be 500 characters or fewer');

module.exports = {
  validationRules,
  validationChains,
  belongsToRules,
  SafetyValidationChains,
  isValidObjectId,
  validateEntityName,
  validateRoleId,
  validateRoleIdArray,
  validateIsText,
  validateSafeText,
  validateIssueExists,
  validateLineName,
  parseJSONField,
  tagsFromForm,
  validateDynamicRootCause,
  validateDynamicActionsTaken,
  requiredReason,
  optionalReason
};