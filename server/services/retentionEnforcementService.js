// server/services/retentionEnforcementService.js
// Retention enforcement: archive-then-soft-delete records past retention.
// Safety: starts in DRY_RUN mode by default. AuditLog is hardcoded as immutable.

const mongoose = require('mongoose');
const config = require('../config/complianceConfig');
const RetentionPolicy = require('../models/RetentionPolicy');
const SecurityEventArchive = require('../models/SecurityEventArchive');
const { logger } = require('../utils/errorHandler');
const { emitSecurityEvent } = require('../utils/securityEventEmitter');

let lastRunSummary = null;

/**
 * Run retention enforcement across all enabled policies.
 * @param {Object} [options]
 * @param {boolean} [options.dryRun] - Override config-level dry-run
 * @param {string} [options.triggeredBy] - 'scheduler' or user name
 * @returns {Object} Summary of the enforcement run
 */
async function runEnforcement(options = {}) {
  const startTime = Date.now();
  const dryRun = options.dryRun !== undefined ? options.dryRun : config.RETENTION_DRY_RUN;
  const triggeredBy = options.triggeredBy || 'scheduler';
  const batchSize = config.RETENTION_ENFORCEMENT_BATCH_SIZE;

  logger.info('Starting retention enforcement run', { dryRun, triggeredBy, batchSize });

  const policies = await RetentionPolicy.find({ isEnabled: true, deletedAt: null }).lean();
  const results = [];

  for (const policy of policies) {
    // Safety: never process immutable models
    if (config.RETENTION_IMMUTABLE_MODELS.includes(policy.modelName)) {
      logger.warn('Skipping immutable model in retention enforcement', { modelName: policy.modelName });
      results.push({
        entityType: policy.entityType,
        modelName: policy.modelName,
        skipped: true,
        reason: 'immutable_model'
      });
      continue;
    }

    let Model;
    try {
      Model = mongoose.model(policy.modelName);
    } catch (e) {
      logger.warn('Model not registered, skipping retention policy', { modelName: policy.modelName });
      results.push({
        entityType: policy.entityType,
        modelName: policy.modelName,
        skipped: true,
        reason: 'model_not_found'
      });
      continue;
    }

    try {
      const dateField = policy.dateField || 'createdAt';
      const cutoff = new Date();
      cutoff.setFullYear(cutoff.getFullYear() - policy.retentionYears);

      // Find records past retention (only non-deleted)
      const query = { [dateField]: { $lt: cutoff } };
      // Only filter by deletedAt if the model uses soft deletes
      if (Model.schema.path('deletedAt')) {
        query.deletedAt = null;
      }

      const records = await Model.find(query)
        .sort({ [dateField]: 1 })
        .limit(batchSize)
        .lean();

      if (records.length === 0) {
        results.push({
          entityType: policy.entityType,
          modelName: policy.modelName,
          found: 0,
          archived: 0,
          softDeleted: 0,
          dryRun
        });
        continue;
      }

      if (dryRun) {
        logger.info('DRY RUN: Would process records past retention', {
          modelName: policy.modelName,
          count: records.length,
          oldestDate: records[0]?.[dateField],
          retentionYears: policy.retentionYears
        });
        results.push({
          entityType: policy.entityType,
          modelName: policy.modelName,
          found: records.length,
          archived: 0,
          softDeleted: 0,
          dryRun: true
        });
        continue;
      }

      let archivedCount = 0;
      let softDeletedCount = 0;

      // Archive step (only for SecurityEvent — extensible to other models later)
      if (config.RETENTION_ARCHIVE_ENABLED && policy.modelName === 'SecurityEvent') {
        const archiveRecords = records.map(r => ({
          eventType: r.eventType,
          severity: r.severity,
          description: r.description,
          userId: r.userId,
          userName: r.userName,
          userRole: r.userRole,
          entityType: r.entityType,
          entityId: r.entityId,
          entityName: r.entityName,
          ip: r.ip,
          userAgent: r.userAgent,
          requestPath: r.requestPath,
          requestMethod: r.requestMethod,
          details: r.details,
          acknowledged: r.acknowledged,
          acknowledgedBy: r.acknowledgedBy,
          acknowledgedByName: r.acknowledgedByName,
          acknowledgedAt: r.acknowledgedAt,
          resolution: r.resolution,
          originalCreatedAt: r.createdAt,
          originalUpdatedAt: r.updatedAt,
          originalId: r._id,
          archivedBy: triggeredBy,
          retentionPolicyId: policy._id,
          retentionYearsAtArchival: policy.retentionYears
        }));

        const archiveResult = await SecurityEventArchive.insertMany(archiveRecords, { ordered: false });
        archivedCount = archiveResult.length;
      }

      // Soft-delete the original records
      const ids = records.map(r => r._id);
      if (Model.schema.path('deletedAt')) {
        const updateResult = await Model.updateMany(
          { _id: { $in: ids } },
          { $set: { deletedAt: new Date() } }
        );
        softDeletedCount = updateResult.modifiedCount;
      }

      results.push({
        entityType: policy.entityType,
        modelName: policy.modelName,
        found: records.length,
        archived: archivedCount,
        softDeleted: softDeletedCount,
        dryRun: false
      });

      logger.info('Retention enforcement processed policy', {
        modelName: policy.modelName,
        found: records.length,
        archived: archivedCount,
        softDeleted: softDeletedCount
      });

    } catch (err) {
      logger.error('Retention enforcement error for policy', {
        modelName: policy.modelName,
        error: err.message
      });
      results.push({
        entityType: policy.entityType,
        modelName: policy.modelName,
        error: err.message
      });
    }
  }

  const duration = Date.now() - startTime;
  const totalArchived = results.reduce((s, r) => s + (r.archived || 0), 0);
  const totalDeleted = results.reduce((s, r) => s + (r.softDeleted || 0), 0);

  const summary = {
    runAt: new Date(),
    duration,
    dryRun,
    triggeredBy,
    policiesProcessed: results.length,
    totalArchived,
    totalSoftDeleted: totalDeleted,
    results
  };

  lastRunSummary = summary;

  // Emit security event (info level — not an incident)
  if (totalArchived > 0 || totalDeleted > 0) {
    emitSecurityEvent(null, {
      eventType: 'CONFIGURATION_CHANGE',
      severity: 'info',
      description: `Retention enforcement: archived ${totalArchived}, soft-deleted ${totalDeleted} records across ${results.length} policies`,
      details: { triggeredBy, dryRun, totalArchived, totalSoftDeleted: totalDeleted }
    });
  }

  logger.info('Retention enforcement run complete', summary);
  return summary;
}

function getLastRunSummary() {
  return lastRunSummary;
}

module.exports = { runEnforcement, getLastRunSummary };
