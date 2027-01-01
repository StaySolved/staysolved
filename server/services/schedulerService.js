// server/services/schedulerService.js

/**
 * Scheduler Service
 * Handles all scheduled/cron jobs for the application.
 * Uses node-cron for job scheduling.
 * 
 * Current scheduled jobs:
 * - Training recurrence checker: Resets completed recurring trainings when due
 * - Access review cycle and retention enforcement (compliance)
 * - Who is told of what has been in a state this long (every minute)
 *
 * Jobs run in the plant's timezone (Plant Settings). Named timezones follow daylight
 * saving on their own; when an admin changes the timezone, every job is recreated in
 * the new one, so no restart is needed.
 */

const cron = require('node-cron');
const { getFacilityTimezone, onTimezoneChange } = require('../config/timezone.config');
const { isModuleOn } = require('./plantSettingsService');
const { logger } = require('../utils/errorHandler');
const TrainingAssignment = require('../models/TrainingAssignment');
const Training = require('../models/Training');
const AccessReview = require('../models/AccessReview');
const complianceConfig = require('../config/complianceConfig');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');
const retentionEnforcementService = require('./retentionEnforcementService');

class SchedulerService {
  constructor() {
    this.jobs = new Map();        // name -> node-cron task
    this.definitions = new Map(); // name -> { schedule, run, timezone }
    this.isInitialized = false;
    this.stopListening = null;
  }

  /**
   * Create (or recreate) a job that runs `run` on a cron `schedule` in the plant's timezone.
   */
  scheduleJob(jobName, schedule, run) {
    this.jobs.get(jobName)?.stop();
    const timezone = getFacilityTimezone();
    this.jobs.set(jobName, cron.schedule(schedule, run, { timezone, name: jobName }));
    this.definitions.set(jobName, { schedule, run, timezone });
    logger.info(`Scheduled job: ${jobName}`, { schedule, timezone });
  }

  /** Recreate every job in the plant's current timezone. */
  rescheduleAll() {
    for (const [jobName, { schedule, run }] of this.definitions) {
      this.scheduleJob(jobName, schedule, run);
    }
  }

  /**
   * Initialize all scheduled jobs
   * Called when the server starts
   */
  initialize() {
    if (this.isInitialized) {
      logger.warn('SchedulerService already initialized');
      return;
    }

    logger.info('Initializing SchedulerService...');

    // Schedule training recurrence check - runs daily at 1:00 AM
    this.scheduleTrainingRecurrenceCheck();

    // Schedule periodic access review cycle
    this.scheduleAccessReviewCycle();

    // Schedule retention enforcement
    this.scheduleRetentionEnforcement();

    // Who is told of what has waited (services/tellService.js): looked at every minute
    this.scheduleJob('tell-sweep', '* * * * *', () => require('./tellService').sweep());

    // A PLC signal that stays out of its limits opens its call once it has been out long enough
    this.scheduleJob('plc-calls', '* * * * *', async () => {
      if (await require('./plantSettingsService').isModuleOn('plc')) await require('./plcCallService').watch();
    });

    // Leave earned by the plant's rules, carried over and expired, once a day (services/earningService.js)
    this.scheduleJob('leave-earning', '15 2 * * *', async () => {
      if (await require('./plantSettingsService').isModuleOn('hr')) await require('./earningService').run();
    });

    // Audit log entries older than the plant keeps them (the rule auditLogYears; 0 keeps all)
    this.scheduleJob('audit-retention', '30 3 * * *', () => require('./auditRetentionService').sweep());

    // A person's saved views that are due at this hour (services/viewService.js)
    this.scheduleJob('saved-views', '0 * * * *', () => require('./viewService').sendDue());

    this.stopListening = onTimezoneChange((timezone) => {
      logger.info('Plant timezone changed, rescheduling jobs', { timezone });
      this.rescheduleAll();
    });

    this.isInitialized = true;
    logger.info('SchedulerService initialized successfully', {
      jobCount: this.jobs.size,
      jobs: Array.from(this.jobs.keys())
    });
  }

  /**
   * Schedule the training recurrence check job
   * Runs daily to reset completed recurring trainings that are due for a new cycle
   */
  scheduleTrainingRecurrenceCheck() {
    const jobName = 'training-recurrence-check';
    
    // Run at 1:00 AM every day
    // Cron format: minute hour day-of-month month day-of-week
    const schedule = '0 1 * * *';

    // Only while the Training module is on
    this.scheduleJob(jobName, schedule, async () => { if (await isModuleOn('training')) await this.runTrainingRecurrenceCheck(); });
  }

  /**
   * Execute the training recurrence check
   * Finds all completed recurring assignments that need to be reset
   * and resets them for a new cycle
   */
  async runTrainingRecurrenceCheck() {
    const startTime = Date.now();
    logger.info('Starting training recurrence check...');

    try {
      // Find all assignments that need to be reset
      const assignmentsToReset = await TrainingAssignment.findDueForRecurrenceReset();

      if (assignmentsToReset.length === 0) {
        logger.info('Training recurrence check complete - no assignments to reset', {
          duration: Date.now() - startTime
        });
        return { reset: 0, errors: 0 };
      }

      logger.info(`Found ${assignmentsToReset.length} recurring assignments to reset`);

      let resetCount = 0;
      let errorCount = 0;
      const errors = [];
      const affectedTrainingIds = new Set();

      // Process each assignment
      for (const assignment of assignmentsToReset) {
        try {
          // Track training ID for stats update
          if (assignment.training?._id) {
            affectedTrainingIds.add(assignment.training._id.toString());
          }
          
          await assignment.resetForNewCycle();
          resetCount++;
          
          logger.info('Reset recurring training assignment', {
            assignmentId: assignment._id,
            trainingId: assignment.training?._id,
            trainingTitle: assignment.training?.title,
            userId: assignment.user,
            newCycle: assignment.recurrence.currentCycle,
            newDueDate: assignment.dueDate
          });
        } catch (error) {
          errorCount++;
          errors.push({
            assignmentId: assignment._id,
            error: error.message
          });
          
          logger.error('Failed to reset recurring training assignment', {
            assignmentId: assignment._id,
            error: error.message
          });
        }
      }

      // Update stats for all affected trainings
      if (affectedTrainingIds.size > 0) {
        logger.info('Updating training stats after recurrence reset', {
          trainingCount: affectedTrainingIds.size
        });
        
        for (const trainingId of affectedTrainingIds) {
          try {
            await this.updateTrainingStats(trainingId);
          } catch (statsError) {
            logger.error('Failed to update training stats after reset', {
              trainingId,
              error: statsError.message
            });
          }
        }
      }

      const duration = Date.now() - startTime;
      logger.info('Training recurrence check complete', {
        duration,
        totalFound: assignmentsToReset.length,
        resetCount,
        errorCount,
        statsUpdated: affectedTrainingIds.size
      });

      return { reset: resetCount, errors: errorCount, errorDetails: errors };

    } catch (error) {
      logger.error('Training recurrence check failed', {
        error: error.message,
        stack: error.stack,
        duration: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Update denormalized stats for a training
   * Recalculates totalAssigned, totalCompleted, totalPassed, averageScore
   * @param {string} trainingId - The training ID to update stats for
   */
  async updateTrainingStats(trainingId) {
    try {
      const assignments = await TrainingAssignment.find({ training: trainingId });
      const completedAssignments = assignments.filter(a => a.status === 'completed');
      const passedAssignments = completedAssignments.filter(a => a.latestAttempt?.passed);
      
      const totalScores = completedAssignments
        .filter(a => a.latestAttempt?.percentage != null)
        .map(a => a.latestAttempt.percentage);
      
      const avgScore = totalScores.length > 0
        ? Math.round(totalScores.reduce((a, b) => a + b, 0) / totalScores.length)
        : 0;
      
      await Training.findByIdAndUpdate(trainingId, {
        'stats.totalAssigned': assignments.length,
        'stats.totalCompleted': completedAssignments.length,
        'stats.totalPassed': passedAssignments.length,
        'stats.averageScore': avgScore
      });
      
      logger.debug('Updated training stats', {
        trainingId,
        totalAssigned: assignments.length,
        totalCompleted: completedAssignments.length
      });
    } catch (error) {
      logger.error('Error updating training stats', { trainingId, error: error.message });
      throw error;
    }
  }

  /**
   * Schedule quarterly access review cycle
   */
  scheduleAccessReviewCycle() {
    const jobName = 'access-review-cycle';
    const schedule = complianceConfig.ACCESS_REVIEW_CRON_SCHEDULE;

    // Only while the (hidden) compliance module is on
    this.scheduleJob(jobName, schedule, async () => { if (await isModuleOn('compliance')) await this.runAccessReviewCycle(); });
  }

  /**
   * Execute an access review cycle
   * Creates review records for all active users if the current quarter hasn't been reviewed yet.
   */
  async runAccessReviewCycle() {
    const startTime = Date.now();
    logger.info('Starting scheduled access review cycle...');

    try {
      // Compute review period from current quarter
      const now = new Date();
      const quarter = Math.ceil((now.getMonth() + 1) / 3);
      const reviewPeriod = `Q${quarter} ${now.getFullYear()}`;

      // Check if this period already exists
      const existing = await AccessReview.countDocuments({ reviewPeriod, deletedAt: null });
      if (existing > 0) {
        logger.info('Access review cycle already exists for this period', { reviewPeriod, existingCount: existing });
        return { reviewPeriod, created: 0, skipped: true, reason: 'period_already_exists' };
      }

      const dueDate = new Date(now.getTime() + complianceConfig.ACCESS_REVIEW_DUE_DAYS * 24 * 60 * 60 * 1000);

      // A row for each person, token and tablet (services/accessReviewService.js)
      const reviews = await require('./accessReviewService').rows(reviewPeriod, dueDate);
      if (reviews.length > 0) {
        await AccessReview.insertMany(reviews);
      }

      emitSecurityEvent(null, {
        eventType: 'ACCESS_REVIEW_INITIATED',
        severity: 'info',
        description: `Scheduled access review cycle initiated: ${reviewPeriod} (${reviews.length} users, due ${dueDate.toISOString().split('T')[0]})`,
        details: { reviewPeriod, userCount: reviews.length, dueDate, triggeredBy: 'scheduler' }
      });

      logger.info('Scheduled access review cycle complete', {
        reviewPeriod,
        created: reviews.length,
        dueDate,
        duration: Date.now() - startTime
      });

      return { reviewPeriod, created: reviews.length, dueDate };
    } catch (error) {
      logger.error('Access review cycle failed', { error: error.message, stack: error.stack, duration: Date.now() - startTime });
      throw error;
    }
  }

  /**
   * Schedule retention enforcement
   */
  scheduleRetentionEnforcement() {
    if (!complianceConfig.RETENTION_ENFORCEMENT_ENABLED) {
      logger.info('Retention enforcement disabled (RETENTION_ENFORCEMENT_ENABLED=false)');
      return;
    }

    const jobName = 'retention-enforcement';
    const schedule = complianceConfig.RETENTION_ENFORCEMENT_CRON;

    this.scheduleJob(jobName, schedule, async () => {
      try {
        await retentionEnforcementService.runEnforcement({ triggeredBy: 'scheduler' });
      } catch (err) {
        logger.error('Scheduled retention enforcement failed', { error: err.message });
      }
    });
    logger.info('Retention enforcement mode', { dryRun: complianceConfig.RETENTION_DRY_RUN });
  }

  /**
   * Manually trigger retention enforcement
   */
  async triggerRetentionEnforcement(options = {}) {
    logger.info('Manually triggering retention enforcement');
    return retentionEnforcementService.runEnforcement({ triggeredBy: 'manual', ...options });
  }

  /**
   * Manually trigger the access review cycle
   */
  async triggerAccessReviewCycle() {
    logger.info('Manually triggering access review cycle');
    return this.runAccessReviewCycle();
  }

  /**
   * Manually trigger the training recurrence check
   * Useful for testing or manual intervention
   */
  async triggerTrainingRecurrenceCheck() {
    logger.info('Manually triggering training recurrence check');
    return this.runTrainingRecurrenceCheck();
  }

  /**
   * Get the status of all scheduled jobs
   */
  getJobStatus() {
    const status = {};
    
    for (const [name, job] of this.jobs) {
      status[name] = {
        running: typeof job.getStatus === 'function' ? job.getStatus() !== 'stopped' : false,
        timezone: this.definitions.get(name)?.timezone
      };
    }
    
    return {
      isInitialized: this.isInitialized,
      jobCount: this.jobs.size,
      jobs: status
    };
  }

  /**
   * Stop a specific job
   * @param {string} jobName - Name of the job to stop
   */
  stopJob(jobName) {
    const job = this.jobs.get(jobName);
    if (job) {
      job.stop();
      logger.info(`Stopped job: ${jobName}`);
      return true;
    }
    return false;
  }

  /**
   * Start a specific job
   * @param {string} jobName - Name of the job to start
   */
  startJob(jobName) {
    const job = this.jobs.get(jobName);
    if (job) {
      job.start();
      logger.info(`Started job: ${jobName}`);
      return true;
    }
    return false;
  }

  /**
   * Cleanup method - stops all jobs
   * Called during graceful shutdown
   */
  cleanup() {
    logger.info('Cleaning up SchedulerService...');
    
    for (const [name, job] of this.jobs) {
      job.stop();
      logger.info(`Stopped job: ${name}`);
    }
    
    this.jobs.clear();
    this.definitions.clear();
    if (this.stopListening) this.stopListening();
    this.stopListening = null;
    this.isInitialized = false;
    
    logger.info('SchedulerService cleanup complete');
  }
}

// Export singleton instance
const schedulerService = new SchedulerService();
module.exports = schedulerService;
