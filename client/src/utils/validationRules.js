// client/src/utils/validationRules.js
// Messages come from locales/<language>/validation.json. Rules for screens not
// translated yet still pass English field names to the helpers.
import i18n from '../i18n';
import { MAX_IMAGE_SIZE, MAX_TOTAL_UPLOAD_SIZE, MAX_FILES_PER_UPLOAD } from '../constants/fileLimits';
import { SHIFT_KEYS } from '../constants/facility';

// A validation message in the person's language
const tr = (key, values) => i18n.t(`validation:${key}`, values);
// A field's name for those messages, e.g. field('email') -> "Email"
const field = key => tr(`fields.${key}`);

// Helper regex patterns
const patterns = {
  // Letters in any language (José, Nguyễn), spaces, hyphens and apostrophes
  name: /^[\p{L}\p{M}\s'-]+$/u,
  // Letters and numbers of any language, as the server allows
  productName: /^[\p{L}\p{M}\p{N}\s\-'()[\]._#&]+$/u,
  toolingName: /^[\p{L}\p{M}\p{N}\s\-'()[\]._#&]+$/u,
  lineName: /^[\p{L}\p{M}\p{N}\s\-'()[\]._#&]+$/u,
  email: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
  nonEmpty: /\S+/,
  safeHtml: /^[^<>]*$/,
  dateFormat: /^\d{4}-\d{2}-\d{2}$/,
  timeFormat: /^([01]?\d|2[0-3]):[0-5]\d$/,
  objectId: /^[0-9a-fA-F]{24}$/,
  incidentNumber: /^SI-\d{4}-\d{4}$/,
  // A line of ordinary writing: any language, numbers and everyday punctuation
  pmTaskDescription: /^[\p{L}\p{M}\p{N}\s\-'.,:;!?()/&#%+"°]+$/u,
};

// Common validation functions
const validateRequired = (value, fieldName) => {
  if (!value || !value.toString().trim()) {
    return tr('required', { field: fieldName });
  }
  return null;
};

const validateLength = (value, fieldName, min, max) => {
  const length = value?.toString().trim().length || 0;
  if (length < min) {
    return tr('tooShort', { field: fieldName, min });
  }
  if (length > max) {
    return tr('tooLong', { field: fieldName, max });
  }
  return null;
};

const validatePattern = (value, pattern, message) => {
  if (!pattern.test(value)) {
    return message;
  }
  return null;
};

// Array validation
const arrayRequired = (array, fieldName) => {
  if (!Array.isArray(array) || array.length === 0) {
    return tr('selectAtLeastOne', { field: fieldName });
  }
  return null;
};

// Date validation
const validateDate = (date, allowPast = false) => {
  if (!date) return i18n.t('validation:rules.dateIsRequired');
  
  const dateObj = new Date(date);
  if (isNaN(dateObj.getTime())) {
    return i18n.t('validation:rules.invalidDateFormat');
  }
  
  if (!allowPast && dateObj < new Date()) {
    return i18n.t('validation:rules.dateCannotBeInThe');
  }
  
  return null;
};

const analyticsValidation = {
  dateRange: (value) => {
    const days = parseInt(value);
    if (isNaN(days) || days < 1 || days > 90) {
      return i18n.t('validation:rules.dateRangeMustBeBetween');
    }
    return null;
  },

  shift: (value) => {
    // Read when asked: the plant's shifts load after sign-in and can change
    if (value !== 'all' && !SHIFT_KEYS.includes(value)) {
      return i18n.t('validation:rules.invalidShiftSelection');
    }
    return null;
  },

  lineId: (value) => {
    if (value !== 'all' && !patterns.objectId.test(value)) {
      return i18n.t('validation:rules.invalidLineIdFormat');
    }
    return null;
  },

  groupBy: (value) => {
    const validGroupings = ['day', 'week', 'month'];
    if (value && !validGroupings.includes(value)) {
      return i18n.t('validation:rules.invalidGroupingParameter');
    }
    return null;
  }
};

// Entity-specific validation rules
const validationRules = {
  // Problem/Issue validation
  problemDescription: (value) => {
    const required = validateRequired(value, field('problemDescription'));
    if (required) return required;

    const length = validateLength(value, field('problemDescription'), 3, 500);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      tr('invalidCharacters', { field: field('problemDescription') })
    );
  },

  // ADDED: Issue-specific validation functions to fix the runtime error
  issueDescription: (value) => {
    const required = validateRequired(value, field('issueDescription'));
    if (required) return required;

    const length = validateLength(value, field('issueDescription'), 5, 500);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      tr('invalidCharacters', { field: field('issueDescription') })
    );
  },

  issueComments: (value) => {
    if (!value) return null; // Optional field
    
    const length = validateLength(value, field('additionalComments'), 0, 1000);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      tr('commentsInvalid')
    );
  },

  imageFiles: (files) => {
    if (!files || files.length === 0) return null; // Optional

    if (files.length > MAX_FILES_PER_UPLOAD) {
      return tr('tooManyImages', { max: MAX_FILES_PER_UPLOAD });
    }

    const totalSize = files.reduce((sum, file) => sum + file.size, 0);
    if (totalSize > MAX_TOTAL_UPLOAD_SIZE) {
      return tr('imagesTooLarge', { mb: MAX_TOTAL_UPLOAD_SIZE / (1024 * 1024) });
    }

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        return tr('imagesOnly');
      }
      if (file.size > MAX_IMAGE_SIZE) {
        return tr('imageTooLarge', { name: file.name, mb: MAX_IMAGE_SIZE / (1024 * 1024) });
      }
    }

    return null;
  },

  lineIssueForm: (data) => {
    const errors = {};
    
    // Primary description is required
    if (data.description !== undefined) {
      const descError = validationRules.issueDescription(data.description);
      if (descError) errors.description = descError;
    }
    
    // Additional comments are optional but validated if present
    if (data.additionalComments) {
      const commentsError = validationRules.issueComments(data.additionalComments);
      if (commentsError) errors.additionalComments = commentsError;
    }
    
    // File validation
    if (data.files) {
      const filesError = validationRules.imageFiles(data.files);
      if (filesError) errors.files = filesError;
    }
    
    return Object.keys(errors).length > 0 ? errors : null;
  },

  description: (value) => {
    const required = validateRequired(value, field('description'));
    if (required) return required;

    const length = validateLength(value, field('description'), 1, 500);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      tr('invalidCharacters', { field: field('description') })
    );
  },

  // User validation
  name: (value) => {
    const required = validateRequired(value, field('name'));
    if (required) return required;

    const length = validateLength(value, field('name'), 1, 50);
    if (length) return length;

    return validatePattern(
      value,
      patterns.name,
      tr('nameLetters')
    );
  },

  email: (value) => {
    const required = validateRequired(value, field('email'));
    if (required) return required;

    return validatePattern(
      value,
      patterns.email,
      tr('validEmail')
    );
  },

  password: (value) => {
    const required = validateRequired(value, field('password'));
    if (required) return required;

    return validateLength(value, field('password'), 6, 100);
  },

  strongPassword: (value) => {
    const required = validateRequired(value, field('password'));
    if (required) return required;
    const lengthError = validateLength(value, field('password'), 8, 100);
    if (lengthError) return lengthError;
    if (!/[a-z]/.test(value)) return tr('lowercase');
    if (!/[A-Z]/.test(value)) return tr('uppercase');
    if (!/[0-9]/.test(value)) return tr('number');
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(value)) return tr('special');
    return null;
  },

  // Line validation
  // label: the plant's word (usePlantTerms), e.g. terms.line
  lineName: (value, label = i18n.t('validation:rules.line')) => {
    const required = validateRequired(value, i18n.t('validation:rules.name', { label }));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.name', { label }), 1, 100);
    if (length) return length;

    return validatePattern(
      value,
      patterns.lineName,
      i18n.t('validation:rules.nameCanOnlyContainLetters', { label })
    );
  },

  // Tooling validation
  // label: the plant's word (usePlantTerms), e.g. terms.tooling
  toolingName: (value, label = i18n.t('validation:rules.tooling')) => {
    const required = validateRequired(value, i18n.t('validation:rules.name', { label }));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.name', { label }), 1, 100);
    if (length) return length;

    return validatePattern(
      value,
      patterns.toolingName,
      i18n.t('validation:rules.nameCanOnlyContainLetters', { label })
    );
  },

  // Product validation
  // label: the plant's word (usePlantTerms), e.g. terms.product
  productName: (value, label = i18n.t('validation:rules.product')) => {
    const required = validateRequired(value, i18n.t('validation:rules.name', { label }));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.name', { label }), 1, 100);
    if (length) return length;

    return validatePattern(
      value,
      patterns.productName,
      i18n.t('validation:rules.nameCanOnlyContainLetters', { label })
    );
  },

  analytics: {
    dateRange: (value) => analyticsValidation.dateRange(value),
    shift: (value) => analyticsValidation.shift(value),
    lineId: (value) => analyticsValidation.lineId(value),
    groupBy: (value) => analyticsValidation.groupBy(value),
    validateFilters: (filters) => {
      const errors = {};
      
      if (filters.dateRange) {
        const dateRangeError = analyticsValidation.dateRange(filters.dateRange);
        if (dateRangeError) errors.dateRange = dateRangeError;
      }

      if (filters.shift) {
        const shiftError = analyticsValidation.shift(filters.shift);
        if (shiftError) errors.shift = shiftError;
      }

      if (filters.lineId) {
        const lineError = analyticsValidation.lineId(filters.lineId);
        if (lineError) errors.lineId = lineError;
      }

      if (filters.groupBy) {
        const groupError = analyticsValidation.groupBy(filters.groupBy);
        if (groupError) errors.groupBy = groupError;
      }

      return Object.keys(errors).length > 0 ? errors : null;
    }
  },

  // 6S validation rules
  sixSArea: (value) => {
    const required = validateRequired(value, i18n.t('validation:rules.areaName'));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.areaName'), 1, 100);
    if (length) return length;

    return validatePattern(
      value,
      patterns.lineName,
      i18n.t('validation:rules.areaNameCanOnlyContain2')
    );
  },

  sixSDescription: (value) => {
    const required = validateRequired(value, i18n.t('validation:rules.description'));
    if (required) return required;

    return validateLength(value, i18n.t('validation:rules.description'), 1, 500);
  },

  sixSQuestion: (value) => {
    const required = validateRequired(value, i18n.t('validation:rules.question'));
    if (required) return required;

    return validateLength(value, i18n.t('validation:rules.question'), 1, 500);
  },

  sixSCategory: (value) => {
    const validCategories = [
      'sort',
      'set_in_order',
      'shine',
      'standardize',
      'sustain',
      'safety'
    ];

    if (!validCategories.includes(value)) {
      return i18n.t('validation:rules.pleaseSelectAValidCategory');
    }
    return null;
  },

  
  dateRange: (value) => {
    const validRanges = [3, 6, 12];
    if (!validRanges.includes(Number(value))) {
      return i18n.t('validation:rules.pleaseSelectAValidDate');
    }
    return null;
  },

  // Kaizen validation
  title: (value) => {
    const required = validateRequired(value, i18n.t('validation:rules.title'));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.title'), 3, 100);
    if (length) return length;

    return validatePattern(
      value,
      /^[\p{L}\p{M}\p{N}\s\-'.,:;!?()/&#%+"°]+$/u,
      i18n.t('validation:rules.titleCanOnlyContainLetters')
    );
  },

  // (one of the plant's impact areas: the form offers them, the server checks the choice)
  impactArea: (value) => {
    if (!value) {
      return i18n.t('validation:rules.pleaseSelectAValidImpact');
    }
    return null;
  },

  expectedOutcome: (value) => {
    if (!value) return null; // Optional field

    const length = validateLength(value, i18n.t('validation:rules.expectedOutcome'), 0, 500);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      i18n.t('validation:rules.expectedOutcomeContainsInvalidCharacters')
    );
  },

  // Message validation for AI chat
  chatMessage: (value) => {
    const required = validateRequired(value, i18n.t('validation:rules.message'));
    if (required) return required;

    const length = validateLength(value, i18n.t('validation:rules.message'), 1, 500);
    if (length) return length;

    return validatePattern(
      value,
      patterns.safeHtml,
      i18n.t('validation:rules.messageContainsInvalidCharacters')
    );
  },

  // Work order validation
  quantity: (value) => {
    if (!value || value < 1) {
      return i18n.t('validation:rules.quantityMustBeAtLeast');
    }
    return null;
  },

  dueDate: (value) => {
    return validateDate(value, false);
  },

  // Resolution validation
  resolution: (value) => {
    if (!value.rootCause) {
      return i18n.t('validation:rules.rootCauseIsRequired');
    }
    if (!Array.isArray(value.actionsTaken) || value.actionsTaken.length === 0) {
      return i18n.t('validation:rules.atLeastOneActionTaken');
    }
    if (value.additionalComments && value.additionalComments.length > 500) {
      return i18n.t('validation:rules.additionalCommentsCannotExceed500');
    }
    return null;
  },

  // RBAC validation for dynamic roles and permissions
  rbac: {
    permission: {
      name: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.permissionName'));
        if (required) return required;
        return validateLength(value, i18n.t('validation:rules.permissionName'), 1, 100);
      },
      key: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.permissionKey'));
        if (required) return required;
        
        const length = validateLength(value, i18n.t('validation:rules.permissionKey'), 1, 50);
        if (length) return length;
        
        return validatePattern(
          value,
          /^[A-Z_]+$/,
          i18n.t('validation:rules.permissionKeyMustBeUppercase')
        );
      },
      description: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.description'));
        if (required) return required;
        return validateLength(value, i18n.t('validation:rules.description'), 1, 500);
      },
      category: (value) => {
        const validCategories = ['dashboard', 'lines', 'users', 'reports', 'kaizen', 'sixs', 'analytics', 'safety', 'pm', 'smed'];
        if (!validCategories.includes(value)) {
          return i18n.t('validation:rules.invalidPermissionCategory');
        }
        return null;
      }
    },
    
    role: {
      name: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.roleName'));
        if (required) return required;
        return validateLength(value, i18n.t('validation:rules.roleName'), 1, 100);
      },
      key: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.roleKey'));
        if (required) return required;
        
        const length = validateLength(value, i18n.t('validation:rules.roleKey'), 1, 50);
        if (length) return length;
        
        return validatePattern(
          value,
          /^[a-z_]+$/,
          i18n.t('validation:rules.roleKeyMustBeLowercase')
        );
      },
      description: (value) => {
        const required = validateRequired(value, i18n.t('validation:rules.description'));
        if (required) return required;
        return validateLength(value, i18n.t('validation:rules.description'), 1, 500);
      },
      permissions: (value) => {
        if (!Array.isArray(value) || value.length === 0) {
          return i18n.t('validation:rules.atLeastOnePermissionMust');
        }
        return null;
      }
    }
  }
};

// Form validation helper
const validateForm = (values, rules) => {
  const errors = {};
  Object.keys(rules).forEach((field) => {
    if (rules[field] && values[field] !== undefined) {
      const error = rules[field](values[field]);
      if (error) {
        errors[field] = error;
      }
    }
  });
  return errors;
};

export const validatePMForm = (values) => {
  const errors = {};
  
  const nameError = validationRules.pm.area.name(values.name);
  if (nameError) errors.name = nameError;
  
  // Validate assignedRoles instead of category
  if (!values.assignedRoles || !Array.isArray(values.assignedRoles) || values.assignedRoles.length === 0) {
    errors.assignedRoles = i18n.t('validation:rules.atLeastOneRoleMust');
  }
  
  if (values.description) {
    const descError = validationRules.pm.area.description(values.description);
    if (descError) errors.description = descError;
  }
  
  if (values.tasks && Array.isArray(values.tasks)) {
      const taskErrors = values.tasks.map((task, index) => {
          const errors = {};
          
          const descError = validationRules.pm.task.description(task.description);
          if (descError) errors.description = descError;
          
          const freqError = validationRules.pm.task.frequency(task.frequency);
          if (freqError) errors.frequency = freqError;
          
          if (task.spareParts && Array.isArray(task.spareParts)) {
              const sparePartErrors = task.spareParts.map((part, partIndex) => {
                  const partErrors = {};
                  
                  const partNumError = validationRules.pm.sparePart.partNumber(part.partNumber);
                  if (partNumError) partErrors.partNumber = partNumError;
                  
                  const partDescError = validationRules.pm.sparePart.description(part.description);
                  if (partDescError) partErrors.description = partDescError;
                  
                  const quantityError = validationRules.pm.sparePart.quantity(part.quantity);
                  if (quantityError) partErrors.quantity = quantityError;
                  
                  return Object.keys(partErrors).length > 0 ? partErrors : null;
              }).filter(Boolean);
              
              if (sparePartErrors.length > 0) {
                  errors.spareParts = sparePartErrors;
              }
          }
          
          return Object.keys(errors).length > 0 ? errors : null;
      }).filter(Boolean);
      
      if (taskErrors.length > 0) {
          errors.tasks = taskErrors;
      }
  }
  
  return errors;
};

// RBAC-specific form validators
export const validateRBACPermissionForm = (values) => {
  const errors = {};
  
  const nameError = validationRules.rbac.permission.name(values.name);
  if (nameError) errors.name = nameError;
  
  const keyError = validationRules.rbac.permission.key(values.key);
  if (keyError) errors.key = keyError;
  
  const descriptionError = validationRules.rbac.permission.description(values.description);
  if (descriptionError) errors.description = descriptionError;
  
  const categoryError = validationRules.rbac.permission.category(values.category);
  if (categoryError) errors.category = categoryError;
  
  return errors;
};

export const validateRBACRoleForm = (values) => {
  const errors = {};
  
  const nameError = validationRules.rbac.role.name(values.name);
  if (nameError) errors.name = nameError;
  
  const keyError = validationRules.rbac.role.key(values.key);
  if (keyError) errors.key = keyError;
  
  const descriptionError = validationRules.rbac.role.description(values.description);
  if (descriptionError) errors.description = descriptionError;
  
  const permissionsError = validationRules.rbac.role.permissions(values.permissions);
  if (permissionsError) errors.permissions = permissionsError;
  
  return errors;
};

const parameterValidation = {
  // Parameter group validation
  parameterGroup: (value) => {
    const required = validateRequired(value.name, i18n.t('validation:rules.groupName'));
    if (required) return required;

    const length = validateLength(value.name, i18n.t('validation:rules.groupName'), 1, 50);
    if (length) return length;

    if (value.key) {
      const keyPattern = validatePattern(
        value.key,
        /^[a-z0-9_]+$/,
        i18n.t('validation:rules.keyCanOnlyContainLowercase')
      );
      if (keyPattern) return keyPattern;
    }

    if (value.description) {
      const descLength = validateLength(value.description, i18n.t('validation:rules.description'), 0, 200);
      if (descLength) return descLength;
    }

    return null;
  },

  // Parameter validation
  parameter: (value) => {
    const required = validateRequired(value.name, i18n.t('validation:rules.parameterName'));
    if (required) return required;

    const length = validateLength(value.name, i18n.t('validation:rules.parameterName'), 1, 50);
    if (length) return length;

    if (!value.type) {
      return i18n.t('validation:rules.parameterTypeIsRequired');
    }

    if (value.type === 'select' && (!value.options || value.options.length === 0)) {
      return i18n.t('validation:rules.selectTypeMustHaveAt');
    }

    if (['temperature', 'pressure', 'dimension', 'speed', 'weight', 'flow_rate', 'time', 'force'].includes(value.type) && !value.unit) {
      return i18n.t('validation:rules.unitIsRequiredForMeasurement');
    }

    if (value.validation) {
      if (value.validation.min !== undefined && value.validation.max !== undefined) {
        if (parseFloat(value.validation.max) <= parseFloat(value.validation.min)) {
          return i18n.t('validation:rules.maximumValueMustBeGreater');
        }
      }
    }

    return null;
  },

  // Parameter value validation (dynamic based on type)
  parameterValue: (parameter, value) => {
    const { type, validation } = parameter;

    // Check required
    if (validation?.required && (value === null || value === undefined || value === '')) {
      return i18n.t('validation:rules.thisFieldIsRequired');
    }

    // Skip further validation if empty and not required
    if (!validation?.required && (value === null || value === undefined || value === '')) {
      return null;
    }

    // Type-specific validation
    switch (type) {
      case 'number':
      case 'decimal':
      case 'percentage':
      case 'temperature':
      case 'pressure':
      case 'dimension':
      case 'speed':
      case 'weight':
      case 'flow_rate':
      case 'time':
      case 'force':
        const numValue = parseFloat(value);
        if (isNaN(numValue)) {
          return i18n.t('validation:rules.mustBeAValidNumber');
        }

        if (validation?.min !== undefined && numValue < validation.min) {
          return i18n.t('validation:rules.minimumValueIs', { min: validation.min });
        }

        if (validation?.max !== undefined && numValue > validation.max) {
          return i18n.t('validation:rules.maximumValueIs', { max: validation.max });
        }

        if (type === 'percentage' && (numValue < 0 || numValue > 100)) {
          return i18n.t('validation:rules.percentageMustBeBetween0');
        }
        break;

      case 'text':
        if (validation?.pattern) {
          const regex = new RegExp(validation.pattern);
          if (!regex.test(value)) {
            return validation.customMessage || i18n.t('validation:rules.invalidFormat');
          }
        }
        break;

      case 'select':
        const validOptions = parameter.options.map(opt => opt.value);
        if (!validOptions.includes(value)) {
          return i18n.t('validation:rules.pleaseSelectAValidOption');
        }
        break;

      case 'boolean':
        if (typeof value !== 'boolean') {
          return i18n.t('validation:rules.mustBeTrueOrFalse');
        }
        break;

      case 'robot_position':
        if (typeof value !== 'object' || value === null) {
          return i18n.t('validation:rules.mustBeAPositionObject');
        }
        if (value.x === undefined || value.y === undefined || value.z === undefined) {
          return i18n.t('validation:rules.xYAndZCoordinates');
        }
        if ([value.x, value.y, value.z].some(v => v !== '' && v !== null && isNaN(parseFloat(v)))) {
          return i18n.t('validation:rules.coordinatesMustBeValidNumbers');
        }
        break;

      default:
        // Unknown type - no specific validation
        break;
    }

    return null;
  }
};

export {
  validationRules,
  validateForm,
  validateRequired,
  validateLength,
  validatePattern,
  validateDate,
  arrayRequired,
  patterns,
  parameterValidation
};

export default validationRules;