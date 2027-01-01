// server/models/OnboardingTemplate.js

/**
 * OnboardingTemplate - Phased training plan for one-off trainings per role.
 *
 * Defines a multi-phase onboarding schedule:
 *   Phase 1 (Week 1): Training A, B, C
 *   Phase 2 (Week 2): Training D, E, F, G
 *   etc.
 *
 * Phases use relative offsets from the user's start date.
 * When a user is assigned a role, the roleTransitionService reads the template
 * and creates individual TrainingAssignment documents with calculated due dates.
 */

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');

// Check if model exists first (prevent recompilation in hot-reload)
if (mongoose.models.OnboardingTemplate) {
  module.exports = mongoose.models.OnboardingTemplate;
  return;
}

// Schema for individual training items within a phase
const PhaseTrainingSchema = new mongoose.Schema({
  training: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Training',
    required: [true, 'Training reference is required']
  },
  isMandatory: {
    type: Boolean,
    default: true
  },
  // Display order within the phase
  order: {
    type: Number,
    default: 0
  }
}, { _id: true });

// Schema for onboarding phases
const PhaseSchema = new mongoose.Schema({
  // Human-readable phase name (e.g., "Week 1 - Safety Basics")
  name: {
    type: String,
    required: [true, 'Phase name is required'],
    trim: true,
    maxlength: [100, 'Phase name cannot exceed 100 characters']
  },

  // Days from the user's start date when this phase begins
  // Phase 1: offsetDays=0, Phase 2: offsetDays=7, etc.
  offsetDays: {
    type: Number,
    required: [true, 'Offset days is required'],
    min: [0, 'Offset days cannot be negative'],
    max: [365, 'Offset days cannot exceed 365']
  },

  // How many days the user has to complete this phase's trainings
  durationDays: {
    type: Number,
    required: [true, 'Duration days is required'],
    min: [1, 'Duration must be at least 1 day'],
    max: [90, 'Duration cannot exceed 90 days']
  },

  // Trainings in this phase
  trainings: {
    type: [PhaseTrainingSchema],
    validate: {
      validator: function(v) { return v && v.length > 0; },
      message: 'Each phase must have at least one training'
    }
  },

  // Display order of this phase
  order: {
    type: Number,
    default: 0
  }
}, { _id: true });

const OnboardingTemplateSchema = new mongoose.Schema({
  // Auto-generated from role name (e.g., "Line Operator Onboarding")
  name: {
    type: String,
    trim: true,
    maxlength: [200, 'Template name cannot exceed 200 characters']
  },

  // The role this template is for
  role: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
    required: [true, 'Role is required']
  },

  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters']
  },

  phases: {
    type: [PhaseSchema],
    validate: {
      validator: function(v) { return v && v.length > 0; },
      message: 'Template must have at least one phase'
    }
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
OnboardingTemplateSchema.plugin(softDeletePlugin);

// One active template per role
OnboardingTemplateSchema.index({ role: 1, deletedAt: 1 });

// Fast lookup by name
OnboardingTemplateSchema.index({ name: 1 });

/**
 * Static: Get the active onboarding template for a role
 * @param {ObjectId} roleId - The role to get template for
 * @returns {Promise<Object|null>} The template with populated training refs, or null
 */
OnboardingTemplateSchema.statics.getActiveForRole = async function(roleId) {
  return this.findOne({ role: roleId, deletedAt: null })
    .populate('phases.trainings.training', 'title description category isPublished deletedAt')
    .lean();
};

/**
 * Virtual: Total number of trainings across all phases
 */
OnboardingTemplateSchema.virtual('totalTrainings').get(function() {
  return this.phases.reduce((sum, phase) => sum + phase.trainings.length, 0);
});

/**
 * Virtual: Total duration of the onboarding in days
 */
OnboardingTemplateSchema.virtual('totalDurationDays').get(function() {
  if (!this.phases || this.phases.length === 0) return 0;
  return Math.max(...this.phases.map(p => p.offsetDays + p.durationDays));
});

// Include virtuals in JSON
OnboardingTemplateSchema.set('toJSON', { virtuals: true });
OnboardingTemplateSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('OnboardingTemplate', OnboardingTemplateSchema);
