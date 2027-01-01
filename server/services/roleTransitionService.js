// server/services/roleTransitionService.js

/**
 * Role Transition Service
 *
 * Handles the full training lifecycle when a user's role changes:
 * 1. Remove old role's recurring training assignments (waive with reason)
 * 2. Create new role's recurring training assignments (from RoleTrainingConfig)
 * 3. Create new role's onboarding assignments (from OnboardingTemplate)
 * 4. Skip any overlapping trainings the user already completed
 *
 * Also handles initial role assignment (no old role) for new users.
 */

const { logger } = require('../utils/errorHandler');
const { updateTrainingStats, getUsersInRole } = require('../utils/trainingHelpers');
const { calculateNextDueDate } = require('../utils/scheduleCalculations');

// Lazy-loaded models to avoid circular dependencies
let User, TrainingAssignment, RoleTrainingConfig, OnboardingTemplate;

const getModels = () => {
  if (!User) User = require('../models/User');
  if (!TrainingAssignment) TrainingAssignment = require('../models/TrainingAssignment');
  if (!RoleTrainingConfig) RoleTrainingConfig = require('../models/RoleTrainingConfig');
  if (!OnboardingTemplate) OnboardingTemplate = require('../models/OnboardingTemplate');
  return { User, TrainingAssignment, RoleTrainingConfig, OnboardingTemplate };
};

/**
 * Get the set of training IDs the user has already completed (ever).
 * Checks both current status=completed AND completionHistory for recurring.
 *
 * @param {string} userId - User ID
 * @returns {Promise<Set<string>>} Set of training ID strings the user has completed
 */
async function getCompletedTrainingIds(userId) {
  const { TrainingAssignment } = getModels();

  const assignments = await TrainingAssignment.find({
    user: userId,
    $or: [
      { status: 'completed' },
      { 'completionHistory.0': { $exists: true } }
    ]
  }).select('training status completionHistory').lean();

  const completedIds = new Set();
  for (const a of assignments) {
    // Completed current cycle
    if (a.status === 'completed') {
      completedIds.add(a.training.toString());
    }
    // Has completion history (past recurring cycles)
    if (a.completionHistory && a.completionHistory.length > 0) {
      completedIds.add(a.training.toString());
    }
  }

  return completedIds;
}

/**
 * Remove (waive) training assignments from the old role's configs.
 * Only removes assignments that are sourced from RoleTrainingConfig for the old role.
 *
 * @param {string} userId - User ID
 * @param {string} oldRoleId - The previous role ID
 * @param {string} adminId - Who is performing the action
 * @param {Set<string>} newRoleTrainingIds - Training IDs from new role (don't remove overlaps)
 * @returns {Promise<Object>} Results: { waived, kept, errors }
 */
async function removeOldRoleTrainings(userId, oldRoleId, adminId, newRoleTrainingIds) {
  const { TrainingAssignment, RoleTrainingConfig } = getModels();

  const results = { waived: 0, kept: 0, errors: 0 };

  // Get old role's recurring training configs
  const oldConfigs = await RoleTrainingConfig.getConfigsForRole(oldRoleId);
  const oldTrainingIds = oldConfigs
    .filter(c => c.training?.isPublished && !c.training?.deletedAt)
    .map(c => c.training._id.toString());

  if (oldTrainingIds.length === 0) return results;

  for (const trainingId of oldTrainingIds) {
    // If the new role also requires this training, keep it
    if (newRoleTrainingIds.has(trainingId)) {
      results.kept++;
      continue;
    }

    try {
      const assignment = await TrainingAssignment.findOne({
        user: userId,
        training: trainingId,
        status: { $nin: ['completed', 'waived'] }
      });

      if (assignment) {
        assignment.status = 'waived';
        assignment.waiver = {
          waivedBy: adminId,
          waivedAt: new Date(),
          reason: 'Role changed - training no longer required'
        };
        await assignment.save();
        await updateTrainingStats(trainingId);
        results.waived++;
      }
    } catch (error) {
      logger.error('Error waiving old role training', {
        userId, trainingId, error: error.message
      });
      results.errors++;
    }
  }

  return results;
}

/**
 * Create recurring training assignments from RoleTrainingConfig.
 *
 * @param {string} userId - User ID
 * @param {string} roleId - The new role ID
 * @param {string} adminId - Who is performing the action
 * @param {Set<string>} completedTrainingIds - Trainings the user already completed
 * @returns {Promise<Object>} Results: { created, skipped, errors }
 */
async function createRecurringAssignments(userId, roleId, adminId, completedTrainingIds) {
  const { TrainingAssignment, RoleTrainingConfig } = getModels();

  const results = { created: 0, skipped: 0, errors: 0 };

  const configs = await RoleTrainingConfig.getConfigsForRole(roleId);
  const now = new Date();

  for (const config of configs) {
    const trainingId = config.training?._id?.toString();
    if (!trainingId) continue;

    // Skip unpublished or inactive trainings
    if (!config.training.isPublished || config.training.deletedAt) {
      results.skipped++;
      continue;
    }

    try {
      // Check if assignment already exists (unique index: training + user)
      const existing = await TrainingAssignment.findOne({
        training: trainingId,
        user: userId
      });

      if (existing) {
        // If it exists and is already recurring, skip
        if (existing.recurrence?.isRecurring) {
          results.skipped++;
          continue;
        }

        // If it exists as a completed one-off, and user has completed it,
        // upgrade to recurring so the cycle starts
        if (completedTrainingIds.has(trainingId)) {
          existing.recurrence = {
            isRecurring: true,
            frequency: config.frequency,
            startDate: now,
            endDate: null,
            currentCycle: existing.completionHistory?.length + 1 || 1,
            currentCycleStartedAt: now
          };
          existing.dueDate = calculateNextDueDate(
            existing.completedAt || now,
            config.frequency
          );
          existing.isMandatory = config.isMandatory;
          await existing.save();
          results.created++;
          continue;
        }

        // Exists but not completed - skip (already assigned)
        results.skipped++;
        continue;
      }

      // Calculate due date using offset from now
      const dueDate = new Date(now);
      dueDate.setDate(dueDate.getDate() + config.dueDaysOffset);

      const assignment = new TrainingAssignment({
        training: trainingId,
        user: userId,
        assignedBy: adminId,
        dueDate,
        isMandatory: config.isMandatory,
        assignmentNotes: 'Auto-assigned via role training config',
        recurrence: {
          isRecurring: true,
          frequency: config.frequency,
          startDate: now,
          endDate: null,
          currentCycle: 1,
          currentCycleStartedAt: now
        }
      });

      await assignment.save();
      await updateTrainingStats(trainingId);
      results.created++;
    } catch (error) {
      if (error.code === 11000) {
        // Duplicate key - assignment already exists
        results.skipped++;
      } else {
        logger.error('Error creating recurring assignment', {
          userId, trainingId, error: error.message
        });
        results.errors++;
      }
    }
  }

  return results;
}

/**
 * Create onboarding assignments from OnboardingTemplate.
 *
 * @param {string} userId - User ID
 * @param {string} roleId - The new role ID
 * @param {string} adminId - Who is performing the action
 * @param {Set<string>} completedTrainingIds - Trainings the user already completed
 * @returns {Promise<Object>} Results: { created, skippedCompleted, skippedExisting, errors }
 */
async function createOnboardingAssignments(userId, roleId, adminId, completedTrainingIds) {
  const { TrainingAssignment, OnboardingTemplate } = getModels();

  const results = { created: 0, skippedCompleted: 0, skippedExisting: 0, errors: 0 };

  const template = await OnboardingTemplate.getActiveForRole(roleId);
  if (!template) return results;

  const now = new Date();

  for (const phase of template.phases) {
    // Calculate due date: now + offsetDays + durationDays
    const dueDate = new Date(now);
    dueDate.setDate(dueDate.getDate() + phase.offsetDays + phase.durationDays);

    for (const item of phase.trainings) {
      const trainingId = item.training?._id?.toString();
      if (!trainingId) continue;

      // Skip unpublished or inactive trainings
      if (!item.training.isPublished || item.training.deletedAt) continue;

      // Skip if user already completed this training
      if (completedTrainingIds.has(trainingId)) {
        results.skippedCompleted++;
        continue;
      }

      try {
        const assignment = new TrainingAssignment({
          training: trainingId,
          user: userId,
          assignedBy: adminId,
          dueDate,
          isMandatory: item.isMandatory,
          assignmentNotes: `Onboarding: ${template.name} - ${phase.name}`
        });

        await assignment.save();
        await updateTrainingStats(trainingId);
        results.created++;
      } catch (error) {
        if (error.code === 11000) {
          // Already assigned (from recurring config or previous assignment)
          results.skippedExisting++;
        } else {
          logger.error('Error creating onboarding assignment', {
            userId, trainingId, phase: phase.name, error: error.message
          });
          results.errors++;
        }
      }
    }
  }

  return results;
}

/**
 * Main entry point: Handle a role transition for a user.
 *
 * @param {string} userId - The user whose role is changing
 * @param {string|null} oldRoleId - Previous role ID (null for first-time assignment)
 * @param {string} newRoleId - New role ID being assigned
 * @param {string} adminId - The admin performing the role change
 * @returns {Promise<Object>} Comprehensive results of the transition
 */
async function handleRoleTransition(userId, oldRoleId, newRoleId, adminId) {
  const { RoleTrainingConfig } = getModels();

  logger.info('Starting role transition for training', {
    userId, oldRoleId, newRoleId, adminId
  });

  const transitionResults = {
    userId,
    oldRoleId,
    newRoleId,
    recurring: { created: 0, skipped: 0, errors: 0 },
    onboarding: { created: 0, skippedCompleted: 0, skippedExisting: 0, errors: 0 },
    removed: { waived: 0, kept: 0, errors: 0 }
  };

  try {
    // 1. Get the user's completed training history for overlap detection
    const completedTrainingIds = await getCompletedTrainingIds(userId);

    // 2. Get new role's training IDs (for overlap preservation during removal)
    const newConfigs = await RoleTrainingConfig.getConfigsForRole(newRoleId);
    const newRoleTrainingIds = new Set(
      newConfigs.map(c => c.training?._id?.toString()).filter(Boolean)
    );

    // 3. Remove old role's trainings (if changing roles, not first assignment)
    if (oldRoleId && oldRoleId.toString() !== newRoleId.toString()) {
      transitionResults.removed = await removeOldRoleTrainings(
        userId, oldRoleId, adminId, newRoleTrainingIds
      );
    }

    // 4. Create new role's recurring assignments
    transitionResults.recurring = await createRecurringAssignments(
      userId, newRoleId, adminId, completedTrainingIds
    );

    // 5. Create onboarding assignments
    transitionResults.onboarding = await createOnboardingAssignments(
      userId, newRoleId, adminId, completedTrainingIds
    );

    logger.info('Role transition for training completed', transitionResults);

  } catch (error) {
    logger.error('Role transition for training failed', {
      userId, oldRoleId, newRoleId, error: error.message
    });
    transitionResults.error = error.message;
  }

  return transitionResults;
}

/**
 * Handle an additional (secondary) role being assigned to a user.
 * Creates recurring + onboarding assignments for the new role.
 * No removal step — the user keeps all existing assignments.
 *
 * @param {string} userId - The user getting the additional role
 * @param {string} roleId - The additional role being assigned
 * @param {string} adminId - The admin performing the assignment
 * @returns {Promise<Object>} Results of the assignment
 */
async function handleAdditionalRoleAssignment(userId, roleId, adminId) {
  logger.info('Starting additional role training assignment', {
    userId, roleId, adminId
  });

  const results = {
    userId,
    roleId,
    type: 'additional_role_assigned',
    recurring: { created: 0, skipped: 0, errors: 0 },
    onboarding: { created: 0, skippedCompleted: 0, skippedExisting: 0, errors: 0 }
  };

  try {
    const completedTrainingIds = await getCompletedTrainingIds(userId);

    results.recurring = await createRecurringAssignments(
      userId, roleId, adminId, completedTrainingIds
    );

    results.onboarding = await createOnboardingAssignments(
      userId, roleId, adminId, completedTrainingIds
    );

    logger.info('Additional role training assignment completed', results);
  } catch (error) {
    logger.error('Additional role training assignment failed', {
      userId, roleId, error: error.message
    });
    results.error = error.message;
  }

  return results;
}

/**
 * Handle an additional (secondary) role being removed from a user.
 * Waives trainings from the removed role, but preserves any that overlap
 * with the user's primary role or remaining additional roles.
 *
 * @param {string} userId - The user losing the additional role
 * @param {string} removedRoleId - The additional role being removed
 * @param {string} adminId - The admin performing the removal
 * @returns {Promise<Object>} Results of the removal
 */
async function handleAdditionalRoleRemoval(userId, removedRoleId, adminId) {
  const { User, RoleTrainingConfig } = getModels();

  logger.info('Starting additional role training removal', {
    userId, removedRoleId, adminId
  });

  const results = {
    userId,
    removedRoleId,
    type: 'additional_role_removed',
    removed: { waived: 0, kept: 0, errors: 0 }
  };

  try {
    // Get the user's remaining roles (primary + other additional roles)
    const user = await User.findById(userId).select('dynamicRole additionalRoles').lean();
    if (!user) {
      results.error = 'User not found';
      return results;
    }

    // Collect training IDs from ALL remaining roles (primary + additional)
    const remainingRoleIds = [];
    if (user.dynamicRole) remainingRoleIds.push(user.dynamicRole.toString());
    if (user.additionalRoles) {
      for (const r of user.additionalRoles) {
        remainingRoleIds.push(r.toString());
      }
    }

    // Get all training IDs still required by remaining roles
    const keepTrainingIds = new Set();
    for (const rId of remainingRoleIds) {
      const configs = await RoleTrainingConfig.getConfigsForRole(rId);
      for (const c of configs) {
        if (c.training?._id) keepTrainingIds.add(c.training._id.toString());
      }
    }

    // Waive trainings from the removed role that aren't needed by other roles
    results.removed = await removeOldRoleTrainings(
      userId, removedRoleId, adminId, keepTrainingIds
    );

    logger.info('Additional role training removal completed', results);
  } catch (error) {
    logger.error('Additional role training removal failed', {
      userId, removedRoleId, error: error.message
    });
    results.error = error.message;
  }

  return results;
}

/**
 * Assign a single RoleTrainingConfig's training to all existing users in that role.
 * Called when a new config is created so existing users get the assignment immediately
 * (not just future role changes).
 *
 * @param {string} configId - The RoleTrainingConfig document ID
 * @param {string} adminId - The admin who created the config
 * @returns {Promise<Object>} Results: { totalUsers, created, skipped, upgraded, errors }
 */
async function assignConfigToExistingUsers(configId, adminId) {
  const { TrainingAssignment, RoleTrainingConfig } = getModels();

  const results = { totalUsers: 0, created: 0, skipped: 0, upgraded: 0, errors: 0 };

  const config = await RoleTrainingConfig.findById(configId)
    .populate('training', 'title description category isPublished deletedAt')
    .populate('role', 'name key');

  if (!config) {
    logger.error('assignConfigToExistingUsers: Config not found', { configId });
    return results;
  }

  const trainingId = config.training?._id?.toString();
  if (!trainingId || !config.training.isPublished || config.training.deletedAt) {
    logger.warn('assignConfigToExistingUsers: Training not available', { configId, trainingId });
    return results;
  }

  // Find all active users in this role (primary or additional)
  const usersInRole = await getUsersInRole(config.role._id);

  results.totalUsers = usersInRole.length;
  if (usersInRole.length === 0) return results;

  const now = new Date();

  for (const user of usersInRole) {
    const userId = user._id.toString();

    try {
      // Check if assignment already exists (unique index: training + user)
      const existing = await TrainingAssignment.findOne({
        training: trainingId,
        user: userId
      });

      if (existing) {
        // If it exists and is already recurring, skip
        if (existing.recurrence?.isRecurring) {
          results.skipped++;
          continue;
        }

        // If it exists as a completed one-off, upgrade to recurring
        const completedIds = await getCompletedTrainingIds(userId);
        if (completedIds.has(trainingId)) {
          existing.recurrence = {
            isRecurring: true,
            frequency: config.frequency,
            startDate: now,
            endDate: null,
            currentCycle: existing.completionHistory?.length + 1 || 1,
            currentCycleStartedAt: now
          };
          existing.dueDate = calculateNextDueDate(
            existing.completedAt || now,
            config.frequency
          );
          existing.isMandatory = config.isMandatory;
          await existing.save();
          results.upgraded++;
          continue;
        }

        // Exists but not completed and not recurring - skip (already assigned)
        results.skipped++;
        continue;
      }

      // Calculate due date using offset from now
      const dueDate = new Date(now);
      dueDate.setDate(dueDate.getDate() + config.dueDaysOffset);

      const assignment = new TrainingAssignment({
        training: trainingId,
        user: userId,
        assignedBy: adminId,
        dueDate,
        isMandatory: config.isMandatory,
        assignmentNotes: 'Auto-assigned via role training config',
        recurrence: {
          isRecurring: true,
          frequency: config.frequency,
          startDate: now,
          endDate: null,
          currentCycle: 1,
          currentCycleStartedAt: now
        }
      });

      await assignment.save();
      await updateTrainingStats(trainingId);
      results.created++;
    } catch (error) {
      if (error.code === 11000) {
        // Duplicate key - assignment already exists
        results.skipped++;
      } else {
        logger.error('Error creating assignment for existing user', {
          userId, trainingId, configId, error: error.message
        });
        results.errors++;
      }
    }
  }

  logger.info('Assigned config to existing users', {
    configId,
    roleId: config.role._id,
    roleName: config.role.name,
    trainingId,
    ...results
  });

  return results;
}

module.exports = {
  handleRoleTransition,
  handleAdditionalRoleAssignment,
  handleAdditionalRoleRemoval,
  assignConfigToExistingUsers,
  // Exported for testing / direct use
  getCompletedTrainingIds,
  removeOldRoleTrainings,
  createRecurringAssignments,
  createOnboardingAssignments
};
