// server/utils/trainingValidation.js
// Centralized validation chains for Training/LMS routes

const { body, param, query, validationResult } = require('express-validator');
const mongoose = require('mongoose');
const { APIError } = require('./APIError');
const { isValidFrequency, getFrequencyValues } = require('./scheduleConstants');
const { TRAINING_CATEGORIES, ASSIGNMENT_STATUSES } = require('./trainingHelpers');
const {
  MIN_TITLE, MIN_DESCRIPTION_MEDIUM,
  MAX_TITLE, MAX_NOTES, MAX_DESCRIPTION_SHORT, MAX_DESCRIPTION_LONG,
  MAX_DESCRIPTION_XLARGE, MAX_BODY, MAX_NAME_MEDIUM,
} = require('../constants/textLimits');

// ============= HELPER FUNCTIONS =============

/**
 * Check if a value is a valid MongoDB ObjectId
 * @param {string} value - Value to check
 * @returns {boolean} True if valid ObjectId
 */
const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

/**
 * Validate safe text (XSS prevention)
 * @param {string} value - Value to check
 * @returns {boolean} True if safe
 */
const validateSafeText = (value) => {
  if (!value) return true;
  
  // Check for script injection attempts
  if (/<script[^>]*>|javascript:|on\w+\s*=/i.test(value)) {
    throw new Error('Content contains potentially unsafe elements');
  }
  
  return true;
};

// ============= TRAINING VALIDATION RULES =============

const trainingValidationRules = {
  // Training ID validation
  trainingId: param('id')
    .custom(isValidObjectId)
    .withMessage('Invalid training ID format'),

  // Training title
  title: body('title')
    .trim()
    .notEmpty().withMessage('Training title is required')
    .isLength({ min: MIN_TITLE, max: MAX_TITLE }).withMessage('Title must be between 3 and 200 characters')
    .custom(validateSafeText),

  // Training description
  description: body('description')
    .trim()
    .notEmpty().withMessage('Description is required')
    .isLength({ min: MIN_DESCRIPTION_MEDIUM, max: MAX_DESCRIPTION_XLARGE }).withMessage('Description must be between 10 and 2000 characters')
    .custom(validateSafeText),

  // Training category
  category: body('category')
    .notEmpty().withMessage('Category is required')
    .isIn(TRAINING_CATEGORIES)
    .withMessage(`Invalid category. Valid options: ${TRAINING_CATEGORIES.join(', ')}`),

  // Estimated duration (minutes)
  estimatedDuration: body('estimatedDuration')
    .notEmpty().withMessage('Estimated duration is required')
    .isInt({ min: 1, max: 480 }).withMessage('Duration must be between 1 and 480 minutes'),

  // Quiz settings
  quizEnabled: body('quiz.enabled')
    .optional()
    .isBoolean().withMessage('Quiz enabled must be a boolean'),

  quizPassingScore: body('quiz.passingScore')
    .optional()
    .isInt({ min: 0, max: 100 }).withMessage('Passing score must be between 0 and 100'),

  quizMaxAttempts: body('quiz.maxAttempts')
    .optional()
    .isInt({ min: 0, max: 10 }).withMessage('Max attempts must be between 0 and 10'),

  quizTimeLimit: body('quiz.timeLimit')
    .optional()
    .isInt({ min: 0, max: 180 }).withMessage('Time limit must be between 0 and 180 minutes'),

  // Questions validation
  questions: body('questions')
    .optional()
    .isArray().withMessage('Questions must be an array')
    .custom((questions) => {
      if (!questions || questions.length === 0) return true;
      
      for (const q of questions) {
        if (!q.questionText || q.questionText.trim().length < 5) {
          throw new Error('Each question must have text of at least 5 characters');
        }
        if (!q.questionType || !['multiple_choice', 'true_false', 'explanation', 'practical'].includes(q.questionType)) {
          throw new Error('Question type must be multiple_choice, true_false, explanation, or practical');
        }
        // Only require options for multiple_choice and true_false
        if (['multiple_choice', 'true_false'].includes(q.questionType)) {
          if (!q.options || !Array.isArray(q.options) || q.options.length < 2) {
            throw new Error('Multiple choice/true-false questions must have at least 2 options');
          }
          const hasCorrect = q.options.some(o => o.isCorrect === true);
          if (!hasCorrect) {
            throw new Error('Multiple choice/true-false questions must have at least one correct answer');
          }
        }
      }
      return true;
    }),

  // Sections validation (multi-content support)
  sections: body('sections')
    .optional()
    .isArray().withMessage('Sections must be an array')
    .custom((sections) => {
      if (!sections || sections.length === 0) return true;
      
      const validTypes = ['video', 'document', 'link', 'in-app'];
      for (const section of sections) {
        // Section title is optional — matches client-side label "(Optional)"
        if (section.title !== undefined && section.title !== null && section.title !== '' && section.title.trim().length < 1) {
          throw new Error('Section title cannot be empty whitespace');
        }
        if (!section.type || !validTypes.includes(section.type)) {
          throw new Error(`Section type must be one of: ${validTypes.join(', ')}`);
        }
      }
      return true;
    })
};

// ============= ASSIGNMENT VALIDATION RULES =============

const assignmentValidationRules = {
  // Assignment ID validation
  assignmentId: param('id')
    .custom(isValidObjectId)
    .withMessage('Invalid assignment ID format'),

  // Training ID for assignment
  trainingId: body('trainingId')
    .notEmpty().withMessage('Training ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid training ID format'),

  // Assignment type
  assignmentType: body('assignmentType')
    .optional()
    .isIn(['users', 'roles'])
    .withMessage('Assignment type must be users or roles'),

  // User IDs array
  userIds: body('userIds')
    .optional()
    .isArray().withMessage('User IDs must be an array')
    .custom((userIds) => {
      if (!userIds || userIds.length === 0) return true;
      return userIds.every(id => isValidObjectId(id));
    })
    .withMessage('All user IDs must be valid'),

  // Role IDs array
  roleIds: body('roleIds')
    .optional()
    .isArray().withMessage('Role IDs must be an array')
    .custom((roleIds) => {
      if (!roleIds || roleIds.length === 0) return true;
      return roleIds.every(id => isValidObjectId(id));
    })
    .withMessage('All role IDs must be valid'),

  // Due date
  dueDate: body('dueDate')
    .optional()
    .isISO8601().withMessage('Invalid due date format'),

  // Mandatory flag
  isMandatory: body('isMandatory')
    .optional()
    .isBoolean().withMessage('isMandatory must be a boolean'),

  // Assignment notes
  notes: body('notes')
    .optional()
    .trim()
    .isLength({ max: MAX_NOTES }).withMessage('Notes cannot exceed 500 characters')
    .custom(validateSafeText),

  // Recurrence flag
  isRecurring: body('isRecurring')
    .optional()
    .isBoolean().withMessage('isRecurring must be a boolean'),

  // Frequency validation (conditional)
  frequency: body('frequency')
    .optional()
    .custom((value, { req }) => {
      if (req.body.isRecurring && !value) {
        throw new Error('Frequency is required for recurring assignments');
      }
      if (value && !isValidFrequency(value)) {
        throw new Error(`Invalid frequency. Valid options: ${getFrequencyValues().join(', ')}`);
      }
      return true;
    }),

  // Recurrence end date
  recurrenceEndDate: body('recurrenceEndDate')
    .optional({ values: 'falsy' })
    .isISO8601().withMessage('Invalid recurrence end date format')
};

// ============= QUIZ VALIDATION RULES =============

const quizValidationRules = {
  // Attempt ID
  attemptId: body('attemptId')
    .notEmpty().withMessage('Attempt ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid attempt ID format'),

  // Question ID
  questionId: body('questionId')
    .notEmpty().withMessage('Question ID is required')
    .custom(isValidObjectId)
    .withMessage('Invalid question ID format'),

  // Selected option IDs (optional for explanation/practical types)
  selectedOptionIds: body('selectedOptionIds')
    .optional()
    .isArray().withMessage('Selected option IDs must be an array')
    .custom((optionIds) => {
      if (!optionIds || optionIds.length === 0) return true;
      return optionIds.every(id => isValidObjectId(id));
    })
    .withMessage('All option IDs must be valid'),

  // Text response for explanation questions
  textResponse: body('textResponse')
    .optional()
    .trim()
    .isLength({ max: MAX_BODY }).withMessage('Text response cannot exceed 5000 characters')
    .custom(validateSafeText),

  // Task completed flag for practical questions
  taskCompleted: body('taskCompleted')
    .optional()
    .isBoolean().withMessage('taskCompleted must be a boolean'),

  // Content viewed flag
  contentViewed: body('contentViewed')
    .optional()
    .isBoolean().withMessage('contentViewed must be a boolean'),

  // View duration
  viewDuration: body('viewDuration')
    .optional()
    .isInt({ min: 0 }).withMessage('View duration must be a positive integer')
};

// ============= REPORT VALIDATION RULES =============

const reportValidationRules = {
  // User ID for reports
  userId: param('userId')
    .custom(isValidObjectId)
    .withMessage('Invalid user ID format'),

  // Attempt ID for reports
  attemptId: param('attemptId')
    .custom(isValidObjectId)
    .withMessage('Invalid attempt ID format'),

  // Pagination
  page: query('page')
    .optional()
    .isInt({ min: 1 }).withMessage('Page must be a positive integer'),

  limit: query('limit')
    .optional()
    .isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),

  // Sort options
  sortBy: query('sortBy')
    .optional()
    .isIn(['createdAt', 'title', 'dueDate', 'status'])
    .withMessage('Invalid sort field'),

  sortOrder: query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('Sort order must be asc or desc'),

  // Filter options
  category: query('category')
    .optional()
    .isIn([...TRAINING_CATEGORIES, ''])
    .withMessage('Invalid category filter'),

  status: query('status')
    .optional()
    .isIn([...ASSIGNMENT_STATUSES, 'published', 'draft', 'inactive', ''])
    .withMessage('Invalid status filter'),

  search: query('search')
    .optional()
    .trim()
    .isLength({ max: MAX_NAME_MEDIUM }).withMessage('Search query cannot exceed 100 characters')
    .custom(validateSafeText)
};

// ============= VALIDATION CHAINS =============

const trainingValidationChains = {
  // Create training
  createTraining: [
    trainingValidationRules.title,
    trainingValidationRules.description,
    trainingValidationRules.category,
    trainingValidationRules.estimatedDuration,
    trainingValidationRules.quizEnabled,
    trainingValidationRules.quizPassingScore,
    trainingValidationRules.quizMaxAttempts,
    trainingValidationRules.quizTimeLimit,
    trainingValidationRules.questions,
    trainingValidationRules.sections
  ],

  // Update training
  updateTraining: [
    trainingValidationRules.trainingId,
    trainingValidationRules.title.optional(),
    trainingValidationRules.description.optional(),
    trainingValidationRules.category.optional(),
    trainingValidationRules.estimatedDuration.optional(),
    trainingValidationRules.quizEnabled,
    trainingValidationRules.quizPassingScore,
    trainingValidationRules.quizMaxAttempts,
    trainingValidationRules.quizTimeLimit,
    trainingValidationRules.questions,
    trainingValidationRules.sections
  ],

  // Get single training
  getTraining: [
    trainingValidationRules.trainingId
  ],

  // Create assignments
  createAssignments: [
    assignmentValidationRules.trainingId,
    assignmentValidationRules.assignmentType,
    assignmentValidationRules.userIds,
    assignmentValidationRules.roleIds,
    assignmentValidationRules.dueDate,
    assignmentValidationRules.isMandatory,
    assignmentValidationRules.notes,
    assignmentValidationRules.isRecurring,
    assignmentValidationRules.frequency,
    assignmentValidationRules.recurrenceEndDate,
    // Custom validation to ensure userIds or roleIds provided
    body().custom((value, { req }) => {
      const { assignmentType, userIds = [], roleIds = [] } = req.body;
      if (assignmentType === 'roles' && roleIds.length === 0) {
        throw new Error('Role IDs are required when assignment type is roles');
      }
      if (assignmentType !== 'roles' && userIds.length === 0) {
        throw new Error('User IDs are required when assignment type is users');
      }
      return true;
    })
  ],

  // Get assignment
  getAssignment: [
    assignmentValidationRules.assignmentId
  ],

  // Update assignment progress
  updateProgress: [
    assignmentValidationRules.assignmentId,
    quizValidationRules.contentViewed,
    quizValidationRules.viewDuration
  ],

  // Update recurrence settings
  updateRecurrence: [
    assignmentValidationRules.assignmentId,
    assignmentValidationRules.isRecurring,
    assignmentValidationRules.frequency,
    body('endDate')
      .optional()
      .custom((value) => {
        if (value === null) return true;
        return !value || new Date(value).toString() !== 'Invalid Date';
      })
      .withMessage('Invalid end date format')
  ],

  // Waive (cancel) an assignment
  waiveAssignment: [
    assignmentValidationRules.assignmentId,
    body('reason')
      .trim()
      .notEmpty().withMessage('Reason is required when waiving a training')
      .isLength({ min: MIN_TITLE, max: MAX_DESCRIPTION_SHORT })
      .withMessage('Reason must be between 3 and 500 characters')
      .custom(validateSafeText)
  ],

  // Start quiz
  startQuiz: [
    assignmentValidationRules.assignmentId
  ],

  // Submit quiz answer
  submitAnswer: [
    assignmentValidationRules.assignmentId,
    quizValidationRules.attemptId,
    quizValidationRules.questionId,
    quizValidationRules.selectedOptionIds,
    quizValidationRules.textResponse,
    quizValidationRules.taskCompleted
  ],

  // Review quiz response (manager action)
  reviewResponse: [
    assignmentValidationRules.assignmentId,
    quizValidationRules.attemptId,
    quizValidationRules.questionId,
    body('approved')
      .isBoolean().withMessage('approved must be a boolean'),
    body('reviewNote')
      .optional()
      .trim()
      .isLength({ max: MAX_DESCRIPTION_LONG }).withMessage('Review note cannot exceed 1000 characters')
      .custom(validateSafeText)
  ],

  // Complete quiz
  completeQuiz: [
    assignmentValidationRules.assignmentId,
    quizValidationRules.attemptId
  ],

  // Get my assignments
  getMyAssignments: [
    reportValidationRules.page,
    reportValidationRules.limit,
    query('status')
      .optional()
      .isIn(ASSIGNMENT_STATUSES)
      .withMessage('Invalid status filter')
  ],

  // List trainings
  listTrainings: [
    reportValidationRules.page,
    reportValidationRules.limit,
    reportValidationRules.sortBy,
    reportValidationRules.sortOrder,
    reportValidationRules.category,
    reportValidationRules.status,
    reportValidationRules.search,
    query('type')
      .optional()
      .isIn(['video', 'document', 'link', 'in-app', ''])
      .withMessage('Invalid type filter')
  ],

  // Get user training history
  getUserHistory: [
    reportValidationRules.userId
  ],

  // Get user attempts
  getUserAttempts: [
    reportValidationRules.userId,
    reportValidationRules.page,
    reportValidationRules.limit
  ],

  // Get attempt details
  getAttemptDetails: [
    reportValidationRules.userId,
    reportValidationRules.attemptId
  ],

  // Get training report
  getTrainingReport: [
    param('id')
      .custom(isValidObjectId)
      .withMessage('Invalid training ID format')
  ],

  // Publish/unpublish training
  publishTraining: [
    trainingValidationRules.trainingId,
    body('publish')
      .isBoolean().withMessage('Publish must be a boolean')
  ]
};

// ============= SHARED MIDDLEWARE =============

/**
 * Express middleware to handle express-validator errors.
 * Shared across training, role-training-config, and onboarding-template routes.
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map(e => e.msg).join(', ');
    throw new APIError(errorMessages, 400);
  }
  next();
};

// ============= EXPORT =============

module.exports = {
  // Individual rules (for custom combinations)
  trainingValidationRules,
  assignmentValidationRules,
  quizValidationRules,
  reportValidationRules,

  // Validation chains (ready to use)
  trainingValidationChains,

  // Helper functions
  isValidObjectId,
  validateSafeText,

  // Shared middleware
  handleValidationErrors
};
