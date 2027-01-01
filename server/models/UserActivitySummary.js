// models/UserActivitySummary.js
// Aggregated daily activity summaries for long-term storage and reporting
// Data retention: Indefinite (no TTL)
// Updated by scheduled job that aggregates session data daily

const mongoose = require('mongoose');
const { logger } = require('../utils/errorHandler');
const softDeletePlugin = require('./plugins/softDeletePlugin');

/**
 * USER ACTIVITY SUMMARY SCHEMA
 * 
 * Purpose:
 * - Store daily aggregates of user activity for historical reporting
 * - Enable fast queries for trends without scanning raw session data
 * - Preserve long-term activity history after session data expires
 * 
 * Updated by:
 * - Scheduled job runs daily to aggregate previous day's sessions
 * - Can also be updated in real-time as sessions end (optional)
 */
const UserActivitySummarySchema = new mongoose.Schema({
  // User this summary belongs to
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  // Date this summary covers (YYYY-MM-DD format stored as Date at midnight UTC)
  date: {
    type: Date,
    required: true,
    index: true
  },
  
  // String version for easier querying (YYYY-MM-DD)
  dateString: {
    type: String,
    required: true
    // Note: Index defined in compound indexes below, not here to avoid duplicate
  },
  
  // Activity metrics for this day
  totalActiveTimeMs: {
    type: Number,
    default: 0
  },
  totalSessions: {
    type: Number,
    default: 0
  },
  totalHeartbeats: {
    type: Number,
    default: 0
  },
  
  // First and last activity timestamps for the day
  firstActivityAt: {
    type: Date
  },
  lastActivityAt: {
    type: Date
  },
  
  // Device usage breakdown
  deviceBreakdown: {
    desktop: { type: Number, default: 0 }, // Sessions from desktop
    mobile: { type: Number, default: 0 },  // Sessions from mobile
    tablet: { type: Number, default: 0 },  // Sessions from tablet
    unknown: { type: Number, default: 0 }  // Sessions from unknown
  },
  
  // Average session duration for this day
  avgSessionTimeMs: {
    type: Number,
    default: 0
  },
  
  // Longest session duration for this day
  longestSessionMs: {
    type: Number,
    default: 0
  },
  
  // Week and month for easier aggregation queries
  weekOfYear: {
    type: Number,
    index: true
  },
  month: {
    type: Number,
    index: true
  },
  year: {
    type: Number,
    index: true
  }
}, {
  timestamps: true
});

// Apply soft delete plugin (never hard-deleted)
UserActivitySummarySchema.plugin(softDeletePlugin);

// ==================== INDEXES ====================

// Compound index for efficient user + date queries
UserActivitySummarySchema.index({ userId: 1, date: -1 });
UserActivitySummarySchema.index({ userId: 1, dateString: 1 }, { unique: true });
UserActivitySummarySchema.index({ userId: 1, year: 1, month: 1 });
UserActivitySummarySchema.index({ userId: 1, year: 1, weekOfYear: 1 });

// Index for global statistics queries
UserActivitySummarySchema.index({ date: -1 });
UserActivitySummarySchema.index({ dateString: 1 });

// ==================== STATIC METHODS ====================

/**
 * Update or create daily summary for a user
 * Called when sessions are aggregated
 * 
 * @param {ObjectId} userId - User ID
 * @param {string} dateString - Date in YYYY-MM-DD format
 * @param {Object} sessionData - Aggregated session data
 */
UserActivitySummarySchema.statics.updateDailySummary = async function(userId, dateString, sessionData) {
  try {
    const date = new Date(dateString + 'T00:00:00.000Z');
    const weekOfYear = getWeekOfYear(date);
    const month = date.getUTCMonth() + 1;
    const year = date.getUTCFullYear();
    
    const summary = await this.findOneAndUpdate(
      { userId, dateString },
      {
        $set: {
          date,
          dateString,
          totalActiveTimeMs: sessionData.totalActiveTimeMs || 0,
          totalSessions: sessionData.totalSessions || 0,
          totalHeartbeats: sessionData.totalHeartbeats || 0,
          firstActivityAt: sessionData.firstActivityAt,
          lastActivityAt: sessionData.lastActivityAt,
          deviceBreakdown: sessionData.deviceBreakdown || {
            desktop: 0, mobile: 0, tablet: 0, unknown: 0
          },
          avgSessionTimeMs: sessionData.avgSessionTimeMs || 0,
          longestSessionMs: sessionData.longestSessionMs || 0,
          weekOfYear,
          month,
          year
        }
      },
      { upsert: true, returnDocument: 'after' }
    );
    
    logger.debug('Daily summary updated', {
      userId,
      dateString,
      totalActiveTimeMs: summary.totalActiveTimeMs,
      totalSessions: summary.totalSessions
    });
    
    return summary;
    
  } catch (error) {
    logger.error('Error updating daily summary', {
      userId,
      dateString,
      error: error.message
    });
    throw error;
  }
};

/**
 * Get activity summaries for a user within a date range
 * 
 * @param {ObjectId} userId - User ID
 * @param {Date} startDate - Start of range
 * @param {Date} endDate - End of range
 * @returns {Array} Daily summaries
 */
UserActivitySummarySchema.statics.getUserSummaries = async function(userId, startDate, endDate) {
  try {
    return await this.find({
      userId,
      date: { $gte: startDate, $lte: endDate }
    }).sort({ date: 1 });
    
  } catch (error) {
    logger.error('Error getting user summaries', {
      userId,
      error: error.message
    });
    throw error;
  }
};

/**
 * Get aggregated stats for multiple users (admin view)
 * 
 * @param {Date} startDate - Start of range
 * @param {Date} endDate - End of range
 * @param {Array} userIds - Optional filter by user IDs
 * @returns {Object} Aggregated statistics
 */
UserActivitySummarySchema.statics.getAggregatedStats = async function(startDate, endDate, userIds = null) {
  try {
    const matchStage = {
      date: { $gte: startDate, $lte: endDate }
    };
    
    if (userIds && userIds.length > 0) {
      matchStage.userId = { $in: userIds };
    }
    
    const results = await this.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$userId',
          totalActiveTimeMs: { $sum: '$totalActiveTimeMs' },
          totalSessions: { $sum: '$totalSessions' },
          totalHeartbeats: { $sum: '$totalHeartbeats' },
          daysActive: { $sum: 1 },
          avgDailyTimeMs: { $avg: '$totalActiveTimeMs' },
          lastActivityAt: { $max: '$lastActivityAt' },
          firstActivityAt: { $min: '$firstActivityAt' }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: '$user' },
      {
        $project: {
          _id: 1,
          userId: '$_id',
          userName: '$user.name',
          userEmail: '$user.email',
          totalActiveTimeMs: 1,
          totalSessions: 1,
          totalHeartbeats: 1,
          daysActive: 1,
          avgDailyTimeMs: 1,
          lastActivityAt: 1,
          firstActivityAt: 1
        }
      },
      { $sort: { totalActiveTimeMs: -1 } }
    ]);
    
    return results;
    
  } catch (error) {
    logger.error('Error getting aggregated stats', {
      error: error.message
    });
    throw error;
  }
};

/**
 * Get daily trend data for charts
 * 
 * @param {Date} startDate - Start of range
 * @param {Date} endDate - End of range  
 * @param {ObjectId} userId - Optional filter by user
 * @returns {Array} Daily aggregates
 */
UserActivitySummarySchema.statics.getDailyTrends = async function(startDate, endDate, userId = null) {
  try {
    const matchStage = {
      date: { $gte: startDate, $lte: endDate }
    };
    
    if (userId) {
      matchStage.userId = mongoose.Types.ObjectId(userId);
    }
    
    const results = await this.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$dateString',
          totalActiveTimeMs: { $sum: '$totalActiveTimeMs' },
          totalSessions: { $sum: '$totalSessions' },
          uniqueUsers: { $addToSet: '$userId' },
          avgSessionTimeMs: { $avg: '$avgSessionTimeMs' }
        }
      },
      {
        $project: {
          _id: 0,
          date: '$_id',
          totalActiveTimeMs: 1,
          totalSessions: 1,
          uniqueUsers: { $size: '$uniqueUsers' },
          avgSessionTimeMs: 1
        }
      },
      { $sort: { date: 1 } }
    ]);
    
    return results;
    
  } catch (error) {
    logger.error('Error getting daily trends', {
      error: error.message
    });
    throw error;
  }
};

/**
 * Get inactive users (no activity in X days)
 * 
 * @param {number} inactiveDays - Days of inactivity threshold
 * @returns {Array} Inactive user IDs with last activity date
 */
UserActivitySummarySchema.statics.getInactiveUsers = async function(inactiveDays = 7) {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - inactiveDays);
    
    // Get all users who have EVER had activity
    const usersWithActivity = await this.aggregate([
      {
        $group: {
          _id: '$userId',
          lastActivityAt: { $max: '$lastActivityAt' },
          lastActiveDate: { $max: '$date' }
        }
      },
      {
        $match: {
          lastActiveDate: { $lt: cutoffDate }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: '$user' },
      {
        $match: {
          'user.deletedAt': null // Only include active (non-deleted) users
        }
      },
      {
        $project: {
          _id: 1,
          userId: '$_id',
          userName: '$user.name',
          userEmail: '$user.email',
          lastActivityAt: 1,
          lastActiveDate: 1,
          daysSinceActive: {
            $divide: [
              { $subtract: [new Date(), '$lastActiveDate'] },
              1000 * 60 * 60 * 24
            ]
          }
        }
      },
      { $sort: { lastActiveDate: 1 } }
    ]);
    
    return usersWithActivity;
    
  } catch (error) {
    logger.error('Error getting inactive users', {
      error: error.message
    });
    throw error;
  }
};

// ==================== HELPER FUNCTIONS ====================

/**
 * Get ISO week number for a date
 */
function getWeekOfYear(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

// ==================== SERIALIZATION ====================

UserActivitySummarySchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.models.UserActivitySummary || 
  mongoose.model('UserActivitySummary', UserActivitySummarySchema);
