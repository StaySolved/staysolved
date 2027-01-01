// server/models/TrainingAttempt.js

const mongoose = require('mongoose');
const softDelete = require('./plugins/softDeletePlugin');
const { TRAINING_ATTEMPT_STATUS, TRAINING_REVIEW_STATUS } = require('../constants/statusEnums');

// Check if model exists first
if (mongoose.models.TrainingAttempt) {
  module.exports = mongoose.models.TrainingAttempt;
  return;
}

const TrainingAttemptSchema = new mongoose.Schema({
  // Reference to the assignment
  assignment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TrainingAssignment',
    required: [true, 'Assignment reference is required']
  },

  // Denormalized for faster queries
  training: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Training',
    required: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  // Attempt number (1st, 2nd, 3rd, etc.)
  attemptNumber: {
    type: Number,
    required: true,
    min: 1
  },

  // Quiz state at time of attempt (snapshot for historical accuracy)
  quizSnapshot: {
    totalQuestions: Number,
    totalPoints: Number,
    passingScore: Number,
    timeLimit: Number
  },

  // Individual question responses
  responses: [{
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    questionText: String, // Snapshot of question
    questionType: String, // Snapshot of question type
    selectedOptionIds: [mongoose.Schema.Types.ObjectId],
    selectedOptionTexts: [String], // Snapshot of selected answers
    correctOptionIds: [mongoose.Schema.Types.ObjectId],
    isCorrect: Boolean,
    pointsEarned: {
      type: Number,
      default: 0
    },
    pointsPossible: {
      type: Number,
      default: 1
    },
    answeredAt: Date,
    // Fields for explanation/practical question types
    textResponse: { type: String, maxlength: 5000 },
    taskCompleted: { type: Boolean, default: false },
    reviewStatus: {
      type: String,
      enum: TRAINING_REVIEW_STATUS.values,
      default: TRAINING_REVIEW_STATUS.NOT_APPLICABLE
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    reviewNote: String
  }],

  // Attempt timing
  startedAt: {
    type: Date,
    required: true,
    default: Date.now
  },
  completedAt: {
    type: Date
  },
  timeSpent: {
    type: Number, // in seconds
    default: 0
  },

  // Scoring
  score: {
    correct: { type: Number, default: 0 },
    incorrect: { type: Number, default: 0 },
    unanswered: { type: Number, default: 0 },
    pointsEarned: { type: Number, default: 0 },
    pointsPossible: { type: Number, default: 0 }
  },

  // Calculated percentage
  percentage: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },

  // Pass/fail result
  passed: {
    type: Boolean,
    default: false
  },

  // Attempt status
  status: {
    type: String,
    enum: TRAINING_ATTEMPT_STATUS.values,
    default: TRAINING_ATTEMPT_STATUS.IN_PROGRESS
  },

  // Browser/device info for audit
  deviceInfo: {
    userAgent: String,
    platform: String,
    screenSize: String
  }
}, {
  timestamps: true
});

// Indexes
TrainingAttemptSchema.index({ assignment: 1, attemptNumber: 1 });
TrainingAttemptSchema.index({ user: 1, training: 1 });
TrainingAttemptSchema.index({ training: 1, status: 1 });
TrainingAttemptSchema.index({ completedAt: 1 });

// Method to submit an answer
TrainingAttemptSchema.methods.submitAnswer = function(questionId, selectedOptionIds, question, extraData = {}) {
  // Find existing response or create new
  let response = this.responses.find(r => r.questionId.toString() === questionId.toString());

  if (!response) {
    response = {
      questionId: questionId,
      questionText: question.questionText,
      questionType: question.questionType,
      selectedOptionIds: [],
      selectedOptionTexts: [],
      correctOptionIds: [],
      isCorrect: false,
      pointsEarned: 0,
      pointsPossible: question.points || 1,
      reviewStatus: 'not_applicable'
    };
    this.responses.push(response);
    response = this.responses[this.responses.length - 1];
  }

  response.answeredAt = new Date();

  if (question.questionType === 'explanation') {
    response.textResponse = extraData.textResponse || '';
    response.reviewStatus = 'pending';
    response.isCorrect = false;
    response.pointsEarned = 0;
  } else if (question.questionType === 'practical') {
    response.taskCompleted = extraData.taskCompleted || false;
    response.reviewStatus = 'pending';
    response.isCorrect = false;
    response.pointsEarned = 0;
  } else {
    // Existing logic for multiple_choice / true_false
    response.selectedOptionIds = selectedOptionIds;
    response.selectedOptionTexts = question.options
      .filter(o => selectedOptionIds.includes(o._id.toString()))
      .map(o => o.text);
    response.correctOptionIds = question.options
      .filter(o => o.isCorrect)
      .map(o => o._id);

    const correctIds = response.correctOptionIds.map(id => id.toString()).sort();
    const selectedIds = selectedOptionIds.map(id => id.toString()).sort();
    response.isCorrect = JSON.stringify(correctIds) === JSON.stringify(selectedIds);
    response.pointsEarned = response.isCorrect ? response.pointsPossible : 0;
  }

  return this.save();
};

// Method to complete the attempt
TrainingAttemptSchema.methods.complete = function() {
  this.completedAt = new Date();
  this.timeSpent = Math.floor((this.completedAt - this.startedAt) / 1000);

  // Check if there are any responses pending manager review
  const hasPendingReview = this.responses.some(r => r.reviewStatus === 'pending');

  // Calculate scores from auto-graded questions only
  let correct = 0;
  let incorrect = 0;
  let pointsEarned = 0;
  let pointsPossible = 0;
  let pendingCount = 0;

  this.responses.forEach(r => {
    pointsPossible += r.pointsPossible;
    if (r.reviewStatus === 'pending') {
      pendingCount++;
      return;
    }
    if (r.isCorrect) {
      correct++;
      pointsEarned += r.pointsEarned;
    } else if (r.selectedOptionIds.length > 0) {
      incorrect++;
    }
  });

  const unanswered = Math.max(0, (this.quizSnapshot?.totalQuestions || 0) - correct - incorrect - pendingCount);

  this.score = {
    correct,
    incorrect,
    unanswered,
    pointsEarned,
    pointsPossible: pointsPossible || this.quizSnapshot?.totalPoints || 0
  };

  // Calculate percentage
  this.percentage = this.score.pointsPossible > 0
    ? Math.round((this.score.pointsEarned / this.score.pointsPossible) * 100)
    : 0;

  if (hasPendingReview) {
    this.status = 'pending_review';
    this.passed = false;
  } else {
    this.status = 'completed';
    this.passed = this.percentage >= (this.quizSnapshot?.passingScore || 80);
  }

  return this.save();
};

// Method for manager to review an explanation/practical response
TrainingAttemptSchema.methods.reviewResponse = function(questionId, approved, reviewerId, reviewNote) {
  const response = this.responses.find(r => r.questionId.toString() === questionId.toString());
  if (!response) throw new Error('Response not found');
  if (response.reviewStatus !== 'pending') throw new Error('Response is not pending review');

  response.reviewStatus = approved ? 'approved' : 'rejected';
  response.reviewedBy = reviewerId;
  response.reviewedAt = new Date();
  response.reviewNote = reviewNote || '';
  response.isCorrect = approved;
  response.pointsEarned = approved ? response.pointsPossible : 0;

  // Check if all pending reviews are resolved
  const stillPending = this.responses.some(r => r.reviewStatus === 'pending');

  if (!stillPending && this.status === 'pending_review') {
    // Recalculate scores now that all reviews are done
    let correct = 0, incorrect = 0, pointsEarned = 0, pointsPossible = 0;
    this.responses.forEach(r => {
      pointsPossible += r.pointsPossible;
      if (r.isCorrect) {
        correct++;
        pointsEarned += r.pointsEarned;
      } else {
        incorrect++;
      }
    });

    this.score = { correct, incorrect, unanswered: 0, pointsEarned, pointsPossible };
    this.percentage = pointsPossible > 0 ? Math.round((pointsEarned / pointsPossible) * 100) : 0;
    this.passed = this.percentage >= (this.quizSnapshot?.passingScore || 80);
    this.status = 'completed';
  }

  return this.save();
};

// Static method to get attempt count for an assignment
// Only counts 'completed' attempts - abandoned attempts don't count against the limit
TrainingAttemptSchema.statics.getAttemptCount = async function(assignmentId) {
  return this.countDocuments({
    assignment: assignmentId,
    status: { $in: ['completed', 'timed_out', 'pending_review'] }
  });
};

TrainingAttemptSchema.plugin(softDelete);

module.exports = mongoose.model('TrainingAttempt', TrainingAttemptSchema);
