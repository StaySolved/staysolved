// server/utils/trainingHelpers.js
// Centralized helper functions for Training/LMS routes

const { holdsPermission } = require('../config/permissions');
const { daysBetween, plantToday } = require('../config/timezone.config');
const mongoose = require('mongoose');
const { logger } = require('./errorHandler');
const { FREQUENCY_DISPLAY_NAMES } = require('./scheduleConstants');

// Lazy-loaded models to avoid circular dependencies
let Training, TrainingAssignment, User, Role;

const getModels = () => {
  if (!Training) Training = require('../models/Training');
  if (!TrainingAssignment) TrainingAssignment = require('../models/TrainingAssignment');
  if (!User) User = require('../models/User');
  if (!Role) Role = require('../models/Role');
  return { Training, TrainingAssignment, User, Role };
};

// ============= CONSTANTS =============

/**
 * Valid training categories
 */
const TRAINING_CATEGORIES = ['safety', 'quality', 'operations', 'equipment', 'compliance', 'onboarding', 'other'];

/**
 * Valid assignment statuses
 */
const ASSIGNMENT_STATUSES = ['assigned', 'in_progress', 'completed', 'failed', 'expired', 'waived', 'pending_review'];

/**
 * Valid attempt statuses
 */
const ATTEMPT_STATUSES = ['in_progress', 'completed', 'abandoned', 'timed_out', 'pending_review'];

/**
 * Statuses that count as "finished" for score calculations
 */
const COUNTABLE_ATTEMPT_STATUSES = ['completed', 'timed_out', 'abandoned'];

/**
 * Statuses that exclude assignment from overdue calculations
 */
const NON_OVERDUE_STATUSES = ['completed', 'waived', 'failed', 'pending_review'];

/**
 * Permissions required to view training reports
 * Used by requireTrainingReportPermission middleware and report endpoints
 */
const TRAINING_REPORT_PERMISSIONS = ['MANAGE_TRAINING', 'VIEW_TRAINING_REPORTS'];

// ============= QUIZ HELPERS =============

/**
 * Calculate quiz statistics from questions array
 * @param {Array} questions - Array of question objects
 * @returns {Object} Stats with totalQuestions and totalPoints
 */
const calculateQuizStats = (questions) => {
  if (!questions || questions.length === 0) {
    return { totalQuestions: 0, totalPoints: 0 };
  }
  return {
    totalQuestions: questions.length,
    totalPoints: questions.reduce((sum, q) => sum + (q.points || 1), 0)
  };
};

/**
 * Format questions for quiz display (strips correct answers)
 * @param {Array} questions - Array of question objects with answers
 * @returns {Array} Formatted questions safe for client display
 */
const formatQuestionsForQuiz = (questions) => {
  if (!questions || !Array.isArray(questions)) return [];
  
  return questions.map(q => ({
    _id: q._id,
    questionText: q.questionText,
    questionType: q.questionType,
    // Only include options for types that have them
    options: ['multiple_choice', 'true_false'].includes(q.questionType)
      ? q.options.map(o => ({ _id: o._id, text: o.text }))
      : [],
    points: q.points,
    // Include count of correct answers so frontend knows if multi-select is allowed
    correctAnswerCount: q.options?.filter(o => o.isCorrect).length || 0
  }));
};

/**
 * Build answered questions map from attempt responses
 * @param {Array} responses - Array of response objects from attempt
 * @returns {Object} Map of questionId to selectedOptionIds array
 */
const buildAnsweredQuestionsMap = (responses) => {
  const answeredQuestions = {};

  if (responses && responses.length > 0) {
    responses.forEach(response => {
      if (response.questionType === 'explanation') {
        answeredQuestions[response.questionId.toString()] = { textResponse: response.textResponse || '' };
      } else if (response.questionType === 'practical') {
        answeredQuestions[response.questionId.toString()] = { taskCompleted: response.taskCompleted || false };
      } else {
        answeredQuestions[response.questionId.toString()] = response.selectedOptionIds || [];
      }
    });
  }
  
  return answeredQuestions;
};

// ============= STATISTICS HELPERS =============

/**
 * Update training statistics using aggregation pipeline (optimized)
 * Replaces the N+1 query pattern with a single aggregation
 * @param {string} trainingId - Training document ID
 */
const updateTrainingStats = async (trainingId) => {
  const { Training, TrainingAssignment } = getModels();
  try {
    const stats = await TrainingAssignment.aggregate([
      { $match: { training: new mongoose.Types.ObjectId(trainingId) } },
      {
        $group: {
          _id: null,
          totalAssigned: { $sum: 1 },
          totalCompleted: { 
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } 
          },
          totalPassed: { 
            $sum: { 
              $cond: [
                { $and: [
                  { $eq: ['$status', 'completed'] },
                  { $eq: ['$latestAttempt.passed', true] }
                ]}, 
                1, 0
              ] 
            } 
          },
          scores: {
            $push: {
              $cond: [
                { $and: [
                  { $eq: ['$status', 'completed'] },
                  { $ne: ['$latestAttempt.percentage', null] }
                ]},
                '$latestAttempt.percentage',
                '$$REMOVE'
              ]
            }
          }
        }
      }
    ]);

    const result = stats[0] || { totalAssigned: 0, totalCompleted: 0, totalPassed: 0, scores: [] };
    const avgScore = result.scores.length > 0
      ? Math.round(result.scores.reduce((a, b) => a + b, 0) / result.scores.length)
      : 0;
    
    await Training.findByIdAndUpdate(trainingId, {
      'stats.totalAssigned': result.totalAssigned,
      'stats.totalCompleted': result.totalCompleted,
      'stats.totalPassed': result.totalPassed,
      'stats.averageScore': avgScore
    });

    logger.info('Training stats updated via aggregation', {
      trainingId,
      totalAssigned: result.totalAssigned,
      totalCompleted: result.totalCompleted
    });
  } catch (error) {
    logger.error('Error updating training stats', { trainingId, error: error.message });
  }
};

/**
 * Get real-time training stats using aggregation
 * @param {Array} trainingIds - Array of training ObjectIds
 * @returns {Map} Map of trainingId string to stats object
 */
const getTrainingStatsMap = async (trainingIds) => {
  const { TrainingAssignment } = getModels();
  const statsAggregation = await TrainingAssignment.aggregate([
    { $match: { training: { $in: trainingIds } } },
    {
      $group: {
        _id: '$training',
        totalAssigned: { $sum: 1 },
        totalCompleted: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
        },
        totalFailed: {
          $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] }
        },
        totalInProgress: {
          $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] }
        },
        totalOverdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $not: { $in: ['$status', NON_OVERDUE_STATUSES] } },
                  { $ne: ['$dueDate', null] },
                  { $lt: ['$dueDate', new Date()] }
                ]
              },
              1,
              0
            ]
          }
        },
        completedWithScores: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'completed'] },
                  { $ne: ['$latestAttempt.percentage', null] }
                ]
              },
              {
                percentage: '$latestAttempt.percentage',
                passed: '$latestAttempt.passed'
              },
              null
            ]
          }
        },
        failedWithScores: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'failed'] },
                  { $ne: ['$latestAttempt.percentage', null] }
                ]
              },
              { percentage: '$latestAttempt.percentage' },
              null
            ]
          }
        }
      }
    }
  ]);

  // Build stats map
  const statsMap = new Map();
  statsAggregation.forEach(stat => {
    const validScores = stat.completedWithScores.filter(s => s !== null);
    const validFailedScores = stat.failedWithScores.filter(s => s !== null);
    
    const avgScore = validScores.length > 0
      ? Math.round(validScores.reduce((sum, s) => sum + s.percentage, 0) / validScores.length)
      : 0;
    const avgFailedScore = validFailedScores.length > 0
      ? Math.round(validFailedScores.reduce((sum, s) => sum + s.percentage, 0) / validFailedScores.length)
      : 0;
    const passRate = validScores.length > 0
      ? Math.round((validScores.filter(s => s.passed).length / validScores.length) * 100)
      : 0;
    const completionRate = stat.totalAssigned > 0
      ? Math.round((stat.totalCompleted / stat.totalAssigned) * 100)
      : 0;

    statsMap.set(stat._id.toString(), {
      totalAssigned: stat.totalAssigned,
      totalCompleted: stat.totalCompleted,
      totalFailed: stat.totalFailed,
      totalInProgress: stat.totalInProgress,
      totalOverdue: stat.totalOverdue,
      completionRate,
      avgScore,
      avgFailedScore,
      passRate,
      totalPassed: validScores.filter(s => s.passed).length
    });
  });

  return statsMap;
};

/**
 * Get empty stats object for trainings with no assignments
 * @returns {Object} Empty stats object
 */
const getEmptyTrainingStats = () => ({
  totalAssigned: 0,
  totalCompleted: 0,
  totalFailed: 0,
  totalInProgress: 0,
  totalOverdue: 0,
  completionRate: 0,
  avgScore: 0,
  avgFailedScore: 0,
  passRate: 0,
  totalPassed: 0
});

// ============= USER ACCESS HELPERS =============

/**
 * Get user IDs that a viewer can access for training reports
 * HR/Training Admins (MANAGE_TRAINING): Can see ALL users
 * Managers (VIEW_TRAINING_REPORTS): Can see direct reports only
 * 
 * @param {string} viewerId - The ID of the user trying to view training history
 * @returns {Promise<{userIds: string[], directReports: Object[], isAdmin: boolean}>}
 */
const getViewableTrainingUserIds = async (viewerId) => {
  const { User } = getModels();
  try {
    // Get the viewer with their role and permissions
    const viewer = await User.findById(viewerId)
      .populate({
        path: 'dynamicRole',
        populate: { path: 'permissions' }
      })
      .populate({
        path: 'additionalRoles',
        populate: { path: 'permissions' }
      })
      .lean();
    
    if (!viewer) {
      return { userIds: [viewerId], directReports: [], isAdmin: false };
    }
    
    // Check if viewer has MANAGE_TRAINING permission - they can see everyone
    const viewerPermissions = viewer.allPermissions || [];
    if (holdsPermission(viewerPermissions, 'MANAGE_TRAINING')) {
      const allUsers = await User.find({ deletedAt: null })
        .populate('dynamicRole', 'name key')
        .select('_id name email dynamicRole')
        .sort({ name: 1 })
        .lean();
      
      logger.info('Training admin accessing user history - returning all users', {
        viewerId,
        totalUsers: allUsers.length
      });
      
      return {
        userIds: allUsers.map(u => u._id.toString()),
        directReports: allUsers,
        isAdmin: true
      };
    }
    
    // The people who report to them (services/peopleService.js): the ones set to, and the
    // ones with nobody set in a role under theirs who share their crew or an area
    const directReports = await require('../services/peopleService').reportsOf(viewerId);

    // User IDs include self and direct reports
    const userIds = [viewerId, ...directReports.map(dr => dr._id.toString())];
    
    logger.info('Manager retrieving viewable training users', {
      viewerId,
      viewerRole: viewer.dynamicRole?.name,
      directReportCount: directReports.length
    });
    
    return {
      userIds,
      directReports,
      isAdmin: false
    };
  } catch (error) {
    logger.error('Error getting viewable training user IDs', { viewerId, error: error.message });
    return { userIds: [viewerId], directReports: [], isAdmin: false };
  }
};

// ============= ASSIGNMENT HELPERS =============

/**
 * Check if an assignment is overdue
 * @param {Object} assignment - Assignment object with dueDate and status
 * @returns {boolean} True if overdue
 */
const isAssignmentOverdue = (assignment) => {
  return assignment.dueDate && 
         new Date() > new Date(assignment.dueDate) && 
         !NON_OVERDUE_STATUSES.includes(assignment.status);
};

/**
 * Calculate days until due date
 * @param {Date|string} dueDate - Due date
 * @returns {number|null} Days until due (negative if overdue), null if no due date
 */
const calculateDaysUntilDue = (dueDate) => {
  if (!dueDate) return null;
  // Calendar days in the plant: due tomorrow is 1 whether it is 8 in the morning or 8 at night
  return daysBetween(plantToday(), plantToday(new Date(dueDate)));
};

/**
 * Format assignment for client display with computed fields
 * @param {Object} assignment - Assignment document (lean)
 * @returns {Object} Formatted assignment with isOverdue and daysUntilDue
 */
const formatAssignmentForDisplay = (assignment) => {
  return {
    ...assignment,
    isOverdue: isAssignmentOverdue(assignment),
    daysUntilDue: calculateDaysUntilDue(assignment.dueDate)
  };
};

/**
 * Format recurrence info for display
 * @param {Object} recurrence - Recurrence object from assignment
 * @param {Array} completionHistory - Completion history array
 * @returns {Object|null} Formatted recurrence info or null
 */
const formatRecurrenceInfo = (recurrence, completionHistory = []) => {
  if (!recurrence?.isRecurring) return null;
  
  return {
    frequency: recurrence.frequency,
    frequencyLabel: FREQUENCY_DISPLAY_NAMES[recurrence.frequency],
    currentCycle: recurrence.currentCycle,
    totalCompletions: completionHistory.length
  };
};

// ============= REPORT HELPERS =============

/**
 * Calculate completion rate as a percentage
 * @param {number} completed - Number of completed items
 * @param {number} total - Total number of items
 * @returns {number} Completion rate as integer percentage (0-100)
 */
const calculateCompletionRate = (completed, total) => {
  return total > 0 ? Math.round((completed / total) * 100) : 0;
};

/**
 * Calculate average score from an array of scores
 * @param {Array<number>} scores - Array of numeric scores
 * @returns {number} Average score as integer (0-100), or 0 if empty
 */
const calculateAverageScore = (scores) => {
  if (!scores || scores.length === 0) return 0;
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
};

/**
 * Calculate average score from assignments with latestAttempt data
 * @param {Array} assignments - Array of assignment objects with latestAttempt.percentage
 * @returns {number} Average score as integer (0-100), or 0 if no valid scores
 */
const calculateAverageScoreFromAssignments = (assignments) => {
  const validScores = assignments
    .filter(a => a.latestAttempt?.percentage != null)
    .map(a => a.latestAttempt.percentage);
  return calculateAverageScore(validScores);
};

/**
 * Group assignments by status
 * @param {Array} assignments - Array of assignment documents
 * @returns {Object} Assignments grouped by status
 */
const groupAssignmentsByStatus = (assignments) => {
  return {
    assigned: assignments.filter(a => a.status === 'assigned'),
    in_progress: assignments.filter(a => a.status === 'in_progress'),
    completed: assignments.filter(a => a.status === 'completed'),
    failed: assignments.filter(a => a.status === 'failed'),
    expired: assignments.filter(a => a.status === 'expired'),
    waived: assignments.filter(a => a.status === 'waived')
  };
};

/**
 * Get assignment counts grouped by status
 * More efficient than groupAssignmentsByStatus when only counts are needed
 * @param {Array} assignments - Array of assignment documents
 * @returns {Object} Counts for each status
 */
const getAssignmentStatusCounts = (assignments) => {
  const byStatus = groupAssignmentsByStatus(assignments);
  return {
    assigned: byStatus.assigned.length,
    in_progress: byStatus.in_progress.length,
    completed: byStatus.completed.length,
    failed: byStatus.failed.length,
    expired: byStatus.expired.length,
    waived: byStatus.waived.length
  };
};

/**
 * Calculate user compliance stats using aggregation
 * @param {Array} userIds - Array of user ID strings
 * @returns {Promise<Object>} Compliance statistics
 */
const calculateUserComplianceStats = async (userIds) => {
  const { TrainingAssignment } = getModels();
  const userComplianceStats = await TrainingAssignment.aggregate([
    { $match: { user: { $in: userIds.map(id => new mongoose.Types.ObjectId(id)) } } },
    {
      $group: {
        _id: '$user',
        totalAssigned: { $sum: 1 },
        completed: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
        },
        failed: {
          $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] }
        },
        overdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $not: { $in: ['$status', NON_OVERDUE_STATUSES] } },
                  { $ne: ['$dueDate', null] },
                  { $lt: ['$dueDate', new Date()] }
                ]
              },
              1,
              0
            ]
          }
        }
      }
    }
  ]);

  // Categorize users by compliance status
  let usersCompliant = 0;
  let usersNeedingAttention = 0;
  let usersWithOverdue = 0;
  let usersWithFailed = 0;

  userComplianceStats.forEach(user => {
    if (user.failed > 0) usersWithFailed++;
    if (user.overdue > 0) {
      usersWithOverdue++;
    } else if (user.totalAssigned > 0) {
      const rate = (user.completed / user.totalAssigned) * 100;
      if (rate >= 80) {
        usersCompliant++;
      } else {
        usersNeedingAttention++;
      }
    }
  });

  return {
    userComplianceStats,
    usersCompliant,
    usersNeedingAttention,
    usersWithOverdue,
    usersWithFailed,
    usersWithNoAssignments: userIds.length - userComplianceStats.length
  };
};

/**
 * Calculate attempt statistics from attempts array
 * @param {Array} attempts - Array of attempt documents
 * @returns {Object} Computed statistics
 */
const calculateAttemptStats = (attempts) => {
  // Only count completed, timed_out, and abandoned attempts
  const countableAttempts = attempts.filter(a => COUNTABLE_ATTEMPT_STATUSES.includes(a.status));
  const totalQuizAttempts = countableAttempts.length;
  const passedAttempts = countableAttempts.filter(a => a.passed).length;
  const failedAttempts = countableAttempts.filter(a => !a.passed).length;
  
  const overallPassRate = totalQuizAttempts > 0 
    ? Math.round((passedAttempts / totalQuizAttempts) * 100) 
    : 0;
  const averageScore = totalQuizAttempts > 0
    ? Math.round(countableAttempts.reduce((sum, a) => sum + (a.percentage || 0), 0) / totalQuizAttempts)
    : 0;
  const averageTimePerQuiz = totalQuizAttempts > 0
    ? Math.round(countableAttempts.reduce((sum, a) => sum + (a.timeSpent || 0), 0) / totalQuizAttempts)
    : 0;

  return {
    totalQuizAttempts,
    passedAttempts,
    failedAttempts,
    overallPassRate,
    averageScore,
    averageTimePerQuiz
  };
};

/**
 * Calculate recurring training statistics
 * @param {Array} assignments - Array of assignment documents
 * @returns {Object} Recurring training statistics
 */
const calculateRecurringStats = (assignments) => {
  const recurringAssignments = assignments.filter(a => a.recurrence?.isRecurring);
  const recurringTrainings = recurringAssignments.length;
  const completedCycles = recurringAssignments.reduce((sum, a) =>
    sum + (a.completionHistory?.length || 0) + (a.status === 'completed' ? 1 : 0), 0
  );
  const complianceRate = recurringTrainings > 0
    ? Math.round((recurringAssignments.filter(a => a.status === 'completed').length / recurringTrainings) * 100)
    : 100;

  return {
    recurringTrainings,
    completedCycles,
    complianceRate
  };
};

// ============= SHARED QUERY HELPERS =============

/**
 * Statuses that should not be cascaded or waived (terminal statuses)
 * Used by roleTrainingConfig cascade updates and delete cleanup
 */
const NON_TERMINAL_STATUSES_EXCLUDE = ['completed', 'waived', 'failed'];

/**
 * Find all active users assigned to a role (primary or additional)
 * @param {string} roleId - Role ObjectId
 * @param {string} [selectFields='_id'] - Fields to select
 * @returns {Promise<Array>} Array of user documents
 */
const getUsersInRole = async (roleId, selectFields = '_id') => {
  const { User } = getModels();
  return User.find({
    deletedAt: null,
    $or: [
      { dynamicRole: roleId },
      { additionalRoles: roleId }
    ]
  }).select(selectFields).lean();
};

/**
 * Validate that a role exists and is active (not soft-deleted)
 * @param {string} roleId - Role ObjectId
 * @returns {Promise<Object>} The role document
 * @throws {APIError} If role not found or inactive
 */
const validateActiveRole = async (roleId) => {
  const { Role } = getModels();
  const { APIError } = require('./APIError');
  const role = await Role.findById(roleId);
  if (!role || role.deletedAt) {
    throw new APIError('Role not found or inactive', 404);
  }
  return role;
};

/**
 * Validate that trainings exist and are active (not soft-deleted)
 * @param {Array<string>} trainingIds - Array of training ObjectIds
 * @returns {Promise<Array>} Array of found training documents
 * @throws {APIError} If any training not found or inactive
 */
const validateActiveTrainings = async (trainingIds) => {
  const { Training } = getModels();
  const { APIError } = require('./APIError');
  const uniqueIds = [...new Set(trainingIds)];
  const trainings = await Training.find({
    _id: { $in: uniqueIds },
    deletedAt: null
  }).select('_id title isPublished');

  if (trainings.length !== uniqueIds.length) {
    throw new APIError('One or more trainings not found or inactive', 400);
  }
  return trainings;
};

/**
 * Validate a single training exists and is published
 * @param {string} trainingId - Training ObjectId
 * @returns {Promise<Object>} The training document
 * @throws {APIError} If training not found or unpublished
 */
const validatePublishedTraining = async (trainingId) => {
  const { Training } = getModels();
  const { APIError } = require('./APIError');
  const training = await Training.findById(trainingId);
  if (!training) {
    throw new APIError('Training not found', 404);
  }
  if (!training.isPublished) {
    throw new APIError('Cannot configure unpublished training for role', 400);
  }
  return training;
};

/**
 * Normalize phase ordering — ensures each phase and its trainings have sequential order values
 * @param {Array} phases - Array of phase objects
 * @returns {Array} Phases with normalized order values
 */
const normalizePhaseOrdering = (phases) => {
  return phases.map((phase, idx) => ({
    ...phase,
    order: phase.order ?? idx,
    trainings: phase.trainings.map((t, tidx) => ({
      ...t,
      order: t.order ?? tidx
    }))
  }));
};

/**
 * Validate all training references in onboarding template phases
 * @param {Array} phases - Array of phase objects with trainings
 * @returns {Promise<Array>} Array of validated training documents
 * @throws {APIError} If any training not found or inactive
 */
const validatePhaseTrainings = async (phases) => {
  const allTrainingIds = phases.flatMap(p => p.trainings.map(t => t.training));
  return validateActiveTrainings(allTrainingIds);
};

// ============= PERMISSION HELPERS =============

/**
 * Check if user has permission to view training reports
 * @param {Object} user - User object with hasAnyPermission method
 * @returns {boolean} True if user has report permission
 */
const hasTrainingReportPermission = (user) => {
  return user.hasAnyPermission(TRAINING_REPORT_PERMISSIONS);
};

/**
 * Middleware to check training report permissions
 * Use this to replace repeated permission checks in report endpoints
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
const requireTrainingReportPermission = (req, res, next) => {
  const { APIError } = require('./APIError');

  if (!hasTrainingReportPermission(req.user)) {
    throw new APIError('You do not have permission to view training reports', 403);
  }
  next();
};

// ============= EXPORT =============

module.exports = {
  // Constants
  TRAINING_CATEGORIES,
  ASSIGNMENT_STATUSES,
  ATTEMPT_STATUSES,
  COUNTABLE_ATTEMPT_STATUSES,
  NON_OVERDUE_STATUSES,
  TRAINING_REPORT_PERMISSIONS,

  // Quiz helpers
  calculateQuizStats,
  formatQuestionsForQuiz,
  buildAnsweredQuestionsMap,

  // Statistics helpers
  updateTrainingStats,
  getTrainingStatsMap,
  getEmptyTrainingStats,

  // User access helpers
  getViewableTrainingUserIds,

  // Assignment helpers
  isAssignmentOverdue,
  calculateDaysUntilDue,
  formatAssignmentForDisplay,
  formatRecurrenceInfo,

  // Report helpers
  calculateCompletionRate,
  calculateAverageScore,
  calculateAverageScoreFromAssignments,
  groupAssignmentsByStatus,
  getAssignmentStatusCounts,
  calculateUserComplianceStats,
  calculateAttemptStats,
  calculateRecurringStats,

  // Permission helpers
  hasTrainingReportPermission,
  requireTrainingReportPermission,

  // Shared query helpers
  NON_TERMINAL_STATUSES_EXCLUDE,
  getUsersInRole,
  validateActiveRole,
  validateActiveTrainings,
  validatePublishedTraining,
  normalizePhaseOrdering,
  validatePhaseTrainings
};
