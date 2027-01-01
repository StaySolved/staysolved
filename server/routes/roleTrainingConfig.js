// server/routes/roleTrainingConfig.js
// Admin CRUD for managing which recurring trainings are required per role.

const express = require('express');
const router = express.Router();

const { APIError, catchAsync } = require('../utils/APIError');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { FREQUENCY_DISPLAY_NAMES } = require('../utils/scheduleConstants');
const { handleValidationErrors } = require('../utils/trainingValidation');
const { roleTrainingValidationChains } = require('../utils/roleTrainingValidation');

const {
  NON_TERMINAL_STATUSES_EXCLUDE,
  getUsersInRole,
  validateActiveRole,
  validatePublishedTraining
} = require('../utils/trainingHelpers');

const RoleTrainingConfig = require('../models/RoleTrainingConfig');
const TrainingAssignment = require('../models/TrainingAssignment');
const { TRAINING_ASSIGNMENT_STATUS } = require('../constants/statusEnums');
const { assignConfigToExistingUsers } = require('../services/roleTransitionService');

// ============= LIST CONFIGS =============

// GET /api/training/role-configs - List all configs, optionally filtered by roleId
router.get('/',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  roleTrainingValidationChains.listConfigs,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { roleId } = req.query;

    const query = {};
    if (roleId) query.role = roleId;

    const configs = await RoleTrainingConfig.find(query)
      .populate('role', 'name key')
      .populate('training', 'title category isPublished')
      .populate('createdBy', 'name')
      .sort({ role: 1, dueDaysOffset: 1 })
      .lean();

    // Add frequency display labels
    const formattedConfigs = configs.map(c => ({
      ...c,
      frequencyLabel: FREQUENCY_DISPLAY_NAMES[c.frequency]
    }));

    logger.info('Role training configs retrieved', {
      userId: req.user.id,
      roleId: roleId || 'all',
      count: configs.length
    });

    responsePatterns.success(res, {
      configs: formattedConfigs,
      count: formattedConfigs.length
    });
  })
);

// ============= GET SINGLE CONFIG =============

// GET /api/training/role-configs/:id
router.get('/:id',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  roleTrainingValidationChains.deleteConfig, // reuses configId param validation
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const config = await RoleTrainingConfig.findById(req.params.id)
      .populate('role', 'name key')
      .populate('training', 'title description category isPublished')
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name');

    if (!config) {
      throw new APIError('Role training config not found', 404);
    }

    responsePatterns.success(res, { config });
  })
);

// ============= CREATE CONFIG =============

// POST /api/training/role-configs
router.post('/',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.createConfig,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { roleId, trainingId, frequency, dueDaysOffset, isMandatory } = req.body;

    // Validate role and training exist and are active
    const role = await validateActiveRole(roleId);
    const training = await validatePublishedTraining(trainingId);

    // Check for duplicate
    const existing = await RoleTrainingConfig.findOne({ role: roleId, training: trainingId });
    if (existing) {
      throw new APIError('This training is already configured for this role', 409);
    }

    const config = new RoleTrainingConfig({
      role: roleId,
      training: trainingId,
      frequency,
      dueDaysOffset: dueDaysOffset ?? 30,
      isMandatory: isMandatory ?? true,
      createdBy: req.user.id
    });

    await config.save();

    // Populate for response
    await config.populate('role', 'name key');
    await config.populate('training', 'title category');

    // Auto-assign to all existing users in this role
    const assignmentResults = await assignConfigToExistingUsers(config._id, req.user.id);

    auditLog(req, {
      action: 'CREATE',
      category: 'training',
      entityType: 'RoleTrainingConfig',
      entityId: config._id,
      entityName: `${role.name} → ${training.title}`,
      before: null,
      after: config.toObject()
    });

    logger.info('Role training config created', {
      configId: config._id,
      roleId,
      trainingId,
      frequency,
      createdBy: req.user.id,
      assignmentResults
    });

    responsePatterns.created(res, { config, assignmentResults }, 'Role training config created and assignments generated');
  })
);

// ============= UPDATE CONFIG =============

// PUT /api/training/role-configs/:id
router.put('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.updateConfig,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const config = await RoleTrainingConfig.findById(req.params.id);
    if (!config) {
      throw new APIError('Role training config not found', 404);
    }

    const beforeSnapshot = config.toObject();
    const { frequency, dueDaysOffset, isMandatory } = req.body;

    if (frequency !== undefined) config.frequency = frequency;
    if (dueDaysOffset !== undefined) config.dueDaysOffset = dueDaysOffset;
    if (isMandatory !== undefined) config.isMandatory = isMandatory;
    config.updatedBy = req.user.id;

    await config.save();

    // Cascade changes to existing non-completed assignments (#2)
    let cascadeCount = 0;
    if (frequency !== undefined || dueDaysOffset !== undefined || isMandatory !== undefined) {
      const usersInRole = await getUsersInRole(config.role);
      const userIds = usersInRole.map(u => u._id);

      const updateFields = {};
      if (frequency !== undefined) updateFields['recurrence.frequency'] = frequency;
      if (isMandatory !== undefined) updateFields.isMandatory = isMandatory;

      if (Object.keys(updateFields).length > 0) {
        const cascadeResult = await TrainingAssignment.updateMany(
          {
            training: config.training,
            user: { $in: userIds },
            status: { $nin: NON_TERMINAL_STATUSES_EXCLUDE }
          },
          { $set: updateFields }
        );
        cascadeCount = cascadeResult.modifiedCount || 0;
      }
    }

    await config.populate('role', 'name key');
    await config.populate('training', 'title category');

    auditLog(req, {
      action: 'UPDATE',
      category: 'training',
      entityType: 'RoleTrainingConfig',
      entityId: config._id,
      entityName: `${config.role?.name} → ${config.training?.title}`,
      before: beforeSnapshot,
      after: config.toObject()
    });

    logger.info('Role training config updated', {
      configId: config._id,
      updates: Object.keys(req.body),
      cascadeCount,
      updatedBy: req.user.id
    });

    responsePatterns.success(res, { config, cascadeCount }, 'Role training config updated');
  })
);

// ============= DELETE CONFIG =============

// DELETE /api/training/role-configs/:id
router.delete('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  roleTrainingValidationChains.deleteConfig,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const config = await RoleTrainingConfig.findById(req.params.id);
    if (!config) {
      throw new APIError('Role training config not found', 404);
    }

    const beforeSnapshot = config.toObject();

    // Waive active assignments for this config's role+training (#3)
    const usersInRole = await getUsersInRole(config.role);
    const userIds = usersInRole.map(u => u._id);

    const waivedResult = await TrainingAssignment.updateMany(
      {
        training: config.training,
        user: { $in: userIds },
        status: { $nin: NON_TERMINAL_STATUSES_EXCLUDE }
      },
      {
        $set: {
          status: TRAINING_ASSIGNMENT_STATUS.WAIVED,
          'waiver.waivedBy': req.user.id,
          'waiver.waivedAt': new Date(),
          'waiver.reason': 'Role training configuration removed'
        }
      }
    );
    const waivedCount = waivedResult.modifiedCount || 0;

    await config.softDelete(req.user.id);

    auditLog(req, {
      action: 'DELETE',
      category: 'training',
      entityType: 'RoleTrainingConfig',
      entityId: config._id,
      entityName: config._id,
      before: beforeSnapshot,
      after: null
    });

    logger.info('Role training config deleted', {
      configId: req.params.id,
      roleId: config.role,
      trainingId: config.training,
      waivedCount,
      deletedBy: req.user.id
    });

    responsePatterns.success(res, { waivedCount }, `Role training config deleted, ${waivedCount} assignment(s) waived`);
  })
);

module.exports = router;
