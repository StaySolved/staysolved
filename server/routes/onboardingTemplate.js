// server/routes/onboardingTemplate.js
// Admin CRUD for managing onboarding templates (phased one-off trainings per role).

const express = require('express');
const router = express.Router();

const { APIError, catchAsync } = require('../utils/APIError');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { handleValidationErrors } = require('../utils/trainingValidation');
const { roleTrainingValidationChains } = require('../utils/roleTrainingValidation');

const {
  validateActiveRole,
  validatePhaseTrainings,
  normalizePhaseOrdering
} = require('../utils/trainingHelpers');

const OnboardingTemplate = require('../models/OnboardingTemplate');

// ============= LIST TEMPLATES =============

// GET /api/training/onboarding-templates - List all templates, optionally filtered by roleId
router.get('/',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  roleTrainingValidationChains.listTemplates,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { roleId } = req.query;

    const query = {};
    if (roleId) query.role = roleId;

    const templates = await OnboardingTemplate.find(query)
      .populate('role', 'name key')
      .populate('phases.trainings.training', 'title category')
      .populate('createdBy', 'name')
      .sort({ 'role': 1, name: 1 })
      .lean();

    logger.info('Onboarding templates retrieved', {
      userId: req.user.id,
      roleId: roleId || 'all',
      count: templates.length
    });

    responsePatterns.success(res, {
      templates,
      count: templates.length
    });
  })
);

// ============= GET SINGLE TEMPLATE =============

// GET /api/training/onboarding-templates/:id
router.get('/:id',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  roleTrainingValidationChains.deleteTemplate, // reuses templateId param validation
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const template = await OnboardingTemplate.findById(req.params.id)
      .populate('role', 'name key')
      .populate('phases.trainings.training', 'title description category isPublished')
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name');

    if (!template) {
      throw new APIError('Onboarding template not found', 404);
    }

    responsePatterns.success(res, { template });
  })
);

// ============= CREATE TEMPLATE =============

// POST /api/training/onboarding-templates
router.post('/',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.createTemplate,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { roleId, description, phases } = req.body;

    // Validate role exists and is active
    const role = await validateActiveRole(roleId);

    // Check if an active template already exists for this role
    const existing = await OnboardingTemplate.findOne({ role: roleId, deletedAt: null });
    if (existing) {
      throw new APIError(
        `An active onboarding template already exists for the "${role.name}" role. ` +
        'Deactivate it first or update it instead.',
        409
      );
    }

    // Validate all training references and normalize phase ordering
    await validatePhaseTrainings(phases);
    const orderedPhases = normalizePhaseOrdering(phases);

    // Auto-generate name from role
    const templateName = `${role.name} Onboarding`;

    const template = new OnboardingTemplate({
      name: templateName,
      role: roleId,
      description,
      phases: orderedPhases,
      createdBy: req.user.id
    });

    await template.save();

    await template.populate('role', 'name key');
    await template.populate('phases.trainings.training', 'title category');

    logger.info('Onboarding template created', {
      templateId: template._id,
      roleId,
      name: templateName,
      phaseCount: phases.length,
      createdBy: req.user.id
    });

    responsePatterns.created(res, { template }, 'Onboarding template created');
  })
);

// ============= UPDATE TEMPLATE =============

// PUT /api/training/onboarding-templates/:id
router.put('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.updateTemplate,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const template = await OnboardingTemplate.findById(req.params.id);
    if (!template) {
      throw new APIError('Onboarding template not found', 404);
    }

    const { description, phases } = req.body;

    if (description !== undefined) template.description = description;

    if (phases !== undefined) {
      await validatePhaseTrainings(phases);
      template.phases = normalizePhaseOrdering(phases);
    }

    template.updatedBy = req.user.id;
    await template.save();

    await template.populate('role', 'name key');
    await template.populate('phases.trainings.training', 'title category');

    logger.info('Onboarding template updated', {
      templateId: template._id,
      updates: Object.keys(req.body),
      updatedBy: req.user.id
    });

    responsePatterns.success(res, { template }, 'Onboarding template updated');
  })
);

// ============= DELETE TEMPLATE =============

// DELETE /api/training/onboarding-templates/:id
router.delete('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.deleteTemplate,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const template = await OnboardingTemplate.findById(req.params.id);
    if (!template) {
      throw new APIError('Onboarding template not found', 404);
    }

    const beforeSnapshot = template.toObject();
    await template.softDelete(req.user.id);

    auditLog(req, {
      action: 'DELETE',
      category: 'system',
      entityType: 'OnboardingTemplate',
      entityId: template._id,
      entityName: template.name,
      before: beforeSnapshot,
      after: null
    });

    logger.info('Onboarding template deleted', {
      templateId: req.params.id,
      roleId: template.role,
      name: template.name,
      deletedBy: req.user.id
    });

    responsePatterns.success(res, null, 'Onboarding template deleted');
  })
);

module.exports = router;
