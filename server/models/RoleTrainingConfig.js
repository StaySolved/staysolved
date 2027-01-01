// server/models/RoleTrainingConfig.js

/**
 * RoleTrainingConfig - Master configuration linking roles to recurring trainings.
 * This is the source of truth for "which recurring trainings does each role require?"
 *
 * When a new user is assigned a role, the roleTransitionService reads these configs
 * and creates individual TrainingAssignment documents for the user.
 *
 * Uses the schedule constants it shares with trainings (utils/scheduleConstants.js).
 */

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { getFrequencyValues } = require('../utils/scheduleConstants');

// Check if model exists first (prevent recompilation in hot-reload)
if (mongoose.models.RoleTrainingConfig) {
  module.exports = mongoose.models.RoleTrainingConfig;
  return;
}

const RoleTrainingConfigSchema = new mongoose.Schema({
  // The role this config applies to
  role: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
    required: [true, 'Role is required']
  },

  // The training that is required for this role
  training: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Training',
    required: [true, 'Training is required']
  },

  // Recurrence frequency (uses shared SCHEDULE_FREQUENCY constants)
  frequency: {
    type: String,
    enum: {
      values: getFrequencyValues(),
      message: '{VALUE} is not a valid frequency'
    },
    required: [true, 'Frequency is required for recurring training configs']
  },

  // Days offset from user start date for the first due date.
  // Allows staggering so not all trainings are due on the same day.
  // E.g., offset 0 = due immediately, offset 14 = due 2 weeks after start
  dueDaysOffset: {
    type: Number,
    default: 30,
    min: [0, 'Due days offset cannot be negative'],
    max: [365, 'Due days offset cannot exceed 365 days']
  },

  isMandatory: {
    type: Boolean,
    default: true
  },

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Apply soft-delete plugin (adds deletedAt, deletedBy, isActive virtual)
RoleTrainingConfigSchema.plugin(softDeletePlugin);

// One config per role-training pair (only among non-deleted)
RoleTrainingConfigSchema.index({ role: 1, training: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

// Fast lookup: all configs for a role
RoleTrainingConfigSchema.index({ role: 1, deletedAt: 1 });

// Fast lookup: all roles requiring a specific training
RoleTrainingConfigSchema.index({ training: 1, deletedAt: 1 });

/**
 * Static: Get all active training configs for a role
 * @param {ObjectId} roleId - The role to get configs for
 * @returns {Promise<Array>} Array of configs with populated training
 */
RoleTrainingConfigSchema.statics.getConfigsForRole = async function(roleId) {
  return this.find({ role: roleId, deletedAt: null })
    .populate('training', 'title description category isPublished deletedAt')
    .lean();
};

/**
 * Static: Get all roles that require a specific training
 * @param {ObjectId} trainingId - The training to check
 * @returns {Promise<Array>} Array of configs with populated role
 */
RoleTrainingConfigSchema.statics.getRolesForTraining = async function(trainingId) {
  return this.find({ training: trainingId, deletedAt: null })
    .populate('role', 'name key')
    .lean();
};

module.exports = mongoose.model('RoleTrainingConfig', RoleTrainingConfigSchema);
