// server/routes/training.js

const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');

// Middleware
const { APIError, catchAsync } = require('../utils/APIError');
const { handleValidationErrors } = require('../utils/trainingValidation');
const { auth, authAny } = require('../middleware/auth');
const { requireElectronicSignature } = require('../middleware/electronicSignature');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');

// Utils
const responsePatterns = require('../utils/responseHelper');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const {
  createMulterConfig,
  deleteCloudinaryFiles,
  cleanupUploadedFiles
} = require('../utils/fileUtils');
const { isValidFrequency, getFrequencyValues, FREQUENCY_DISPLAY_NAMES } = require('../utils/scheduleConstants');
const { calculateNextDueDate } = require('../utils/scheduleCalculations');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE } = require('../constants/pagination');
const { TRAINING_ASSIGNMENT_STATUS, TRAINING_ATTEMPT_STATUS } = require('../constants/statusEnums');

// Centralized Training Helpers
const {
  // Constants
  NON_OVERDUE_STATUSES,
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
  formatRecurrenceInfo,
  // Report helpers
  calculateCompletionRate,
  calculateAverageScoreFromAssignments,
  groupAssignmentsByStatus,
  calculateUserComplianceStats,
  calculateAttemptStats,
  calculateRecurringStats,
  // Permission helpers
  requireTrainingReportPermission
} = require('../utils/trainingHelpers');
const { endOfPlantDay } = require('../config/timezone.config');

// Validation chains
const { trainingValidationChains } = require('../utils/trainingValidation');

// Models
const Training = require('../models/Training');
const TrainingAssignment = require('../models/TrainingAssignment');
const TrainingAttempt = require('../models/TrainingAttempt');
const User = require('../models/User');

// Multer configuration
const multer = require('multer');
const { searchRegex } = require('../utils/textSearch');

// Server-side HTML sanitization for defense-in-depth (client uses DOMPurify)
const sanitizeRichContent = (trainingData) => {
  if (!trainingData?.sections) return;
  for (const section of trainingData.sections) {
    if (section.type === 'in-app' && section.content?.richContent) {
      // Strip <script> tags and on* event handlers
      section.content.richContent = section.content.richContent
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/\son\w+\s*=\s*["'][^"']*["']/gi, '')
        .replace(/\son\w+\s*=\s*[^\s>]*/gi, '');
    }
  }
};

// Multer configuration for file uploads
const upload = multer(createMulterConfig('staysolved-training', 'training'));

// ============================================================================
// CRITICAL: Route order matters in Express!
// Specific routes (/assignments/*, /reports/*, /scheduler/*) MUST come BEFORE parameterized routes (/:id)
// Otherwise /:id will match "assignments", "reports", "scheduler" as the id parameter
// ============================================================================

// ============= SCHEDULER ROUTES (FOR ADMIN/TESTING - MUST BE BEFORE /:id) =============

// GET /api/training/scheduler/status - Get scheduler status
router.get('/scheduler/status',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const schedulerService = req.app.locals.services?.scheduler;
    
    if (!schedulerService) {
      throw new APIError('Scheduler service not available', 503);
    }
    
    const status = schedulerService.getJobStatus();
    
    responsePatterns.success(res, { scheduler: status });
  })
);

// POST /api/training/scheduler/trigger-recurrence-check - Manually trigger recurrence check
router.post('/scheduler/trigger-recurrence-check',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  catchAsync(async (req, res) => {
    const schedulerService = req.app.locals.services?.scheduler;
    
    if (!schedulerService) {
      throw new APIError('Scheduler service not available', 503);
    }
    
    logger.info('Manual training recurrence check triggered', { triggeredBy: req.user.id });
    
    const result = await schedulerService.triggerTrainingRecurrenceCheck();
    
    responsePatterns.success(res, { 
      result,
      message: `Recurrence check completed: ${result.reset} assignments reset, ${result.errors} errors`
    });
  })
);

// GET /api/training/scheduler/pending-resets - Get assignments pending recurrence reset
router.get('/scheduler/pending-resets',
  auth(['MANAGE_TRAINING']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const pendingResets = await TrainingAssignment.findDueForRecurrenceReset();
    
    responsePatterns.success(res, { 
      count: pendingResets.length,
      assignments: pendingResets.map(a => ({
        _id: a._id,
        trainingId: a.training?._id,
        trainingTitle: a.training?.title,
        userId: a.user,
        currentCycle: a.recurrence?.currentCycle,
        completedAt: a.completedAt,
        frequency: a.recurrence?.frequency
      }))
    });
  })
);

// ============= FREQUENCY OPTIONS ROUTE (MUST BE BEFORE /:id) =============

// GET /api/training/frequencies - Get available frequency options
router.get('/frequencies',
  auth(['VIEW_TRAINING']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const frequencies = getFrequencyValues().map(value => ({
      value,
      label: FREQUENCY_DISPLAY_NAMES[value]
    }));
    
    responsePatterns.success(res, { frequencies });
  })
);

// ============= ASSIGNMENT ROUTES (MUST BE FIRST - BEFORE /:id) =============

// GET /api/training/assignments/my - Get current user's assignments
router.get('/assignments/my',
  auth(['VIEW_TRAINING']),
  readOperationsLimiter,
  trainingValidationChains.getMyAssignments,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { status, page = DEFAULT_PAGE, limit = DEFAULT_PAGE_SIZE } = req.query;
    
    const query = { user: req.user.id };
    if (status) query.status = status;
    
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [assignments, total] = await Promise.all([
      TrainingAssignment.find(query)
        .populate({
          path: 'training',
          select: 'title description type category estimatedDuration thumbnail quiz.enabled isPublished'
        })
        .populate('assignedBy', 'name')
        .sort({ dueDate: 1, assignedAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      TrainingAssignment.countDocuments(query)
    ]);
    
    const filteredAssignments = assignments
      .filter(a => a.training?.isPublished)
      .map(a => ({
        ...a,
        isOverdue: isAssignmentOverdue(a),
        daysUntilDue: calculateDaysUntilDue(a.dueDate)
      }));
    
    logger.info('User assignments retrieved', {
      userId: req.user.id,
      count: filteredAssignments.length,
      queryTime: Date.now() - startTime
    });
    
    responsePatterns.success(res, {
      assignments: filteredAssignments,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalItems: total,
        itemsPerPage: parseInt(limit)
      }
    });
  })
);

// GET /api/training/assignments/stats
router.get('/assignments/stats',
  auth(['VIEW_TRAINING']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const userId = req.user.id;

    // Get IDs of published trainings to match the /assignments/my filter
    const publishedTrainingIds = await Training.find({ isPublished: true }).distinct('_id');
    const publishedFilter = { user: userId, training: { $in: publishedTrainingIds } };

    const [totalAssigned, completed, inProgress, overdue, recurringStats] = await Promise.all([
      TrainingAssignment.countDocuments(publishedFilter),
      TrainingAssignment.countDocuments({ ...publishedFilter, status: TRAINING_ASSIGNMENT_STATUS.COMPLETED }),
      TrainingAssignment.countDocuments({ ...publishedFilter, status: TRAINING_ASSIGNMENT_STATUS.IN_PROGRESS }),
      TrainingAssignment.countDocuments({
        ...publishedFilter,
        status: { $nin: [TRAINING_ASSIGNMENT_STATUS.COMPLETED, TRAINING_ASSIGNMENT_STATUS.WAIVED, TRAINING_ASSIGNMENT_STATUS.FAILED] },
        dueDate: { $lt: new Date() }
      }),
      TrainingAssignment.getComplianceStats(userId)
    ]);

    logger.info('User assignment stats retrieved', {
      userId: req.user.id,
      totalAssigned,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      stats: {
        totalAssigned,
        completed,
        inProgress,
        overdue,
        compliance: recurringStats
      }
    });
  })
);

// POST /api/training/assignments - Create assignment(s)
router.post('/assignments',
  auth([]),  // Just authenticate, check permissions manually below for OR logic
  writeOperationsLimiter,
  trainingValidationChains.createAssignments,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { 
      trainingId, 
      assignmentType, 
      userIds = [], 
      roleIds = [], 
      dueDate, 
      isMandatory, 
      notes,
      // New recurrence fields
      isRecurring = false,
      frequency = null,
      recurrenceEndDate = null
    } = req.body;
    
    // Check if user has ANY of the required permissions (OR logic)
    const hasAssignPermission = req.user.hasAnyPermission(['ASSIGN_TRAINING', 'MANAGE_TRAINING']);
    if (!hasAssignPermission) {
      throw new APIError('You do not have permission to assign trainings', 403);
    }
    
    const training = await Training.findById(trainingId);
    if (!training) {
      throw new APIError('Training not found', 404);
    }
    if (!training.isPublished) {
      throw new APIError('Cannot assign unpublished training', 400);
    }
    
    // Validate recurrence settings
    if (isRecurring) {
      if (!frequency) {
        throw new APIError('Frequency is required for recurring assignments', 400);
      }
      if (!isValidFrequency(frequency)) {
        throw new APIError(`Invalid frequency. Valid options: ${getFrequencyValues().join(', ')}`, 400);
      }
      if (!dueDate) {
        throw new APIError('Due date is required for recurring assignments (serves as first due date)', 400);
      }
    }
    
    let targetUserIds = [];
    
    if (assignmentType === 'roles' && roleIds.length > 0) {
      // Find users with the specified roles using dynamicRole field
      const usersWithRoles = await User.find({
        deletedAt: null,
        $or: [
          { dynamicRole: { $in: roleIds } },
          { additionalRoles: { $in: roleIds } }
        ]
      }).select('_id');
      
      targetUserIds = usersWithRoles.map(u => u._id.toString());
      
      if (targetUserIds.length === 0) {
        throw new APIError('No active users found with the selected roles', 400);
      }
    } else if (userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds }, deletedAt: null });
      if (users.length === 0) {
        throw new APIError('No valid users found', 400);
      }
      targetUserIds = users.map(u => u._id.toString());
    } else {
      throw new APIError('Either userIds or roleIds must be provided', 400);
    }
    
    const results = { created: [], skipped: [], updated: [] };
    
    for (const userId of targetUserIds) {
      try {
        // Build assignment data
        const assignmentData = {
          training: trainingId,
          user: userId,
          assignedBy: req.user.id,
          // Due by the end of that day in the plant
          dueDate: dueDate ? endOfPlantDay(dueDate) : undefined,
          priority: 'medium',
          isMandatory: isMandatory !== false,
          assignmentNotes: notes
        };
        
        // Add recurrence data if applicable
        if (isRecurring) {
          assignmentData.recurrence = {
            isRecurring: true,
            frequency: frequency,
            startDate: dueDate ? new Date(dueDate) : new Date(),
            endDate: recurrenceEndDate ? new Date(recurrenceEndDate) : null,
            currentCycle: 1,
            currentCycleStartedAt: new Date()
          };
        }
        
        const assignment = new TrainingAssignment(assignmentData);
        await assignment.save();
        results.created.push(userId);
        
      } catch (error) {
        if (error.code === 11000) {
          // Assignment already exists - check if we should update recurrence settings
          if (isRecurring) {
            try {
              const existingAssignment = await TrainingAssignment.findOne({
                training: trainingId,
                user: userId
              });
              
              if (existingAssignment && !existingAssignment.recurrence?.isRecurring) {
                // Update existing non-recurring to recurring
                existingAssignment.recurrence = {
                  isRecurring: true,
                  frequency: frequency,
                  startDate: dueDate ? new Date(dueDate) : new Date(),
                  endDate: recurrenceEndDate ? new Date(recurrenceEndDate) : null,
                  currentCycle: existingAssignment.completionHistory?.length + 1 || 1,
                  currentCycleStartedAt: new Date()
                };
                existingAssignment.dueDate = dueDate ? endOfPlantDay(dueDate) : existingAssignment.dueDate;
                await existingAssignment.save();
                results.updated.push(userId);
              } else {
                results.skipped.push(userId);
              }
            } catch (updateError) {
              logger.error('Error updating assignment to recurring', { 
                userId, 
                trainingId, 
                error: updateError.message 
              });
              results.skipped.push(userId);
            }
          } else {
            results.skipped.push(userId);
          }
        } else {
          throw error;
        }
      }
    }
    
    await updateTrainingStats(trainingId);

    auditLog(req, {
      action: 'CREATE',
      category: 'training',
      entityType: 'TrainingAssignment',
      entityId: trainingId,
      entityName: training.title,
      after: {
        trainingId,
        assignmentType: assignmentType || 'users',
        isRecurring,
        frequency,
        created: results.created.length,
        updated: results.updated.length,
        skipped: results.skipped.length
      }
    });

    logger.info('Training assignments created', {
      trainingId,
      assignmentType: assignmentType || 'users',
      isRecurring,
      frequency,
      createdCount: results.created.length,
      updatedCount: results.updated.length,
      skippedCount: results.skipped.length,
      assignedBy: req.user.id
    });
    
    let message = `${results.created.length} assignments created`;
    if (results.updated.length > 0) {
      message += `, ${results.updated.length} updated to recurring`;
    }
    if (results.skipped.length > 0) {
      message += `, ${results.skipped.length} skipped (already assigned)`;
    }
    
    responsePatterns.success(res, {
      results,
      message
    }, 'Assignments processed', 201);
  })
);

// PUT /api/training/assignments/:id/recurrence - Update recurrence settings for an assignment
router.put('/assignments/:id/recurrence',
  authAny(['MANAGE_TRAINING', 'ASSIGN_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.updateRecurrence,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { isRecurring, frequency, endDate } = req.body;
    
    const assignment = await TrainingAssignment.findById(id);
    if (!assignment) {
      throw new APIError('Assignment not found', 404);
    }
    
    // Validate frequency if enabling recurrence
    if (isRecurring && frequency && !isValidFrequency(frequency)) {
      throw new APIError(`Invalid frequency. Valid options: ${getFrequencyValues().join(', ')}`, 400);
    }
    
    if (isRecurring) {
      // Enable or update recurrence
      assignment.recurrence = {
        isRecurring: true,
        frequency: frequency || assignment.recurrence?.frequency,
        startDate: assignment.recurrence?.startDate || new Date(),
        endDate: endDate ? new Date(endDate) : (endDate === null ? null : assignment.recurrence?.endDate),
        currentCycle: assignment.recurrence?.currentCycle || 1,
        currentCycleStartedAt: assignment.recurrence?.currentCycleStartedAt || new Date(),
        lastResetAt: assignment.recurrence?.lastResetAt
      };
      
      // If completed, calculate next due date
      if (assignment.status === TRAINING_ASSIGNMENT_STATUS.COMPLETED && assignment.completedAt) {
        assignment.dueDate = calculateNextDueDate(assignment.completedAt, assignment.recurrence.frequency);
      }
    } else {
      // Disable recurrence
      assignment.recurrence = {
        isRecurring: false,
        frequency: null,
        startDate: null,
        endDate: null,
        currentCycle: assignment.recurrence?.currentCycle || 1,
        currentCycleStartedAt: null,
        lastResetAt: null
      };
    }
    
    await assignment.save();
    
    logger.info('Assignment recurrence updated', {
      assignmentId: id,
      isRecurring,
      frequency,
      updatedBy: req.user.id
    });
    
    responsePatterns.success(res, { assignment }, 'Recurrence settings updated');
  })
);

// PUT /api/training/assignments/:id/waive - Cancel/waive a training assignment
router.put('/assignments/:id/waive',
  authAny(['MANAGE_TRAINING', 'ASSIGN_TRAINING']),
  requireElectronicSignature(),
  writeOperationsLimiter,
  trainingValidationChains.waiveAssignment,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;

    const assignment = await TrainingAssignment.findById(id)
      .populate('training', 'title')
      .populate('user', 'name');

    if (!assignment) {
      throw new APIError('Assignment not found', 404);
    }

    // Cannot waive already completed or already waived assignments
    if (assignment.status === TRAINING_ASSIGNMENT_STATUS.COMPLETED) {
      throw new APIError('Cannot waive a completed assignment', 400);
    }
    if (assignment.status === TRAINING_ASSIGNMENT_STATUS.WAIVED) {
      throw new APIError('Assignment is already waived', 400);
    }

    assignment.status = TRAINING_ASSIGNMENT_STATUS.WAIVED;
    assignment.waiver = {
      waivedBy: req.user.id,
      waivedAt: new Date(),
      reason
    };

    await assignment.save();
    await updateTrainingStats(assignment.training._id || assignment.training);

    auditLog(req, {
      action: 'WAIVE',
      category: 'training',
      entityType: 'TrainingAssignment',
      entityId: assignment._id,
      entityName: `${assignment.training?.title} → ${assignment.user?.name}`,
      before: { status: assignment.status },
      after: { status: TRAINING_ASSIGNMENT_STATUS.WAIVED, reason }
    });

    logger.info('Assignment waived', {
      assignmentId: id,
      trainingTitle: assignment.training?.title,
      userId: assignment.user?._id,
      userName: assignment.user?.name,
      reason,
      waivedBy: req.user.id
    });

    responsePatterns.success(res, { assignment }, 'Training assignment waived');
  })
);

// GET /api/training/assignments/:id
router.get('/assignments/:id',
  auth(['VIEW_TRAINING']),
  readOperationsLimiter,
  trainingValidationChains.getAssignment,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    
    const assignment = await TrainingAssignment.findById(id)
      .populate({ path: 'training', populate: { path: 'createdBy', select: 'name' } })
      .populate('user', 'name email')
      .populate('assignedBy', 'name');
    
    if (!assignment) {
      throw new APIError('Assignment not found', 404);
    }
    
    if (assignment.user._id.toString() !== req.user.id && 
        !req.user.hasPermission('MANAGE_TRAINING')) {
      throw new APIError('Access denied', 403);
    }
    
    const attemptCount = await TrainingAttempt.getAttemptCount(id);
    const canSeeAnswers = assignment.status === TRAINING_ASSIGNMENT_STATUS.COMPLETED ||
                          req.user.hasPermission('MANAGE_TRAINING');
    
    const assignmentData = assignment.toObject();
    if (!canSeeAnswers && assignmentData.training?.questions) {
      assignmentData.training.questions = assignmentData.training.questions.map(q => ({
        ...q,
        options: q.options.map(o => ({ _id: o._id, text: o.text })),
        explanation: undefined
      }));
    }
    
    assignmentData.attemptCount = attemptCount;
    assignmentData.attemptsRemaining = assignment.training?.quiz?.maxAttempts
      ? Math.max(0, assignment.training.quiz.maxAttempts - attemptCount)
      : null;

    // Add computed fields that virtuals would normally provide (toObject strips virtuals)
    assignmentData.isOverdue = isAssignmentOverdue(assignmentData);
    assignmentData.daysUntilDue = calculateDaysUntilDue(assignmentData.dueDate);
    
    // Add recurrence info
    if (assignmentData.recurrence?.isRecurring) {
      assignmentData.recurrence.frequencyLabel = FREQUENCY_DISPLAY_NAMES[assignmentData.recurrence.frequency];
      assignmentData.recurrence.totalCompletions = assignmentData.completionHistory?.length || 0;
    }
    
    responsePatterns.success(res, { assignment: assignmentData });
  })
);

// PUT /api/training/assignments/:id/progress
router.put('/assignments/:id/progress',
  auth(['VIEW_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.updateProgress,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { contentViewed, viewDuration } = req.body;
    
    const assignment = await TrainingAssignment.findById(id);
    if (!assignment) {
      throw new APIError('Assignment not found', 404);
    }
    
    if (assignment.user.toString() !== req.user.id) {
      throw new APIError('Access denied', 403);
    }
    
    if (contentViewed) {
      await assignment.markContentViewed(viewDuration);
    }
    
    responsePatterns.success(res, { assignment }, 'Progress updated');
  })
);

// POST /api/training/assignments/:id/quiz/start
router.post('/assignments/:id/quiz/start',
  auth(['VIEW_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.startQuiz,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    
    const assignment = await TrainingAssignment.findById(id).populate('training');
    
    if (!assignment) {
      throw new APIError('Assignment not found', 404);
    }
    
    if (assignment.user.toString() !== req.user.id) {
      throw new APIError('Access denied', 403);
    }
    
    if (!assignment.training.quiz?.enabled) {
      throw new APIError('This training does not have a quiz', 400);
    }
    
    const attemptCount = await TrainingAttempt.getAttemptCount(id);
    const maxAttempts = assignment.training.quiz.maxAttempts || 0;
    
    if (maxAttempts > 0 && attemptCount >= maxAttempts) {
      throw new APIError(`Maximum attempts (${maxAttempts}) reached`, 400);
    }
    
    const existingAttempt = await TrainingAttempt.findOne({ assignment: id, status: TRAINING_ATTEMPT_STATUS.IN_PROGRESS });
    
    if (existingAttempt) {
      const timeLimit = assignment.training.quiz?.timeLimit; // in minutes
      
      // Check if this attempt has exceeded its time limit (if there is one)
      if (timeLimit && timeLimit > 0) {
        const startTime = new Date(existingAttempt.startedAt).getTime();
        const elapsed = (Date.now() - startTime) / 1000 / 60; // in minutes
        
        if (elapsed > timeLimit) {
          // Mark the abandoned attempt as 'abandoned' and allow user to start fresh
          existingAttempt.status = TRAINING_ATTEMPT_STATUS.ABANDONED;
          existingAttempt.completedAt = new Date();
          existingAttempt.timeSpent = Math.floor((Date.now() - startTime) / 1000);
          await existingAttempt.save();
          
          logger.info('Abandoned expired quiz attempt', {
            assignmentId: id,
            attemptId: existingAttempt._id,
            userId: req.user.id,
            elapsedMinutes: Math.round(elapsed),
            timeLimitMinutes: timeLimit
          });
          
          // Continue to create a new attempt below (don't return here)
        } else {
          // Attempt is still valid - resume it
          const questions = formatQuestionsForQuiz(assignment.training.questions);
          
          const remaining = Math.max(0, timeLimit - elapsed);
          const answeredQuestions = buildAnsweredQuestionsMap(existingAttempt.responses);
          
          logger.info('Resuming in-progress quiz attempt', {
            assignmentId: id,
            attemptId: existingAttempt._id,
            userId: req.user.id,
            questionsAnswered: Object.keys(answeredQuestions).length,
            totalQuestions: questions.length,
            timeRemainingMinutes: Math.round(remaining)
          });
          
          return responsePatterns.success(res, { 
            attempt: {
              _id: existingAttempt._id,
              attemptNumber: existingAttempt.attemptNumber,
              startedAt: existingAttempt.startedAt,
              quizSnapshot: existingAttempt.quizSnapshot
            },
            questions,
            timeLimit: timeLimit,
            timeRemaining: remaining,
            answeredQuestions,
            message: 'Resuming existing attempt' 
          });
        }
      } else {
        // No time limit - always allow resume
        const questions = formatQuestionsForQuiz(assignment.training.questions);
        const answeredQuestions = buildAnsweredQuestionsMap(existingAttempt.responses);
        
        logger.info('Resuming in-progress quiz attempt (no time limit)', {
          assignmentId: id,
          attemptId: existingAttempt._id,
          userId: req.user.id,
          questionsAnswered: Object.keys(answeredQuestions).length,
          totalQuestions: questions.length
        });
        
        return responsePatterns.success(res, { 
          attempt: {
            _id: existingAttempt._id,
            attemptNumber: existingAttempt.attemptNumber,
            startedAt: existingAttempt.startedAt,
            quizSnapshot: existingAttempt.quizSnapshot
          },
          questions,
          timeLimit: null,
          timeRemaining: null,
          answeredQuestions,
          message: 'Resuming existing attempt' 
        });
      }
    }
    
    const quizStats = calculateQuizStats(assignment.training.questions);
    
    const attempt = new TrainingAttempt({
      assignment: id,
      training: assignment.training._id,
      user: req.user.id,
      attemptNumber: attemptCount + 1,
      quizSnapshot: {
        totalQuestions: quizStats.totalQuestions,
        totalPoints: quizStats.totalPoints,
        passingScore: assignment.training.quiz.passingScore,
        timeLimit: assignment.training.quiz.timeLimit
      },
      deviceInfo: {
        userAgent: req.headers['user-agent'],
        platform: req.headers['sec-ch-ua-platform']
      }
    });
    
    await attempt.save();
    await assignment.startQuiz();
    
    let questions = formatQuestionsForQuiz(assignment.training.questions);
    
    if (assignment.training.quiz.shuffleQuestions) {
      questions = [...questions].sort(() => Math.random() - 0.5);
    }
    
    responsePatterns.success(res, {
      attempt: {
        _id: attempt._id,
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        quizSnapshot: attempt.quizSnapshot
      },
      questions,
      timeLimit: assignment.training.quiz.timeLimit
    }, 'Quiz started', 201);
  })
);

// POST /api/training/assignments/:id/quiz/submit
router.post('/assignments/:id/quiz/submit',
  auth(['VIEW_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.submitAnswer,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { attemptId, questionId, selectedOptionIds, textResponse, taskCompleted } = req.body;

    const attempt = await TrainingAttempt.findById(attemptId);
    if (!attempt) {
      throw new APIError('Attempt not found', 404);
    }

    if (attempt.user.toString() !== req.user.id) {
      throw new APIError('Access denied', 403);
    }

    if (attempt.status !== TRAINING_ATTEMPT_STATUS.IN_PROGRESS) {
      throw new APIError('This attempt has already been completed', 400);
    }

    if (attempt.quizSnapshot?.timeLimit > 0) {
      const elapsed = (Date.now() - attempt.startedAt) / (1000 * 60);
      if (elapsed > attempt.quizSnapshot.timeLimit) {
        attempt.status = TRAINING_ATTEMPT_STATUS.TIMED_OUT;
        await attempt.complete();
        throw new APIError('Time limit exceeded', 400);
      }
    }

    const assignment = await TrainingAssignment.findById(id).populate('training');
    const question = assignment.training.questions.find(q => q._id.toString() === questionId);

    if (!question) {
      throw new APIError('Question not found', 404);
    }

    // Build extraData for explanation/practical question types
    const extraData = {};
    if (textResponse !== undefined) extraData.textResponse = textResponse;
    if (taskCompleted !== undefined) extraData.taskCompleted = taskCompleted;

    // (an answer sent with no option list is an empty answer, not a crash)
    await attempt.submitAnswer(questionId, Array.isArray(selectedOptionIds) ? selectedOptionIds : [], question, extraData);

    responsePatterns.success(res, { saved: true, questionId }, 'Answer saved');
  })
);

// POST /api/training/assignments/:id/quiz/complete
router.post('/assignments/:id/quiz/complete',
  auth(['VIEW_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.completeQuiz,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { attemptId } = req.body;
    
    const attempt = await TrainingAttempt.findById(attemptId);
    if (!attempt) {
      throw new APIError('Attempt not found', 404);
    }
    
    if (attempt.user.toString() !== req.user.id) {
      throw new APIError('Access denied', 403);
    }
    
    await attempt.complete();

    const assignment = await TrainingAssignment.findById(id).populate('training');
    assignment.latestAttempt = {
      attemptNumber: attempt.attemptNumber,
      score: attempt.score.pointsEarned,
      percentage: attempt.percentage,
      passed: attempt.passed,
      completedAt: attempt.completedAt,
      timeSpent: attempt.timeSpent
    };

    // Determine final status based on pass/fail/pending_review and remaining attempts
    let maxAttemptsExhausted = false;
    let pendingReview = false;

    if (attempt.status === TRAINING_ATTEMPT_STATUS.PENDING_REVIEW) {
      // Attempt has explanation/practical questions awaiting manager review
      pendingReview = true;
      assignment.status = TRAINING_ASSIGNMENT_STATUS.PENDING_REVIEW;
    } else if (attempt.passed) {
      assignment.status = TRAINING_ASSIGNMENT_STATUS.COMPLETED;
      assignment.completedAt = attempt.completedAt;
    } else {
      // Check if max attempts have been exhausted
      const maxAttempts = assignment.training.quiz?.maxAttempts || 0;
      if (maxAttempts > 0) {
        const attemptCount = await TrainingAttempt.getAttemptCount(id);
        if (attemptCount >= maxAttempts) {
          maxAttemptsExhausted = true;
          assignment.status = TRAINING_ASSIGNMENT_STATUS.FAILED;
          assignment.failedAt = new Date();
          assignment.progress.quizCompleted = true;
          assignment.progress.quizCompletedAt = new Date();
        }
      }
    }

    await assignment.save();
    await updateTrainingStats(assignment.training._id);

    const showCorrectAnswers = assignment.training.quiz?.showCorrectAnswers;
    let reviewData = null;

    // Only build review data if the user passed the quiz (not for pending_review or failed)
    if (attempt.passed) {
      reviewData = attempt.responses.map(r => {
        const question = assignment.training.questions
          .find(q => q._id.toString() === r.questionId.toString());

        const baseReview = {
          questionId: r.questionId,
          questionText: r.questionText,
          selectedOptions: r.selectedOptionTexts,
          isCorrect: r.isCorrect
        };

        if (showCorrectAnswers) {
          baseReview.correctOptions = question?.options?.filter(o => o.isCorrect).map(o => o.text) || [];
          baseReview.explanation = question?.explanation;
        }

        return baseReview;
      });
    }

    logger.info('Quiz completed', {
      assignmentId: id,
      attemptId,
      score: attempt.percentage,
      passed: attempt.passed,
      pendingReview,
      maxAttemptsExhausted,
      assignmentStatus: assignment.status,
      userId: req.user.id,
      isRecurring: assignment.recurrence?.isRecurring,
      currentCycle: assignment.recurrence?.currentCycle
    });

    // Determine appropriate message
    let message = 'Quiz completed';
    if (pendingReview) {
      message = 'Quiz submitted for review. Your manager will review your responses.';
    } else if (attempt.passed) {
      message = 'Congratulations! You passed!';
    } else if (maxAttemptsExhausted) {
      message = 'Maximum attempts exhausted. Please contact your manager for assistance.';
    }

    responsePatterns.success(res, {
      result: {
        attemptNumber: attempt.attemptNumber,
        score: attempt.score,
        percentage: attempt.percentage,
        passed: attempt.passed,
        timeSpent: attempt.timeSpent,
        completedAt: attempt.completedAt,
        maxAttemptsExhausted,
        pendingReview
      },
      review: reviewData,
      showCorrectAnswers,
      assignmentStatus: assignment.status,
      recurrence: assignment.recurrence?.isRecurring ? {
        isRecurring: true,
        frequency: assignment.recurrence.frequency,
        currentCycle: assignment.recurrence.currentCycle,
        nextDueDate: assignment.status === TRAINING_ASSIGNMENT_STATUS.COMPLETED
          ? calculateNextDueDate(attempt.completedAt, assignment.recurrence.frequency)
          : null
      } : null
    }, message);
  })
);

// PUT /api/training/assignments/:id/quiz/review - Manager reviews a pending explanation/practical response
router.put('/assignments/:id/quiz/review',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.reviewResponse,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { attemptId, questionId, approved, reviewNote } = req.body;

    const attempt = await TrainingAttempt.findById(attemptId);
    if (!attempt) {
      throw new APIError('Attempt not found', 404);
    }

    if (attempt.status !== TRAINING_ATTEMPT_STATUS.PENDING_REVIEW) {
      throw new APIError('This attempt is not pending review', 400);
    }

    // Review the individual response (method handles score recalculation when all reviews done)
    await attempt.reviewResponse(questionId, approved, req.user.id, reviewNote);

    // If all reviews are done, the attempt status will have changed - update assignment accordingly
    if (attempt.status === TRAINING_ATTEMPT_STATUS.COMPLETED) {
      const assignment = await TrainingAssignment.findById(id).populate('training');
      assignment.latestAttempt = {
        attemptNumber: attempt.attemptNumber,
        score: attempt.score.pointsEarned,
        percentage: attempt.percentage,
        passed: attempt.passed,
        completedAt: attempt.completedAt,
        timeSpent: attempt.timeSpent
      };

      if (attempt.passed) {
        assignment.status = TRAINING_ASSIGNMENT_STATUS.COMPLETED;
        assignment.completedAt = new Date();
      } else {
        // Check if max attempts exhausted
        const maxAttempts = assignment.training?.quiz?.maxAttempts || 0;
        if (maxAttempts > 0) {
          const attemptCount = await TrainingAttempt.getAttemptCount(id);
          if (attemptCount >= maxAttempts) {
            assignment.status = TRAINING_ASSIGNMENT_STATUS.FAILED;
            assignment.failedAt = new Date();
            assignment.progress.quizCompleted = true;
            assignment.progress.quizCompletedAt = new Date();
          } else {
            assignment.status = TRAINING_ASSIGNMENT_STATUS.IN_PROGRESS;
          }
        } else {
          assignment.status = TRAINING_ASSIGNMENT_STATUS.IN_PROGRESS;
        }
      }

      await assignment.save();
      await updateTrainingStats(assignment.training._id || assignment.training);
    }

    logger.info('Quiz response reviewed', {
      assignmentId: id,
      attemptId,
      questionId,
      approved,
      reviewedBy: req.user.id,
      attemptStatus: attempt.status
    });

    responsePatterns.success(res, {
      attemptStatus: attempt.status,
      passed: attempt.passed,
      percentage: attempt.percentage,
      score: attempt.score
    }, approved ? 'Response approved' : 'Response rejected');
  })
);

// ============= REPORTS ROUTES (MUST BE BEFORE /:id) =============

// GET /api/training/reports/overview
router.get('/reports/overview',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  catchAsync(async (req, res) => {
    const startTime = Date.now();

    const [
      totalTrainings,
      publishedTrainings,
      totalAssignments,
      completedAssignments,
      failedAssignments,
      overdueAssignments,
      recurringAssignments
    ] = await Promise.all([
      Training.countDocuments({ deletedAt: null }),
      Training.countDocuments({ deletedAt: null, isPublished: true }),
      TrainingAssignment.countDocuments(),
      TrainingAssignment.countDocuments({ status: TRAINING_ASSIGNMENT_STATUS.COMPLETED }),
      TrainingAssignment.countDocuments({ status: TRAINING_ASSIGNMENT_STATUS.FAILED }),
      TrainingAssignment.countDocuments({ status: { $nin: NON_OVERDUE_STATUSES }, dueDate: { $lt: new Date() } }),
      TrainingAssignment.countDocuments({ 'recurrence.isRecurring': true })
    ]);

    logger.info('Training reports overview retrieved', {
      userId: req.user.id,
      totalTrainings,
      totalAssignments,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      overview: {
        totalTrainings,
        publishedTrainings,
        totalAssignments,
        completedAssignments,
        failedAssignments,
        overdueAssignments,
        completionRate: calculateCompletionRate(completedAssignments, totalAssignments),
        recurringAssignments
      }
    });
  })
);

// GET /api/training/reports/by-training/:id
router.get('/reports/by-training/:id',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  trainingValidationChains.getTrainingReport,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { id } = req.params;

    const training = await Training.findById(id);
    if (!training) {
      throw new APIError('Training not found', 404);
    }

    const allAssignments = await TrainingAssignment.find({ training: id })
      .populate({
        path: 'user',
        select: 'name email dynamicRole',
        populate: { path: 'dynamicRole', select: 'name' }
      })
      .sort({ status: 1, dueDate: 1 })
      .lean();

    // Filter out assignments where user was deleted
    const assignments = allAssignments.filter(a => a.user != null);

    // Use helper for status grouping
    const byStatus = groupAssignmentsByStatus(assignments);

    // Filter assignments with scores for calculations
    const completedWithScores = byStatus.completed.filter(a => a.latestAttempt?.percentage != null);
    const failedWithScores = byStatus.failed.filter(a => a.latestAttempt?.percentage != null);

    // Use helpers for recurring stats calculation
    const recurringStats = calculateRecurringStats(assignments);

    logger.info('Training report by ID retrieved', {
      userId: req.user.id,
      trainingId: id,
      totalAssigned: assignments.length,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      training: { _id: training._id, title: training.title, category: training.category },
      stats: {
        totalAssigned: assignments.length,
        completed: byStatus.completed.length,
        failed: byStatus.failed.length,
        inProgress: byStatus.in_progress.length,
        pending: byStatus.assigned.length,
        overdue: assignments.filter(a => isAssignmentOverdue(a)).length,
        avgScore: calculateAverageScoreFromAssignments(completedWithScores),
        passRate: calculateCompletionRate(
          completedWithScores.filter(a => a.latestAttempt.passed).length,
          completedWithScores.length
        ),
        avgFailedScore: calculateAverageScoreFromAssignments(failedWithScores),
        recurring: {
          count: recurringStats.recurringTrainings,
          totalCompletionCycles: recurringStats.completedCycles
        }
      },
      assignments: assignments.map(a => ({
        ...a,
        isOverdue: isAssignmentOverdue(a),
        recurrenceInfo: a.recurrence?.isRecurring ? formatRecurrenceInfo(a.recurrence, a.completionHistory) : null
      }))
    });
  })
);

// ============= USER TRAINING HISTORY ROUTES (MUST BE BEFORE /:id) =============

// GET /api/training/reports/viewable-users - Get users the manager can view training history for
router.get('/reports/viewable-users',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { userIds, directReports, isAdmin } = await getViewableTrainingUserIds(req.user.id);

    logger.info('Viewable users retrieved', {
      userId: req.user.id,
      isAdmin,
      totalCount: userIds.length,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      users: directReports,
      isAdmin,
      totalCount: userIds.length
    });
  })
);

// GET /api/training/reports/users-by-training/:trainingId - Get viewable users assigned to a specific training
router.get('/reports/users-by-training/:trainingId',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { trainingId } = req.params;

    // Validate training exists
    const training = await Training.findById(trainingId).select('_id title');
    if (!training) {
      throw new APIError('Training not found', 404);
    }

    // Get viewable user IDs for this viewer
    const { userIds } = await getViewableTrainingUserIds(req.user.id);

    // Find assignments for this training that belong to viewable users
    const assignments = await TrainingAssignment.find({
      training: trainingId,
      user: { $in: userIds }
    }).select('user').lean();

    // Return just the user IDs that are assigned to this training
    const assignedUserIds = assignments.map(a => a.user.toString());

    logger.info('Users by training retrieved', {
      userId: req.user.id,
      trainingId,
      totalAssigned: assignedUserIds.length,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      trainingId,
      trainingTitle: training.title,
      assignedUserIds,
      totalAssigned: assignedUserIds.length
    });
  })
);

// GET /api/training/reports/team-summary - Get aggregated team compliance summary (calculated server-side)
router.get('/reports/team-summary',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { userIds, isAdmin } = await getViewableTrainingUserIds(req.user.id);

    // Get all assignments for all viewable users (excluding self for managers)
    const targetUserIds = isAdmin ? userIds : userIds.filter(id => id !== req.user.id);

    if (targetUserIds.length === 0) {
      return responsePatterns.success(res, {
        teamSummary: {
          totalUsers: 0,
          totalAssignments: 0,
          totalCompleted: 0,
          totalInProgress: 0,
          totalOverdue: 0,
          completionRate: 0,
          usersCompliant: 0,
          usersNeedingAttention: 0,
          usersWithOverdue: 0
        },
        isAdmin
      });
    }

    // Aggregate stats for all team members
    const [totalAssignments, totalCompleted, totalFailed, totalInProgress, totalOverdue] = await Promise.all([
      TrainingAssignment.countDocuments({ user: { $in: targetUserIds } }),
      TrainingAssignment.countDocuments({ user: { $in: targetUserIds }, status: TRAINING_ASSIGNMENT_STATUS.COMPLETED }),
      TrainingAssignment.countDocuments({ user: { $in: targetUserIds }, status: TRAINING_ASSIGNMENT_STATUS.FAILED }),
      TrainingAssignment.countDocuments({ user: { $in: targetUserIds }, status: TRAINING_ASSIGNMENT_STATUS.IN_PROGRESS }),
      TrainingAssignment.countDocuments({
        user: { $in: targetUserIds },
        status: { $nin: NON_OVERDUE_STATUSES },
        dueDate: { $lt: new Date() }
      })
    ]);

    // Use centralized helper for user compliance calculation
    const complianceData = await calculateUserComplianceStats(targetUserIds);

    logger.info('Team compliance summary generated', {
      viewerId: req.user.id,
      isAdmin,
      totalUsers: targetUserIds.length,
      totalAssignments,
      completionRate: calculateCompletionRate(totalCompleted, totalAssignments),
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      teamSummary: {
        totalUsers: targetUserIds.length,
        totalAssignments,
        totalCompleted,
        totalFailed,
        totalInProgress,
        totalOverdue,
        completionRate: calculateCompletionRate(totalCompleted, totalAssignments),
        usersCompliant: complianceData.usersCompliant,
        usersNeedingAttention: complianceData.usersNeedingAttention,
        usersWithOverdue: complianceData.usersWithOverdue,
        usersWithFailed: complianceData.usersWithFailed,
        usersWithNoAssignments: complianceData.usersWithNoAssignments
      },
      isAdmin
    });
  })
);

// GET /api/training/reports/training-stats - Real-time stats for all trainings (for Training Overview table)
router.get('/reports/training-stats',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  catchAsync(async (req, res) => {
    const startTime = Date.now();

    // Get all trainings with their IDs
    const trainings = await Training.find({ deletedAt: null })
      .select('_id title category type')
      .lean();

    const trainingIds = trainings.map(t => t._id);

    // Use centralized helper for stats aggregation
    const statsMap = await getTrainingStatsMap(trainingIds);

    // Combine trainings with their stats
    const trainingStats = trainings.map(training => ({
      _id: training._id,
      title: training.title,
      category: training.category,
      type: training.type,
      stats: statsMap.get(training._id.toString()) || getEmptyTrainingStats()
    }));

    logger.info('Training stats retrieved', {
      userId: req.user.id,
      trainingCount: trainings.length,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, { trainingStats });
  })
);

// GET /api/training/reports/user/:userId/history - Complete training history for a user
router.get('/reports/user/:userId/history',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  trainingValidationChains.getUserHistory,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { userId } = req.params;

    // Verify the viewer can access this user's data
    const { userIds } = await getViewableTrainingUserIds(req.user.id);
    if (!userIds.includes(userId)) {
      throw new APIError('You do not have permission to view this user\'s training history', 403);
    }

    // Get the user info
    const user = await User.findById(userId)
      .populate('dynamicRole', 'name key')
      .select('_id name email dynamicRole');

    if (!user) {
      throw new APIError('User not found', 404);
    }

    // Get all assignments for this user
    const assignments = await TrainingAssignment.find({ user: userId })
      .populate('training', 'title description type category estimatedDuration quiz')
      .populate('assignedBy', 'name')
      .sort({ assignedAt: -1 })
      .lean();

    // Get all quiz attempts for this user
    const attempts = await TrainingAttempt.find({ user: userId })
      .populate('training', 'title')
      .sort({ completedAt: -1 })
      .lean();

    // Use helper for status grouping
    const byStatus = groupAssignmentsByStatus(assignments);
    const totalAssigned = assignments.length;
    const overdue = assignments.filter(a => isAssignmentOverdue(a)).length;

    // Use centralized helper for attempt statistics
    const attemptStats = calculateAttemptStats(attempts);

    // Use centralized helper for recurring training statistics
    const recurringStats = calculateRecurringStats(assignments);

    // Build training history with attempts
    const trainingHistory = assignments.map(assignment => ({
      training: {
        _id: assignment.training?._id,
        title: assignment.training?.title,
        category: assignment.training?.category,
        type: assignment.training?.type
      },
      assignment: {
        _id: assignment._id,
        assignedAt: assignment.assignedAt,
        dueDate: assignment.dueDate,
        status: assignment.status,
        completedAt: assignment.completedAt,
        isMandatory: assignment.isMandatory
      },
      isRecurring: assignment.recurrence?.isRecurring || false,
      currentCycle: assignment.recurrence?.currentCycle || 1,
      frequency: assignment.recurrence?.frequency,
      frequencyLabel: assignment.recurrence?.frequency ? FREQUENCY_DISPLAY_NAMES[assignment.recurrence.frequency] : null,
      recurrenceInfo: assignment.recurrence?.isRecurring ? formatRecurrenceInfo(assignment.recurrence, assignment.completionHistory) : null,
      attempts: attempts
        .filter(att => att.training?._id?.toString() === assignment.training?._id?.toString())
        .map(att => ({
          _id: att._id,
          attemptNumber: att.attemptNumber,
          date: att.completedAt || att.startedAt,
          score: att.percentage,
          passed: att.passed,
          timeSpent: att.timeSpent,
          status: att.status
        })),
      completionHistory: assignment.completionHistory || [],
      latestAttempt: assignment.latestAttempt
    }));

    logger.info('User training history retrieved', {
      viewerId: req.user.id,
      targetUserId: userId,
      assignmentCount: totalAssigned,
      attemptCount: attemptStats.totalQuizAttempts,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.dynamicRole?.name
      },
      summary: {
        totalTrainingsAssigned: totalAssigned,
        totalCompleted: byStatus.completed.length,
        totalFailed: byStatus.failed.length,
        totalInProgress: byStatus.in_progress.length,
        totalOverdue: overdue,
        overallCompletionRate: calculateCompletionRate(byStatus.completed.length, totalAssigned),
        totalQuizAttempts: attemptStats.totalQuizAttempts,
        totalQuizzesPassed: attemptStats.passedAttempts,
        totalQuizzesFailed: attemptStats.failedAttempts,
        overallPassRate: attemptStats.overallPassRate,
        averageScore: attemptStats.averageScore,
        averageTimePerQuiz: attemptStats.averageTimePerQuiz,
        recurringTrainings: recurringStats.recurringTrainings,
        completedCycles: recurringStats.completedCycles,
        complianceRate: recurringStats.complianceRate
      },
      trainingHistory
    });
  })
);

// GET /api/training/reports/user/:userId/attempts - All quiz attempts for a user
router.get('/reports/user/:userId/attempts',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  trainingValidationChains.getUserAttempts,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { userId } = req.params;
    const { page = DEFAULT_PAGE, limit = DEFAULT_PAGE_SIZE } = req.query;

    // Verify the viewer can access this user's data
    const { userIds } = await getViewableTrainingUserIds(req.user.id);
    if (!userIds.includes(userId)) {
      throw new APIError('You do not have permission to view this user\'s training attempts', 403);
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [attempts, total] = await Promise.all([
      TrainingAttempt.find({ user: userId })
        .populate('training', 'title category type')
        .sort({ completedAt: -1, startedAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      TrainingAttempt.countDocuments({ user: userId })
    ]);

    const formattedAttempts = attempts.map(att => ({
      _id: att._id,
      trainingTitle: att.training?.title || 'Unknown Training',
      trainingCategory: att.training?.category,
      attemptNumber: att.attemptNumber,
      date: att.completedAt || att.startedAt,
      score: att.score?.pointsEarned,
      percentage: att.percentage,
      passed: att.passed,
      status: att.status,
      timeSpent: att.timeSpent,
      questionsCorrect: att.score?.correct || 0,
      questionsIncorrect: att.score?.incorrect || 0,
      questionsUnanswered: att.score?.unanswered || 0,
      totalQuestions: att.quizSnapshot?.totalQuestions || 0,
      passingScore: att.quizSnapshot?.passingScore
    }));

    logger.info('User quiz attempts retrieved', {
      viewerId: req.user.id,
      targetUserId: userId,
      attemptCount: formattedAttempts.length,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, {
      attempts: formattedAttempts,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalItems: total,
        itemsPerPage: parseInt(limit)
      }
    });
  })
);

// GET /api/training/reports/user/:userId/attempt/:attemptId/details - Detailed quiz attempt with question-level responses
// Allows managers to see exactly which questions an employee answered incorrectly and what they selected
router.get('/reports/user/:userId/attempt/:attemptId/details',
  auth([]),
  readOperationsLimiter,
  requireTrainingReportPermission,
  trainingValidationChains.getAttemptDetails,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const { userId, attemptId } = req.params;
    
    // Validate ObjectIds
    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(attemptId)) {
      throw new APIError('Invalid user ID or attempt ID', 400);
    }
    
    // Verify the viewer can access this user's data
    const { userIds } = await getViewableTrainingUserIds(req.user.id);
    if (!userIds.includes(userId)) {
      throw new APIError('You do not have permission to view this user\'s quiz attempt details', 403);
    }
    
    // Get the attempt with full details
    const attempt = await TrainingAttempt.findById(attemptId)
      .populate('training', 'title category type questions quiz')
      .populate('user', 'name email')
      .lean();
    
    if (!attempt) {
      throw new APIError('Quiz attempt not found', 404);
    }
    
    // Verify the attempt belongs to the specified user
    if (attempt.user._id.toString() !== userId) {
      throw new APIError('This attempt does not belong to the specified user', 403);
    }
    
    // Only show details for completed or pending_review attempts (not in_progress)
    if (attempt.status === TRAINING_ATTEMPT_STATUS.IN_PROGRESS) {
      throw new APIError('Cannot view details of an in-progress attempt', 400);
    }

    // Build detailed question responses
    const questionDetails = attempt.responses.map(response => {
      const originalQuestion = attempt.training?.questions?.find(
        q => q._id.toString() === response.questionId.toString()
      );

      // Get correct options from the original question (only for MC/TF types)
      const correctOptions = originalQuestion?.options
        ?.filter(o => o.isCorrect)
        ?.map(o => o.text) || [];

      const detail = {
        questionId: response.questionId,
        questionText: response.questionText,
        questionType: response.questionType || originalQuestion?.questionType || 'multiple_choice',
        selectedOptions: response.selectedOptionTexts || [],
        correctOptions,
        isCorrect: response.isCorrect,
        pointsEarned: response.pointsEarned,
        pointsPossible: response.pointsPossible,
        explanation: originalQuestion?.explanation || null,
        answeredAt: response.answeredAt
      };

      // Add explanation/practical-specific fields
      if (response.questionType === 'explanation') {
        detail.textResponse = response.textResponse;
      }
      if (response.questionType === 'practical') {
        detail.taskCompleted = response.taskCompleted;
      }
      if (['explanation', 'practical'].includes(response.questionType)) {
        detail.reviewStatus = response.reviewStatus;
        detail.reviewedBy = response.reviewedBy;
        detail.reviewedAt = response.reviewedAt;
        detail.reviewNote = response.reviewNote;
      }

      return detail;
    });
    
    // Calculate additional stats
    const correctCount = questionDetails.filter(q => q.isCorrect).length;
    const incorrectCount = questionDetails.filter(q => !q.isCorrect && q.selectedOptions.length > 0).length;
    const unansweredCount = questionDetails.filter(q => q.selectedOptions.length === 0).length;
    
    logger.info('Quiz attempt details retrieved by manager', {
      viewerId: req.user.id,
      targetUserId: userId,
      attemptId,
      trainingTitle: attempt.training?.title,
      passed: attempt.passed,
      queryTime: Date.now() - startTime
    });
    
    responsePatterns.success(res, {
      attempt: {
        _id: attempt._id,
        attemptNumber: attempt.attemptNumber,
        status: attempt.status,
        startedAt: attempt.startedAt,
        completedAt: attempt.completedAt,
        timeSpent: attempt.timeSpent,
        percentage: attempt.percentage,
        passed: attempt.passed,
        score: attempt.score
      },
      training: {
        _id: attempt.training?._id,
        title: attempt.training?.title,
        category: attempt.training?.category,
        type: attempt.training?.type,
        passingScore: attempt.quizSnapshot?.passingScore
      },
      user: {
        _id: attempt.user._id,
        name: attempt.user.name,
        email: attempt.user.email
      },
      summary: {
        totalQuestions: attempt.quizSnapshot?.totalQuestions || questionDetails.length,
        correctCount,
        incorrectCount,
        unansweredCount,
        totalPoints: attempt.quizSnapshot?.totalPoints || 0,
        pointsEarned: attempt.score?.pointsEarned || 0
      },
      questionDetails
    });
  })
);

// ============= TRAINING CRUD ROUTES (PARAMETERIZED ROUTES MUST BE LAST) =============

// GET /api/training/for-dropdown - Lightweight endpoint for dropdowns
router.get('/for-dropdown',
  auth(['VIEW_TRAINING']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    
    const trainings = await Training.find({ deletedAt: null, isPublished: true })
      .select('_id title category')
      .sort({ title: 1 })
      .lean();
    
    logger.info('Trainings for dropdown retrieved', {
      userId: req.user.id,
      count: trainings.length,
      queryTime: Date.now() - startTime
    });
    
    responsePatterns.success(res, { 
      trainings, 
      count: trainings.length 
    }, 'Trainings for dropdown retrieved successfully');
  })
);

// GET /api/training - Get all trainings
router.get('/',
  auth([]),
  readOperationsLimiter,
  trainingValidationChains.listTrainings,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const hasViewPermission = req.user.hasAnyPermission(['VIEW_TRAINING', 'MANAGE_TRAINING']);
    if (!hasViewPermission) {
      throw new APIError('You do not have permission to view trainings', 403);
    }
    
    const { category, type, status, search, page = DEFAULT_PAGE, limit = DEFAULT_PAGE_SIZE, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    
    const query = {};
    if (category) query.category = category;
    if (type) query.type = type;
    if (status === 'published') { query.isPublished = true; query.deletedAt = null; }
    else if (status === 'draft') { query.isPublished = false; }
    else if (status === 'inactive') { query.deletedAt = { $ne: null }; }
    
    if (search) {
      query.$or = [
        { title: searchRegex(search) },
        { description: searchRegex(search) }
      ];
    }
    
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortOptions = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };
    // A quiz's right answers and explanations go only to whoever writes trainings
    const withoutAnswers = req.user.hasPermission('MANAGE_TRAINING') ? '' : '-questions.options.isCorrect -questions.explanation';
    
    const [trainings, total] = await Promise.all([
      Training.find(query).select(withoutAnswers).populate('createdBy', 'name email').sort(sortOptions).skip(skip).limit(parseInt(limit)).lean(),
      Training.countDocuments(query)
    ]);
    
    logger.info('Trainings list retrieved', {
      userId: req.user.id,
      count: trainings.length,
      total,
      queryTime: Date.now() - startTime
    });
    
    responsePatterns.success(res, {
      trainings,
      pagination: { currentPage: parseInt(page), totalPages: Math.ceil(total / limit), totalItems: total, itemsPerPage: parseInt(limit) }
    });
  })
);

// POST /api/training - Create new training
router.post('/',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  upload.fields([{ name: 'document', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]),
  catchAsync(async (req, res) => {
    try {
      let trainingData;
      try {
        trainingData = JSON.parse(req.body.trainingData || '{}');
      } catch (e) {
        throw new APIError('Invalid training data format', 400);
      }
      
      if (req.files?.document?.[0]) {
        const docFile = req.files.document[0];
        trainingData.content = trainingData.content || {};
        trainingData.content.document = {
          url: docFile.path, cloudinaryId: docFile.filename, originalName: docFile.originalname, size: docFile.size, mimeType: docFile.mimetype
        };
      }
      
      if (req.files?.thumbnail?.[0]) {
        const thumbFile = req.files.thumbnail[0];
        trainingData.thumbnail = { url: thumbFile.path, cloudinaryId: thumbFile.filename };
      }

      // Defense-in-depth: sanitize rich HTML content server-side
      sanitizeRichContent(trainingData);

      const training = new Training({ ...trainingData, createdBy: req.user.id });
      await training.save();

      auditLog(req, {
        action: 'CREATE',
        category: 'training',
        entityType: 'Training',
        entityId: training._id,
        entityName: training.title,
        before: null,
        after: training.toObject()
      });

      logger.info('Training created', { trainingId: training._id, title: training.title, createdBy: req.user.id });

      responsePatterns.success(res, { training }, 'Training created successfully', 201);
    } catch (error) {
      await cleanupUploadedFiles(req.files?.document, 'training-creation');
      await cleanupUploadedFiles(req.files?.thumbnail, 'training-creation');
      throw error;
    }
  })
);

// Mount sub-routers for role training configs and onboarding templates
// (MUST BE BEFORE /:id to avoid matching "role-configs" / "onboarding-templates" as a training ID)
const roleTrainingConfigRoutes = require('./roleTrainingConfig');
const onboardingTemplateRoutes = require('./onboardingTemplate');
router.use('/role-configs', roleTrainingConfigRoutes);
router.use('/onboarding-templates', onboardingTemplateRoutes);

// GET /api/training/:id - Get single training (MUST BE AFTER /assignments/*, /reports/*, /scheduler/*, /frequencies, /role-configs, /onboarding-templates)
router.get('/:id',
  auth([]),
  readOperationsLimiter,
  trainingValidationChains.getTraining,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const startTime = Date.now();
    const hasViewPermission = req.user.hasAnyPermission(['VIEW_TRAINING', 'MANAGE_TRAINING']);
    if (!hasViewPermission) {
      throw new APIError('You do not have permission to view trainings', 403);
    }
    
    const { id } = req.params;
    const { includeAnswers } = req.query;
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new APIError('Invalid training ID', 400);
    }
    
    const training = await Training.findById(id).populate('createdBy', 'name email').populate('updatedBy', 'name email');
    
    if (!training) {
      throw new APIError('Training not found', 404);
    }
    
    const canSeeAnswers = includeAnswers === 'true' && req.user.hasPermission('MANAGE_TRAINING');
    const trainingData = canSeeAnswers ? training.toObject() : training.toPublicJSON(false);
    
    logger.info('Training retrieved', {
      userId: req.user.id,
      trainingId: id,
      queryTime: Date.now() - startTime
    });
    
    responsePatterns.success(res, { training: trainingData });
  })
);

// PUT /api/training/:id - Update training
router.put('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  upload.fields([{ name: 'document', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]),
  catchAsync(async (req, res) => {
    const { id } = req.params;
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new APIError('Invalid training ID', 400);
    }
    
    const training = await Training.findById(id);
    if (!training) {
      throw new APIError('Training not found', 404);
    }
    
    try {
      let trainingData;
      try {
        trainingData = JSON.parse(req.body.trainingData || '{}');
      } catch (e) {
        throw new APIError('Invalid training data format', 400);
      }
      
      if (req.files?.document?.[0]) {
        if (training.content?.document?.cloudinaryId) {
          await deleteCloudinaryFiles([training.content.document.cloudinaryId], 'training-update');
        }
        const docFile = req.files.document[0];
        trainingData.content = trainingData.content || {};
        trainingData.content.document = {
          url: docFile.path, cloudinaryId: docFile.filename, originalName: docFile.originalname, size: docFile.size, mimeType: docFile.mimetype
        };
      }
      
      if (req.files?.thumbnail?.[0]) {
        if (training.thumbnail?.cloudinaryId) {
          await deleteCloudinaryFiles([training.thumbnail.cloudinaryId], 'training-update');
        }
        const thumbFile = req.files.thumbnail[0];
        trainingData.thumbnail = { url: thumbFile.path, cloudinaryId: thumbFile.filename };
      }

      // Defense-in-depth: sanitize rich HTML content server-side
      sanitizeRichContent(trainingData);

      const beforeSnapshot = training.toObject();
      Object.assign(training, trainingData);
      training.updatedBy = req.user.id;
      await training.save();

      auditLog(req, {
        action: 'UPDATE',
        category: 'training',
        entityType: 'Training',
        entityId: training._id,
        entityName: training.title,
        before: beforeSnapshot,
        after: training.toObject()
      });

      logger.info('Training updated', { trainingId: training._id, updatedBy: req.user.id });

      responsePatterns.success(res, { training }, 'Training updated successfully');
    } catch (error) {
      await cleanupUploadedFiles(req.files?.document, 'training-update');
      await cleanupUploadedFiles(req.files?.thumbnail, 'training-update');
      throw error;
    }
  })
);

// PUT /api/training/:id/publish
router.put('/:id/publish',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  trainingValidationChains.publishTraining,
  handleValidationErrors,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    const { publish } = req.body;
    
    const training = await Training.findById(id);
    if (!training) {
      throw new APIError('Training not found', 404);
    }
    
    if (publish) {
      // Use the hasValidContent method which handles both sections and legacy format
      if (!training.hasValidContent()) {
        throw new APIError('Training must have at least one section with valid content before publishing', 400);
      }
      
      if (training.quiz?.enabled && (!training.questions || training.questions.length === 0)) {
        throw new APIError('Training with quiz enabled must have questions before publishing', 400);
      }
    }
    
    training.isPublished = publish;
    if (publish && !training.publishedAt) {
      training.publishedAt = new Date();
    }
    training.updatedBy = req.user.id;
    await training.save();
    
    responsePatterns.success(res, { training }, publish ? 'Training published successfully' : 'Training unpublished');
  })
);

// DELETE /api/training/:id
router.delete('/:id',
  auth(['MANAGE_TRAINING']),
  writeOperationsLimiter,
  catchAsync(async (req, res) => {
    const { id } = req.params;
    
    const training = await Training.findById(id);
    if (!training) {
      throw new APIError('Training not found', 404);
    }
    
    // Check if user can delete this training (creator or MANAGE_TRAINING)
    if (!training.canUserDelete(req.user)) {
      throw new APIError('You can only delete trainings you created, or you need Manage Training permission', 403);
    }
    
    const assignmentCount = await TrainingAssignment.countDocuments({ training: id });
    if (assignmentCount > 0) {
      throw new APIError(`Cannot delete training with ${assignmentCount} existing assignments. Archive it instead.`, 400);
    }
    
    // Use helper method to get all cloudinary IDs (handles both sections and legacy format)
    const filesToDelete = training.getAllDocumentCloudinaryIds();

    if (filesToDelete.length > 0) {
      await deleteCloudinaryFiles(filesToDelete, 'training-deletion');
    }

    const beforeSnapshot = training.toObject();
    await training.softDelete(req.user.id);

    auditLog(req, {
      action: 'DELETE',
      category: 'system',
      entityType: 'Training',
      entityId: training._id,
      entityName: training.title,
      before: beforeSnapshot,
      after: null
    });

    logger.info('Training deleted', { trainingId: id, deletedBy: req.user.id });

    responsePatterns.success(res, {}, 'Training deleted successfully');
  })
);

module.exports = router;
