// server/models/TrainingAssignment.js

const mongoose = require('mongoose');
const { getFrequencyValues } = require('../utils/scheduleConstants');
const { calculateNextDueDate } = require('../utils/scheduleCalculations');
const softDelete = require('./plugins/softDeletePlugin');
const { PRIORITY, TRAINING_ASSIGNMENT_STATUS } = require('../constants/statusEnums');

// Check if model exists first
if (mongoose.models.TrainingAssignment) {
  module.exports = mongoose.models.TrainingAssignment;
  return;
}

// Schema for completion history entries (for recurring trainings)
const CompletionHistorySchema = new mongoose.Schema({
  completedAt: {
    type: Date,
    required: true
  },
  score: Number,
  percentage: Number,
  passed: Boolean,
  attemptId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TrainingAttempt'
  },
  cycleNumber: {
    type: Number,
    required: true
  }
}, { _id: true });

const TrainingAssignmentSchema = new mongoose.Schema({
  // The training being assigned
  training: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Training',
    required: [true, 'Training reference is required']
  },
  
  // The user assigned to this training
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User reference is required']
  },
  
  // Assignment details
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  assignedAt: {
    type: Date,
    default: Date.now
  },
  
  // Due date for completion (for current cycle if recurring)
  dueDate: {
    type: Date
  },
  
  // Priority level
  priority: {
    type: String,
    enum: PRIORITY.values,
    default: PRIORITY.MEDIUM
  },
  
  // Is this a mandatory training?
  isMandatory: {
    type: Boolean,
    default: true
  },
  
  // Assignment status (for current cycle if recurring)
  // 'failed' = user exhausted all quiz attempts without passing
  status: {
    type: String,
    enum: TRAINING_ASSIGNMENT_STATUS.values,
    default: TRAINING_ASSIGNMENT_STATUS.ASSIGNED
  },
  
  // Track when assignment was marked as failed (max attempts exhausted)
  failedAt: {
    type: Date
  },
  
  // ==================== RECURRENCE FIELDS ====================
  recurrence: {
    // Is this a recurring training assignment?
    isRecurring: {
      type: Boolean,
      default: false
    },
    // Frequency of recurrence (uses shared SCHEDULE_FREQUENCY constants)
    frequency: {
      type: String,
      enum: {
        values: [...getFrequencyValues(), null],
        message: '{VALUE} is not a valid frequency'
      },
      default: null
    },
    // When the recurring schedule started
    startDate: {
      type: Date
    },
    // Optional: When to stop recurring (null = never ends)
    endDate: {
      type: Date,
      default: null
    },
    // Current cycle number (starts at 1, increments each time training is reset)
    currentCycle: {
      type: Number,
      default: 1
    },
    // When the current cycle started
    currentCycleStartedAt: {
      type: Date
    },
    // Last time the assignment was automatically reset for a new cycle
    lastResetAt: {
      type: Date
    }
  },
  
  // History of completions for recurring trainings
  completionHistory: [CompletionHistorySchema],
  // ==================== END RECURRENCE FIELDS ====================
  
  // Progress tracking (for current cycle)
  progress: {
    contentViewed: {
      type: Boolean,
      default: false
    },
    contentViewedAt: Date,
    contentViewDuration: Number, // Time spent viewing in seconds
    
    quizStarted: {
      type: Boolean,
      default: false
    },
    quizStartedAt: Date,
    
    quizCompleted: {
      type: Boolean,
      default: false
    },
    quizCompletedAt: Date
  },
  
  // Quiz attempt results (latest attempt summary for current cycle)
  latestAttempt: {
    attemptNumber: Number,
    score: Number,
    percentage: Number,
    passed: Boolean,
    completedAt: Date,
    timeSpent: Number // in seconds
  },
  
  // Completion details (for current cycle)
  completedAt: {
    type: Date
  },
  
  // Notes from assigner
  assignmentNotes: {
    type: String,
    maxlength: [500, 'Assignment notes cannot exceed 500 characters']
  },
  
  // Waiver details if training was waived
  waiver: {
    waivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    waivedAt: Date,
    reason: String
  }
}, {
  timestamps: true
});

// Compound unique index - one assignment per user per training
TrainingAssignmentSchema.index({ training: 1, user: 1 }, { unique: true });

// Indexes for common queries
TrainingAssignmentSchema.index({ user: 1, status: 1 });
TrainingAssignmentSchema.index({ training: 1, status: 1 });
TrainingAssignmentSchema.index({ dueDate: 1, status: 1 });
TrainingAssignmentSchema.index({ assignedBy: 1 });
TrainingAssignmentSchema.index({ status: 1, dueDate: 1 });

// New indexes for recurring training queries
TrainingAssignmentSchema.index({ 'recurrence.isRecurring': 1, status: 1, dueDate: 1 });
TrainingAssignmentSchema.index({ 'recurrence.isRecurring': 1, 'recurrence.endDate': 1 });

// Virtual for checking if overdue
TrainingAssignmentSchema.virtual('isOverdue').get(function() {
  if (!this.dueDate) return false;
  if (['completed', 'waived', 'failed', 'pending_review'].includes(this.status)) return false;
  return new Date() > this.dueDate;
});

// Virtual for days until due
TrainingAssignmentSchema.virtual('daysUntilDue').get(function() {
  if (!this.dueDate) return null;
  // Calendar days in the plant (as utils/trainingHelpers.calculateDaysUntilDue)
  const { daysBetween, plantToday } = require('../config/timezone.config');
  return daysBetween(plantToday(), plantToday(new Date(this.dueDate)));
});

// Virtual for checking if recurrence has ended
TrainingAssignmentSchema.virtual('isRecurrenceActive').get(function() {
  if (!this.recurrence?.isRecurring) return false;
  if (!this.recurrence.endDate) return true; // No end date = always active
  return new Date() < this.recurrence.endDate;
});

// Virtual for total completions count
TrainingAssignmentSchema.virtual('totalCompletions').get(function() {
  return this.completionHistory?.length || 0;
});

// Method to mark content as viewed
TrainingAssignmentSchema.methods.markContentViewed = function(viewDuration) {
  if (!this.progress.contentViewed) {
    this.progress.contentViewed = true;
    this.progress.contentViewedAt = new Date();
  }
  if (viewDuration) {
    this.progress.contentViewDuration = (this.progress.contentViewDuration || 0) + viewDuration;
  }
  if (this.status === 'assigned') {
    this.status = 'in_progress';
  }
  return this.save();
};

// Method to start quiz
TrainingAssignmentSchema.methods.startQuiz = function() {
  if (!this.progress.quizStarted) {
    this.progress.quizStarted = true;
    this.progress.quizStartedAt = new Date();
  }
  if (this.status === 'assigned') {
    this.status = 'in_progress';
  }
  return this.save();
};

/**
 * Mark assignment as failed (user exhausted all attempts without passing)
 * @param {Object} lastAttemptData - Data from the final failed attempt
 */
TrainingAssignmentSchema.methods.markAsFailed = function(lastAttemptData) {
  this.status = 'failed';
  this.failedAt = new Date();
  this.progress.quizCompleted = true;
  this.progress.quizCompletedAt = new Date();
  
  // Store the last attempt info
  if (lastAttemptData) {
    this.latestAttempt = {
      attemptNumber: lastAttemptData.attemptNumber,
      score: lastAttemptData.score,
      percentage: lastAttemptData.percentage,
      passed: false,
      completedAt: lastAttemptData.completedAt || new Date(),
      timeSpent: lastAttemptData.timeSpent
    };
  }
  
  return this.save();
};

/**
 * Reset assignment for a new recurring cycle
 * Called by the scheduler when a recurring training comes due again
 * Can reset both completed and failed assignments
 */
TrainingAssignmentSchema.methods.resetForNewCycle = function() {
  // Only reset if this is a recurring assignment
  if (!this.recurrence?.isRecurring) {
    throw new Error('Cannot reset non-recurring assignment');
  }
  
  // Check if recurrence has ended
  if (this.recurrence.endDate && new Date() >= this.recurrence.endDate) {
    throw new Error('Recurrence period has ended');
  }
  
  // Save current cycle to history if completed or failed (with latestAttempt data)
  if (['completed', 'failed'].includes(this.status) && this.latestAttempt) {
    this.completionHistory.push({
      completedAt: this.completedAt || this.failedAt || new Date(),
      score: this.latestAttempt.score,
      percentage: this.latestAttempt.percentage,
      passed: this.latestAttempt.passed,
      attemptId: this.latestAttempt.attemptId,
      cycleNumber: this.recurrence.currentCycle
    });
  }
  
  // Calculate next due date
  const nextDueDate = calculateNextDueDate(
    this.completedAt || this.failedAt || new Date(),
    this.recurrence.frequency
  );
  
  // Reset all progress fields
  this.status = 'assigned';
  this.progress = {
    contentViewed: false,
    contentViewedAt: null,
    contentViewDuration: 0,
    quizStarted: false,
    quizStartedAt: null,
    quizCompleted: false,
    quizCompletedAt: null
  };
  this.latestAttempt = null;
  this.completedAt = null;
  this.failedAt = null;
  
  // Update recurrence tracking
  this.recurrence.currentCycle += 1;
  this.recurrence.currentCycleStartedAt = new Date();
  this.recurrence.lastResetAt = new Date();
  this.dueDate = nextDueDate;
  
  return this.save();
};

/**
 * Check if this recurring assignment needs to be reset for a new cycle
 * @returns {boolean} True if assignment should be reset
 */
TrainingAssignmentSchema.methods.needsRecurrenceReset = function() {
  // Must be recurring
  if (!this.recurrence?.isRecurring) return false;
  
  // Must be completed or failed (can't reset in-progress or pending assignments)
  if (!['completed', 'failed'].includes(this.status)) return false;
  
  // Check if recurrence has ended
  if (this.recurrence.endDate && new Date() >= this.recurrence.endDate) return false;
  
  // Calculate when the next cycle should start
  const endDate = this.completedAt || this.failedAt || this.recurrence.currentCycleStartedAt || this.assignedAt;
  const nextDueDate = calculateNextDueDate(
    endDate,
    this.recurrence.frequency
  );
  
  // If we're past the next due date, it's time to reset
  return new Date() >= nextDueDate;
};

// Pre-save middleware to handle status changes
TrainingAssignmentSchema.pre('save', function() {
  // Auto-complete if quiz passed (for trainings with quizzes)
  if (this.latestAttempt?.passed && this.status !== 'completed') {
    this.status = 'completed';
    this.completedAt = this.latestAttempt.completedAt || new Date();
    this.progress.quizCompleted = true;
    this.progress.quizCompletedAt = this.completedAt;
  }
  
  // Initialize recurrence fields for new recurring assignments
  if (this.isNew && this.recurrence?.isRecurring && !this.recurrence.currentCycleStartedAt) {
    this.recurrence.currentCycleStartedAt = new Date();
    this.recurrence.startDate = this.recurrence.startDate || new Date();
    this.recurrence.currentCycle = 1;
  }
  
});

/**
 * Static method to find all recurring assignments that need to be reset
 */
TrainingAssignmentSchema.statics.findDueForRecurrenceReset = async function() {
  // Find completed or failed recurring assignments
  const candidates = await this.find({
    'recurrence.isRecurring': true,
    status: { $in: ['completed', 'failed'] },
    $or: [
      { 'recurrence.endDate': null },
      { 'recurrence.endDate': { $gt: new Date() } }
    ]
  }).populate('training', 'title');
  
  // Filter to those that actually need reset
  const needsReset = [];
  for (const assignment of candidates) {
    if (assignment.needsRecurrenceReset()) {
      needsReset.push(assignment);
    }
  }
  
  return needsReset;
};

/**
 * Static method to get compliance statistics for a user
 */
TrainingAssignmentSchema.statics.getComplianceStats = async function(userId) {
  const assignments = await this.find({
    user: userId,
    'recurrence.isRecurring': true
  });
  
  let totalRequired = 0;
  let completedOnTime = 0;
  let currentlyFailed = 0;
  let currentlyOverdue = 0;
  
  assignments.forEach(assignment => {
    totalRequired += assignment.completionHistory.length + 1; // History + current cycle
    completedOnTime += assignment.completionHistory.filter(h => h.passed).length;
    if (assignment.status === 'completed') {
      completedOnTime += 1;
    } else if (assignment.status === 'failed') {
      currentlyFailed += 1;
    } else if (assignment.isOverdue) {
      currentlyOverdue += 1;
    }
  });
  
  return {
    totalRecurringAssignments: assignments.length,
    totalCyclesRequired: totalRequired,
    completedOnTime,
    currentlyFailed,
    currentlyOverdue,
    complianceRate: totalRequired > 0 ? Math.round((completedOnTime / totalRequired) * 100) : 100
  };
};

TrainingAssignmentSchema.plugin(softDelete);

module.exports = mongoose.model('TrainingAssignment', TrainingAssignmentSchema);
