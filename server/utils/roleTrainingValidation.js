// server/utils/roleTrainingValidation.js
// Centralized validation chains for RoleTrainingConfig and OnboardingTemplate routes
// Following patterns from trainingValidation.js

const { body, param, query } = require('express-validator');
const { isValidObjectId, validateSafeText } = require('./trainingValidation');
const { isValidFrequency, getFrequencyValues } = require('./scheduleConstants');

// ============= SHARED VALIDATORS =============

/**
 * Validate onboarding phases array structure
 * Extracted so it can be reused in both create and update chains
 */
const validatePhases = (phases) => {
  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i];
    if (!phase.name || phase.name.trim().length < 1) {
      throw new Error(`Phase ${i + 1}: name is required`);
    }
    if (phase.offsetDays == null || phase.offsetDays < 0 || phase.offsetDays > 365) {
      throw new Error(`Phase ${i + 1}: offsetDays must be between 0 and 365`);
    }
    if (!phase.durationDays || phase.durationDays < 1 || phase.durationDays > 90) {
      throw new Error(`Phase ${i + 1}: durationDays must be between 1 and 90`);
    }
    if (!phase.trainings || !Array.isArray(phase.trainings) || phase.trainings.length === 0) {
      throw new Error(`Phase ${i + 1}: must have at least one training`);
    }
    for (const t of phase.trainings) {
      if (!t.training || !isValidObjectId(t.training)) {
        throw new Error(`Phase ${i + 1}: invalid training ID`);
      }
    }
  }
  return true;
};

// ============= ROLE TRAINING CONFIG VALIDATION =============

const roleTrainingConfigRules = {
  configId: param('id')
    .custom(isValidObjectId)
    .withMessage('Invalid config ID format'),

  roleId: body('roleId')
    .notEmpty().withMessage('Role ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid role ID format'),

  trainingId: body('trainingId')
    .notEmpty().withMessage('Training ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid training ID format'),

  frequency: body('frequency')
    .notEmpty().withMessage('Frequency is required')
    .custom((value) => {
      if (!isValidFrequency(value)) {
        throw new Error(`Invalid frequency. Valid options: ${getFrequencyValues().join(', ')}`);
      }
      return true;
    }),

  dueDaysOffset: body('dueDaysOffset')
    .optional()
    .isInt({ min: 0, max: 365 })
    .withMessage('Due days offset must be between 0 and 365'),

  isMandatory: body('isMandatory')
    .optional()
    .isBoolean()
    .withMessage('isMandatory must be a boolean'),

  roleIdQuery: query('roleId')
    .optional()
    .custom(isValidObjectId)
    .withMessage('Invalid role ID format')
};

// ============= ONBOARDING TEMPLATE VALIDATION =============

const onboardingTemplateRules = {
  templateId: param('id')
    .custom(isValidObjectId)
    .withMessage('Invalid template ID format'),

  name: body('name')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Template name cannot exceed 200 characters')
    .custom(validateSafeText),

  roleId: body('roleId')
    .notEmpty().withMessage('Role ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid role ID format'),

  description: body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters')
    .custom(validateSafeText),

  phases: body('phases')
    .isArray({ min: 1 })
    .withMessage('Template must have at least one phase')
    .custom(validatePhases),

  phasesOptional: body('phases')
    .optional()
    .isArray({ min: 1 })
    .withMessage('Template must have at least one phase')
    .custom(validatePhases),

  roleIdQuery: query('roleId')
    .optional()
    .custom(isValidObjectId)
    .withMessage('Invalid role ID format')
};

// ============= VALIDATION CHAINS =============

const roleTrainingValidationChains = {
  // RoleTrainingConfig chains
  createConfig: [
    roleTrainingConfigRules.roleId,
    roleTrainingConfigRules.trainingId,
    roleTrainingConfigRules.frequency,
    roleTrainingConfigRules.dueDaysOffset,
    roleTrainingConfigRules.isMandatory
  ],

  updateConfig: [
    roleTrainingConfigRules.configId,
    body('frequency')
      .optional()
      .custom((value) => {
        if (value && !isValidFrequency(value)) {
          throw new Error(`Invalid frequency. Valid options: ${getFrequencyValues().join(', ')}`);
        }
        return true;
      }),
    roleTrainingConfigRules.dueDaysOffset,
    roleTrainingConfigRules.isMandatory
  ],

  deleteConfig: [
    roleTrainingConfigRules.configId
  ],

  listConfigs: [
    roleTrainingConfigRules.roleIdQuery
  ],

  // OnboardingTemplate chains
  createTemplate: [
    onboardingTemplateRules.name,
    onboardingTemplateRules.roleId,
    onboardingTemplateRules.description,
    onboardingTemplateRules.phases
  ],

  updateTemplate: [
    onboardingTemplateRules.templateId,
    body('name')
      .optional()
      .trim()
      .isLength({ min: 3, max: 200 })
      .withMessage('Template name must be between 3 and 200 characters')
      .custom(validateSafeText),
    onboardingTemplateRules.description,
    onboardingTemplateRules.phasesOptional
  ],

  deleteTemplate: [
    onboardingTemplateRules.templateId
  ],

  listTemplates: [
    onboardingTemplateRules.roleIdQuery
  ]
};

module.exports = {
  roleTrainingConfigRules,
  onboardingTemplateRules,
  roleTrainingValidationChains,
  validatePhases
};
