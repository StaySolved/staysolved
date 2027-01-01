// models/UserActivitySession.js
// Tracks individual user activity sessions based on heartbeat signals
// Sessions represent periods of active app usage (not just login)
// Data retention: 30 days (cleaned up by scheduled job)

const mongoose = require('mongoose');
const { logger } = require('../utils/errorHandler');
const { SESSION_TIMEOUT_MS, IDLE_THRESHOLD_MS, HEARTBEAT_INTERVAL_MS } = require('../constants/time');
const { ACTIVITY_SESSION_STATUS, DEVICE_TYPE } = require('../constants/statusEnums');

/**
 * USER ACTIVITY SESSION SCHEMA
 * 
 * How it works:
 * 1. Client sends heartbeat every 5 seconds while app is in foreground
 * 2. If no heartbeat for 30 seconds, user is considered "idle"
 * 3. If no heartbeat for 2 minutes, session ends
 * 4. New heartbeat after session end creates a new session
 * 
 * Active time calculation:
 * - Count heartbeats where gap between consecutive heartbeats <= 30 seconds
 * - Each valid heartbeat = 5 seconds of active time
 * - Gaps > 30 seconds are considered idle time and don't count
 */
const UserActivitySessionSchema = new mongoose.Schema({
  // User this session belongs to
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  // Session timing
  startedAt: {
    type: Date,
    required: true,
    default: Date.now,
    index: true
  },
  endedAt: {
    type: Date,
    default: null
  },
  lastHeartbeat: {
    type: Date,
    required: true,
    default: Date.now
  },
  
  // Session status
  status: {
    type: String,
    enum: ACTIVITY_SESSION_STATUS.values,
    default: ACTIVITY_SESSION_STATUS.ACTIVE,
    index: true
  },
  
  // Activity metrics
  heartbeatCount: {
    type: Number,
    default: 1
  },
  // Active time in milliseconds (calculated from valid heartbeats)
  activeTimeMs: {
    type: Number,
    default: 0
  },
  // Total time from start to end (for comparison)
  totalTimeMs: {
    type: Number,
    default: 0
  },
  
  // Session metadata (only the device type, not the full user agent)
  deviceType: {
    type: String,
    enum: DEVICE_TYPE.values,
    default: DEVICE_TYPE.UNKNOWN
  },
  
  // For aggregation purposes - store date as YYYY-MM-DD string
  sessionDate: {
    type: String,
    required: true,
    index: true
  }
}, {
  timestamps: true
});

// ==================== INDEXES ====================

// Compound index for efficient queries by user and date
UserActivitySessionSchema.index({ userId: 1, sessionDate: 1 });
UserActivitySessionSchema.index({ userId: 1, status: 1 });
UserActivitySessionSchema.index({ userId: 1, startedAt: -1 });

// TTL index for automatic cleanup (kept 365 days)
// NOTE: If migrating from 30-day TTL, drop the old index first in MongoDB shell:
//   db.useractivitysessions.dropIndex("createdAt_1")
// Then restart the server to recreate with the new retention value.
const { SESSION_RETENTION_DAYS } = require('../config/complianceConfig');
UserActivitySessionSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: SESSION_RETENTION_DAYS * 24 * 60 * 60 } // configurable, default 365 days
);

// ==================== STATIC METHODS ====================

/**
 * Get or create an active session for a user
 * Called on each heartbeat
 * 
 * @param {ObjectId} userId - User ID
 * @param {string} userAgent - User agent string from request
 * @returns {Object} { session, isNew, activeTimeAdded }
 */
UserActivitySessionSchema.statics.processHeartbeat = async function(userId, userAgent = '') {
  const now = new Date();
  const sessionTimeoutMs = SESSION_TIMEOUT_MS;
  const idleThresholdMs = IDLE_THRESHOLD_MS;
  const heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS;
  
  const sessionDate = now.toISOString().split('T')[0]; // YYYY-MM-DD
  
  try {
    // Find user's most recent active or idle session
    let session = await this.findOne({
      userId,
      status: { $in: ['active', 'idle'] }
    }).sort({ lastHeartbeat: -1 });
    
    // Check if session should be ended
    if (session) {
      const timeSinceLastHeartbeat = now - session.lastHeartbeat;
      
      if (timeSinceLastHeartbeat > sessionTimeoutMs) {
        // End the old session
        session.status = 'ended';
        session.endedAt = new Date(session.lastHeartbeat.getTime() + idleThresholdMs);
        session.totalTimeMs = session.endedAt - session.startedAt;
        await session.save();
        
        logger.debug('Activity session ended due to timeout', {
          userId,
          sessionId: session._id,
          activeTimeMs: session.activeTimeMs
        });
        
        session = null; // Will create new session below
      }
    }
    
    // Create new session if needed
    if (!session) {
      const deviceType = detectDeviceType(userAgent);
      
      session = new this({
        userId,
        startedAt: now,
        lastHeartbeat: now,
        status: 'active',
        heartbeatCount: 1,
        activeTimeMs: 0, // First heartbeat doesn't add time
        deviceType,
        sessionDate
      });
      
      await session.save();
      
      logger.debug('New activity session created', {
        userId,
        sessionId: session._id,
        deviceType
      });
      
      return { session, isNew: true, activeTimeAdded: 0 };
    }
    
    // Update existing session
    const timeSinceLastHeartbeat = now - session.lastHeartbeat;
    let activeTimeAdded = 0;
    
    // Only count as active time if within idle threshold
    if (timeSinceLastHeartbeat <= idleThresholdMs) {
      activeTimeAdded = heartbeatIntervalMs;
      session.activeTimeMs += activeTimeAdded;
      session.status = 'active';
    } else {
      // User was idle but came back before session timeout
      session.status = 'active';
      // Don't add idle time to active time
    }
    
    session.lastHeartbeat = now;
    session.heartbeatCount += 1;
    
    await session.save();
    
    return { session, isNew: false, activeTimeAdded };
    
  } catch (error) {
    logger.error('Error processing heartbeat', {
      userId,
      error: error.message
    });
    throw error;
  }
};

/**
 * End all active sessions for a user (called on logout)
 * 
 * @param {ObjectId} userId - User ID
 */
UserActivitySessionSchema.statics.endUserSessions = async function(userId) {
  const now = new Date();
  
  try {
    const activeSessions = await this.find({
      userId,
      status: { $in: ['active', 'idle'] }
    });
    
    for (const session of activeSessions) {
      session.status = 'ended';
      session.endedAt = now;
      session.totalTimeMs = now - session.startedAt;
      await session.save();
    }
    
    logger.debug('User sessions ended on logout', {
      userId,
      sessionsEnded: activeSessions.length
    });
    
    return activeSessions.length;
    
  } catch (error) {
    logger.error('Error ending user sessions', {
      userId,
      error: error.message
    });
    throw error;
  }
};

/**
 * Get session statistics for a user within a date range
 * 
 * @param {ObjectId} userId - User ID
 * @param {Date} startDate - Start of range
 * @param {Date} endDate - End of range
 * @returns {Object} Statistics
 */
UserActivitySessionSchema.statics.getUserSessionStats = async function(userId, startDate, endDate) {
  try {
    const sessions = await this.find({
      userId,
      startedAt: { $gte: startDate, $lte: endDate }
    }).sort({ startedAt: -1 });
    
    const totalActiveTimeMs = sessions.reduce((sum, s) => sum + (s.activeTimeMs || 0), 0);
    const totalSessions = sessions.length;
    const avgSessionTimeMs = totalSessions > 0 ? totalActiveTimeMs / totalSessions : 0;
    
    return {
      totalActiveTimeMs,
      totalSessions,
      avgSessionTimeMs,
      sessions: sessions.slice(0, 10) // Return last 10 sessions for detail view
    };
    
  } catch (error) {
    logger.error('Error getting user session stats', {
      userId,
      error: error.message
    });
    throw error;
  }
};

// ==================== HELPER FUNCTIONS ====================

/**
 * Detect device type from user agent string
 */
function detectDeviceType(userAgent) {
  if (!userAgent) return 'unknown';
  
  const ua = userAgent.toLowerCase();
  
  if (/mobile|android|iphone|ipod|blackberry|windows phone/i.test(ua)) {
    return 'mobile';
  }
  if (/ipad|tablet|playbook|silk/i.test(ua)) {
    return 'tablet';
  }
  if (/windows|macintosh|linux/i.test(ua)) {
    return 'desktop';
  }
  
  return 'unknown';
}

// ==================== INSTANCE METHODS ====================

/**
 * End this session
 */
UserActivitySessionSchema.methods.endSession = async function() {
  if (this.status === 'ended') return this;
  
  const now = new Date();
  this.status = 'ended';
  this.endedAt = now;
  this.totalTimeMs = now - this.startedAt;
  
  await this.save();
  return this;
};

// ==================== SERIALIZATION ====================

UserActivitySessionSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.models.UserActivitySession || 
  mongoose.model('UserActivitySession', UserActivitySessionSchema);
