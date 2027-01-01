// server/models/SignalHistory.js
// Time-series storage for PLC signal value changes

const mongoose = require('mongoose');
const TimezoneService = require('../utils/timezoneService');

const SignalHistorySchema = new mongoose.Schema({
  // Reference to the signal
  signal: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PLCSignal',
    required: true,
    index: true
  },

  // The value at this point in time
  value: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },

  // Previous value (for change detection context)
  previousValue: {
    type: mongoose.Schema.Types.Mixed
  },

  // Timestamps
  timestamp: {
    type: Date,
    required: true
    // Note: Index defined below with TTL expiration
  },

  // Source timestamp from PLC (if available)
  sourceTimestamp: {
    type: Date
  },

  // OPC UA quality status
  quality: {
    type: String,
    enum: ['Good', 'Bad', 'Uncertain', 'Unknown'],
    default: 'Good'
  },

  // How this value was captured
  source: {
    type: String,
    enum: ['subscription', 'poll', 'manual', 'initial'],
    default: 'subscription'
  },

  // Optional: Gateway that reported this value
  gateway: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PLCGateway'
  },

  // Optional: Duration the previous value was held (for BOOL signals)
  previousValueDurationMs: {
    type: Number
  }
}, {
  // Optimize for time-series queries
  // Note: MongoDB 5.0+ supports native time series collections
  // For older versions, these indexes provide similar benefits
  timestamps: false, // We manage timestamps manually
  
  // Reduce storage overhead
  versionKey: false
});

// ==================== INDEXES ====================
// Compound index for efficient time-range queries on a specific signal
SignalHistorySchema.index({ signal: 1, timestamp: -1 });

// Index for cleanup jobs (TTL)
SignalHistorySchema.index({ timestamp: 1 }, { 
  expireAfterSeconds: 30 * 24 * 60 * 60 // 30 days default
});

// Index for quality filtering
SignalHistorySchema.index({ signal: 1, quality: 1, timestamp: -1 });

// Index for source filtering
SignalHistorySchema.index({ signal: 1, source: 1, timestamp: -1 });

// ==================== STATICS ====================

/**
 * Record a value change
 * @param {Object} params - The parameters
 * @param {ObjectId} params.signalId - The signal ID
 * @param {Mixed} params.value - The new value
 * @param {Mixed} params.previousValue - The previous value
 * @param {Date} params.sourceTimestamp - PLC timestamp
 * @param {String} params.quality - OPC UA quality
 * @param {String} params.source - How value was captured
 * @param {ObjectId} params.gatewayId - Gateway ID
 * @param {Number} params.previousValueDurationMs - Duration of previous value
 */
SignalHistorySchema.statics.recordChange = async function(params) {
  const {
    signalId,
    value,
    previousValue,
    sourceTimestamp,
    quality = 'Good',
    source = 'subscription',
    gatewayId,
    previousValueDurationMs
  } = params;

  const record = new this({
    signal: signalId,
    value,
    previousValue,
    timestamp: TimezoneService.nowUTC(),
    sourceTimestamp: sourceTimestamp || TimezoneService.nowUTC(),
    quality,
    source,
    gateway: gatewayId,
    previousValueDurationMs
  });

  await record.save();
  return record;
};

/**
 * Bulk insert history records (for batch updates from gateway)
 * @param {Array} records - Array of record objects
 */
SignalHistorySchema.statics.bulkInsert = async function(records) {
  if (!records || records.length === 0) return { insertedCount: 0 };

  const docs = records.map(r => ({
    signal: r.signalId,
    value: r.value,
    previousValue: r.previousValue,
    timestamp: r.timestamp || TimezoneService.nowUTC(),
    sourceTimestamp: r.sourceTimestamp,
    quality: r.quality || 'Good',
    source: r.source || 'subscription',
    gateway: r.gatewayId,
    previousValueDurationMs: r.previousValueDurationMs
  }));

  return this.insertMany(docs, { ordered: false });
};

/**
 * Get history for a signal within a time range
 * @param {ObjectId} signalId - The signal ID
 * @param {Object} options - Query options
 * @param {Date} options.from - Start time
 * @param {Date} options.to - End time
 * @param {Number} options.limit - Maximum records to return
 * @param {String} options.quality - Filter by quality
 * @param {String} options.source - Filter by source
 */
SignalHistorySchema.statics.getHistory = async function(signalId, options = {}) {
  const {
    from,
    to,
    limit = 1000,
    quality,
    source,
    sortOrder = -1 // -1 = newest first, 1 = oldest first
  } = options;

  const query = { signal: signalId };

  // Time range
  if (from || to) {
    query.timestamp = {};
    if (from) query.timestamp.$gte = new Date(from);
    if (to) query.timestamp.$lte = new Date(to);
  }

  // Quality filter
  if (quality) {
    query.quality = quality;
  }

  // Source filter
  if (source) {
    query.source = source;
  }

  return this.find(query)
    .sort({ timestamp: sortOrder })
    .limit(limit)
    .lean();
};

/**
 * Get the last N changes for a signal
 * @param {ObjectId} signalId - The signal ID
 * @param {Number} count - Number of records to return
 */
SignalHistorySchema.statics.getRecentChanges = async function(signalId, count = 100) {
  return this.find({ signal: signalId })
    .sort({ timestamp: -1 })
    .limit(count)
    .lean();
};

/**
 * Get aggregated statistics for a signal over a time period
 * @param {ObjectId} signalId - The signal ID
 * @param {Date} from - Start time
 * @param {Date} to - End time
 */
SignalHistorySchema.statics.getStatistics = async function(signalId, from, to) {
  const match = {
    signal: new mongoose.Types.ObjectId(signalId),
    timestamp: {
      $gte: new Date(from),
      $lte: new Date(to)
    }
  };

  const stats = await this.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$signal',
        count: { $sum: 1 },
        firstTimestamp: { $min: '$timestamp' },
        lastTimestamp: { $max: '$timestamp' },
        // For numeric values
        minValue: { $min: { $cond: [{ $isNumber: '$value' }, '$value', null] } },
        maxValue: { $max: { $cond: [{ $isNumber: '$value' }, '$value', null] } },
        avgValue: { $avg: { $cond: [{ $isNumber: '$value' }, '$value', null] } },
        // For BOOL values - count true/false
        trueCount: { $sum: { $cond: [{ $eq: ['$value', true] }, 1, 0] } },
        falseCount: { $sum: { $cond: [{ $eq: ['$value', false] }, 1, 0] } },
        // Quality stats
        goodCount: { $sum: { $cond: [{ $eq: ['$quality', 'Good'] }, 1, 0] } },
        badCount: { $sum: { $cond: [{ $eq: ['$quality', 'Bad'] }, 1, 0] } }
      }
    }
  ]);

  return stats[0] || {
    count: 0,
    firstTimestamp: null,
    lastTimestamp: null,
    minValue: null,
    maxValue: null,
    avgValue: null,
    trueCount: 0,
    falseCount: 0,
    goodCount: 0,
    badCount: 0
  };
};

/**
 * Get time-bucketed data for charting (downsample for performance)
 * @param {ObjectId} signalId - The signal ID
 * @param {Date} from - Start time
 * @param {Date} to - End time
 * @param {Number} bucketCount - Number of time buckets
 */
SignalHistorySchema.statics.getChartData = async function(signalId, from, to, bucketCount = 100) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  const bucketSizeMs = (toDate - fromDate) / bucketCount;

  const data = await this.aggregate([
    {
      $match: {
        signal: new mongoose.Types.ObjectId(signalId),
        timestamp: { $gte: fromDate, $lte: toDate }
      }
    },
    {
      $group: {
        _id: {
          $toDate: {
            $subtract: [
              { $toLong: '$timestamp' },
              { $mod: [{ $toLong: '$timestamp' }, bucketSizeMs] }
            ]
          }
        },
        // First value in bucket
        firstValue: { $first: '$value' },
        // Last value in bucket
        lastValue: { $last: '$value' },
        // Min/max for numeric
        minValue: { $min: { $cond: [{ $isNumber: '$value' }, '$value', null] } },
        maxValue: { $max: { $cond: [{ $isNumber: '$value' }, '$value', null] } },
        // Count of changes in bucket
        changeCount: { $sum: 1 },
        // For BOOL - percentage of time TRUE
        trueCount: { $sum: { $cond: [{ $eq: ['$value', true] }, 1, 0] } }
      }
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        timestamp: '$_id',
        firstValue: 1,
        lastValue: 1,
        minValue: 1,
        maxValue: 1,
        changeCount: 1,
        trueCount: 1
      }
    }
  ]);

  return data;
};

/**
 * Delete history older than specified days for a signal
 * @param {ObjectId} signalId - The signal ID
 * @param {Number} retentionDays - Days to retain
 */
SignalHistorySchema.statics.cleanupOldHistory = async function(signalId, retentionDays) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

  const result = await this.deleteMany({
    signal: signalId,
    timestamp: { $lt: cutoffDate }
  });

  return result.deletedCount;
};

/**
 * Get history record count for a signal
 * @param {ObjectId} signalId - The signal ID
 */
SignalHistorySchema.statics.getRecordCount = async function(signalId) {
  return this.countDocuments({ signal: signalId });
};

/**
 * Get total storage statistics
 */
SignalHistorySchema.statics.getStorageStats = async function() {
  const stats = await this.aggregate([
    {
      $group: {
        _id: null,
        totalRecords: { $sum: 1 },
        oldestRecord: { $min: '$timestamp' },
        newestRecord: { $max: '$timestamp' },
        signalCount: { $addToSet: '$signal' }
      }
    },
    {
      $project: {
        _id: 0,
        totalRecords: 1,
        oldestRecord: 1,
        newestRecord: 1,
        uniqueSignals: { $size: '$signalCount' }
      }
    }
  ]);

  return stats[0] || {
    totalRecords: 0,
    oldestRecord: null,
    newestRecord: null,
    uniqueSignals: 0
  };
};

module.exports = mongoose.model('SignalHistory', SignalHistorySchema);
