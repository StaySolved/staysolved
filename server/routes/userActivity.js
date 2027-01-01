// server/routes/userActivity.js
// User Activity Tracking - Heartbeat-based engagement tracking
// Provides real-time activity tracking and historical analytics
// Admin dashboard for users with MANAGE_USERS permission

const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, heartbeatLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { getDateRange, formatDurationMs } = require('../utils/statsHelpers');

const UserActivitySession = require('../models/UserActivitySession');
const UserActivitySummary = require('../models/UserActivitySummary');
const User = require('../models/User');
const Role = require('../models/Role');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');

// ==================== CONSTANTS ====================

const { HEARTBEAT_INTERVAL_MS, SESSION_TIMEOUT_MS } = require('../constants/time');

// ==================== HEARTBEAT ENDPOINT ====================

/**
 * POST /api/activity/heartbeat
 * Client sends this every 5 seconds while app is in foreground
 * No special permission required - all authenticated users can send heartbeats
 */
router.post('/heartbeat', [
  auth(), // Basic auth - all logged in users
  heartbeatLimiter
], catchAsync(async (req, res) => {
  const userId = req.user.id;
  const userAgent = req.get('User-Agent') || '';
  
  try {
    const { session, isNew } = await UserActivitySession.processHeartbeat(
      userId, 
      userAgent
    );
    
    // Don't log every heartbeat - too noisy
    // Only log new sessions
    if (isNew) {
      logger.info('New activity session started', {
        userId,
        sessionId: session._id,
        deviceType: session.deviceType
      });
      
      // Emit WebSocket event for new session (notify admin dashboards)
      const io = req.app.locals.io; // where server.js keeps it (app.get('io') was never set)
      if (io) {
        // Get user details for the notification
        const user = await User.findById(userId).select('name email');
        emitRealTimeUpdate(io, 'USER_ACTIVITY_SESSION_STARTED', {
          sessionId: session._id,
          userId,
          userName: user?.name,
          userEmail: user?.email,
          deviceType: session.deviceType,
          startedAt: session.startedAt
        }, 'activity_dashboard');
      }
    }
    
    responsePatterns.success(res, {
      sessionId: session._id,
      status: session.status,
      isNew,
      activeTimeMs: session.activeTimeMs,
      heartbeatCount: session.heartbeatCount
    }, null); // No message for heartbeats - keep response minimal
    
  } catch (error) {
    logger.error('Heartbeat processing failed', {
      userId,
      error: error.message
    });
    
    // Still return success to not interrupt client
    // Heartbeat failures should be silent
    responsePatterns.success(res, {
      status: 'error',
      retryAfter: HEARTBEAT_INTERVAL_MS
    });
  }
}));

/**
 * POST /api/activity/end-session
 * Client calls this on logout or when app goes to background for extended period
 */
router.post('/end-session', [
  auth()
], catchAsync(async (req, res) => {
  const userId = req.user.id;
  
  try {
    const sessionsEnded = await UserActivitySession.endUserSessions(userId);
    
    logger.info('Activity sessions ended by user', {
      userId,
      sessionsEnded
    });
    
    // Emit WebSocket event for session ended (notify admin dashboards)
    if (sessionsEnded > 0) {
      const io = req.app.locals.io; // where server.js keeps it (app.get('io') was never set)
      if (io) {
        const user = await User.findById(userId).select('name email');
        emitRealTimeUpdate(io, 'USER_ACTIVITY_SESSION_ENDED', {
          userId,
          userName: user?.name,
          userEmail: user?.email,
          sessionsEnded
        }, 'activity_dashboard');
      }
    }
    
    responsePatterns.success(res, {
      sessionsEnded
    }, 'Sessions ended successfully');
    
  } catch (error) {
    logger.error('Failed to end sessions', {
      userId,
      error: error.message
    });
    throw APIError.operationFailed('Failed to end activity sessions');
  }
}));

// ==================== USER'S OWN STATS ====================

/**
 * GET /api/activity/my-stats
 * Get current user's activity statistics
 */
router.get('/my-stats', [
  auth(),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const userId = req.user.id;
  const { dateRange = '30' } = req.query;
  const { startDate, endDate } = getDateRange(dateRange);
  
  try {
    // Get session stats
    const sessionStats = await UserActivitySession.getUserSessionStats(
      userId, 
      startDate, 
      endDate
    );
    
    // Get daily summaries for trend
    const dailySummaries = await UserActivitySummary.getUserSummaries(
      userId,
      startDate,
      endDate
    );
    
    // Calculate totals from summaries if available, otherwise from sessions
    const totalFromSummaries = dailySummaries.reduce(
      (sum, s) => sum + (s.totalActiveTimeMs || 0), 
      0
    );
    
    responsePatterns.success(res, {
      stats: {
        totalActiveTimeMs: totalFromSummaries || sessionStats.totalActiveTimeMs,
        totalActiveTimeFormatted: formatDurationMs(totalFromSummaries || sessionStats.totalActiveTimeMs),
        totalSessions: dailySummaries.reduce((sum, s) => sum + s.totalSessions, 0) || sessionStats.totalSessions,
        avgSessionTimeMs: sessionStats.avgSessionTimeMs,
        avgSessionTimeFormatted: formatDurationMs(sessionStats.avgSessionTimeMs),
        daysActive: dailySummaries.length
      },
      recentSessions: sessionStats.sessions,
      dailyTrend: dailySummaries.map(s => ({
        date: s.dateString,
        activeTimeMs: s.totalActiveTimeMs,
        activeTimeFormatted: formatDurationMs(s.totalActiveTimeMs),
        sessions: s.totalSessions
      })),
      filters: {
        dateRange,
        startDate: startDate?.toISOString(),
        endDate: endDate.toISOString()
      }
    }, 'Activity stats retrieved');
    
  } catch (error) {
    logger.error('Failed to get user activity stats', {
      userId,
      error: error.message
    });
    throw APIError.operationFailed('Failed to retrieve activity statistics');
  }
}));

// ==================== ADMIN ENDPOINTS (MANAGE_USERS ONLY) ====================

/**
 * GET /api/activity/admin/summary
 * Get overall activity summary for all users
 * MANAGE_USERS only
 */
// Admins see per-person activity only when the plant switched it on.
// Heartbeats above keep running either way: the idle sign-out needs them.
router.use('/admin', require('../services/plantSettingsService').requireOption('activityStats', 'Per-person activity and stats are switched off for this plant (Plant Settings)'));

router.get('/admin/summary', [
  auth(['MANAGE_USERS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { dateRange = '30' } = req.query;
  const { startDate, endDate } = getDateRange(dateRange);
  
  try {
    // Get daily trends from summaries
    const dailyTrends = await UserActivitySummary.getDailyTrends(startDate, endDate);
    
    // Get currently active sessions (real-time)
    const activeSessions = await UserActivitySession.find({
      status: 'active',
      lastHeartbeat: { $gte: new Date(Date.now() - SESSION_TIMEOUT_MS) }
    }).populate('userId', 'name email');
    
    // ALSO get session stats from UserActivitySession for the date range
    // This includes BOTH completed and ongoing sessions for accurate totals
    const sessionStatsFromSessions = await UserActivitySession.aggregate([
      {
        $match: {
          startedAt: { $gte: startDate, $lte: endDate }
        }
      },
      {
        $group: {
          _id: '$userId',
          totalActiveTimeMs: { $sum: '$activeTimeMs' },
          totalSessions: { $sum: 1 },
          totalHeartbeats: { $sum: '$heartbeatCount' },
          lastActivityAt: { $max: '$lastHeartbeat' },
          deviceBreakdown: { $push: '$deviceType' },
          uniqueDates: { $addToSet: '$sessionDate' } // Collect unique session dates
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
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'roles',
          localField: 'user.dynamicRole',
          foreignField: '_id',
          as: 'role'
        }
      },
      { $unwind: { path: '$role', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          userId: '$_id',
          userName: '$user.name',
          userEmail: '$user.email',
          userRole: '$role.name',
          userRoleId: '$role._id',
          totalActiveTimeMs: 1,
          totalSessions: 1,
          totalHeartbeats: 1,
          lastActivityAt: 1,
          devices: '$deviceBreakdown',
          daysActive: { $size: '$uniqueDates' } // Count unique dates
        }
      },
      { $sort: { totalActiveTimeMs: -1 } }
    ]);
    
    // Calculate summary metrics from SESSION data (more accurate for real-time)
    const totalActiveTimeMs = sessionStatsFromSessions.reduce((sum, u) => sum + (u.totalActiveTimeMs || 0), 0);
    const totalSessions = sessionStatsFromSessions.reduce((sum, u) => sum + (u.totalSessions || 0), 0);
    const activeUsers = sessionStatsFromSessions.length;
    const avgTimePerUser = activeUsers > 0 ? totalActiveTimeMs / activeUsers : 0;
    
    // Get total registered users for comparison
    const totalUsers = await User.countDocuments({ deletedAt: null });
    
    // Get available roles for filtering
    const availableRoles = await Role.find({ deletedAt: null })
      .select('_id name')
      .sort({ name: 1 });
    
    // Get users with activity to determine inactive users
    const userIdsWithActivity = sessionStatsFromSessions.map(u => u.userId);
    
    // Get users who have NEVER had any activity session
    const neverActiveUserDocs = await User.find({
      deletedAt: null,
      _id: { $nin: userIdsWithActivity }
    }).select('name email createdAt').populate('dynamicRole', 'name');
    
    // PII minimized — no emails in aggregate views
    const neverActiveUsers = neverActiveUserDocs.map(u => ({
      userId: u._id,
      userName: u.name,
      userRole: u.dynamicRole?.name || 'No Role',
      userRoleId: u.dynamicRole?._id,
      accountCreatedAt: u.createdAt,
      neverActive: true
    }));

    // Calculate inactive users (users with activity but not in last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const inactiveUsers = sessionStatsFromSessions
      .filter(u => u.lastActivityAt && u.lastActivityAt < sevenDaysAgo)
      .map(u => ({
        userId: u.userId,
        userName: u.userName,
        userRole: u.userRole || 'No Role',
        userRoleId: u.userRoleId,
        lastActivityAt: u.lastActivityAt,
        daysSinceActive: Math.floor((Date.now() - new Date(u.lastActivityAt).getTime()) / (1000 * 60 * 60 * 24))
      }));
    
    // Total inactive count includes both never active and inactive users
    const inactiveUserCount = inactiveUsers.length + neverActiveUsers.length;
    
    // Get login statistics - users who haven't logged in recently
    const loginStats = await User.aggregate([
      { $match: { deletedAt: null } },
      {
        $lookup: {
          from: 'roles',
          localField: 'dynamicRole',
          foreignField: '_id',
          as: 'roleData'
        }
      },
      { $unwind: { path: '$roleData', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          name: 1,
          email: 1,
          lastLoginAt: 1,
          loginCount: 1,
          userRole: '$roleData.name',
          userRoleId: '$roleData._id',
          daysSinceLogin: {
            $cond: {
              if: { $ifNull: ['$lastLoginAt', false] },
              then: {
                $divide: [
                  { $subtract: [new Date(), '$lastLoginAt'] },
                  1000 * 60 * 60 * 24
                ]
              },
              else: null
            }
          }
        }
      },
      { $sort: { lastLoginAt: 1 } } // Oldest logins first
    ]);
    
    // Users who haven't logged in for 7+ days (or never logged in)
    // PII minimized — no emails in stale login list
    const staleLoginUsers = loginStats
      .filter(u => u.daysSinceLogin === null || u.daysSinceLogin >= 7)
      .map(u => ({
        userId: u._id,
        userName: u.name,
        userRole: u.userRole || 'No Role',
        userRoleId: u.userRoleId,
        lastLoginAt: u.lastLoginAt,
        daysSinceLogin: u.daysSinceLogin !== null ? Math.floor(u.daysSinceLogin) : null,
        neverLoggedIn: u.lastLoginAt === null || u.lastLoginAt === undefined,
        loginCount: u.loginCount || 0
      }));
    
    // Calculate average days since last login (excluding never logged in)
    const usersWithLogins = loginStats.filter(u => u.daysSinceLogin !== null);
    const avgDaysSinceLogin = usersWithLogins.length > 0
      ? usersWithLogins.reduce((sum, u) => sum + u.daysSinceLogin, 0) / usersWithLogins.length
      : 0;
    
    // Format user stats from sessions (PII minimized — no emails in rankings)
    const formattedUserStats = sessionStatsFromSessions.map(u => ({
      userId: u.userId,
      userName: u.userName,
      userRole: u.userRole || 'No Role',
      userRoleId: u.userRoleId,
      totalActiveTimeMs: u.totalActiveTimeMs || 0,
      totalActiveTimeFormatted: formatDurationMs(u.totalActiveTimeMs || 0),
      totalSessions: u.totalSessions || 0,
      totalHeartbeats: u.totalHeartbeats || 0,
      lastActivityAt: u.lastActivityAt,
      daysActive: u.daysActive || 0, // From aggregation
      deviceBreakdown: {
        desktop: (u.devices || []).filter(d => d === 'desktop').length,
        mobile: (u.devices || []).filter(d => d === 'mobile').length,
        tablet: (u.devices || []).filter(d => d === 'tablet').length,
        unknown: (u.devices || []).filter(d => d === 'unknown').length
      }
    }));

    // Audit trail: track admin access to user activity data
    auditLog(req, {
      action: 'VIEW',
      category: 'analytics',
      entityType: 'UserActivitySummary',
      entityName: 'Admin Activity Dashboard',
      after: { dateRange, activeUsers, totalUsers, usersInResponse: formattedUserStats.length }
    });

    responsePatterns.success(res, {
      summary: {
        totalActiveTimeMs,
        totalActiveTimeFormatted: formatDurationMs(totalActiveTimeMs),
        totalSessions,
        activeUsers,
        totalUsers,
        adoptionRate: totalUsers > 0 ? ((activeUsers / totalUsers) * 100).toFixed(1) : 0,
        avgTimePerUserMs: avgTimePerUser,
        avgTimePerUserFormatted: formatDurationMs(avgTimePerUser),
        currentlyActive: activeSessions.length,
        inactiveUserCount, // Now includes both inactive AND never active
        // Login stats
        staleLoginCount: staleLoginUsers.length,
        avgDaysSinceLogin: Math.round(avgDaysSinceLogin * 10) / 10 // Round to 1 decimal
      },
      userStats: formattedUserStats,
      dailyTrends: dailyTrends.map(d => ({
        ...d,
        totalActiveTimeFormatted: formatDurationMs(d.totalActiveTimeMs),
        avgSessionTimeFormatted: formatDurationMs(d.avgSessionTimeMs)
      })),
      inactiveUsers: inactiveUsers.slice(0, 20), // Users with activity but not in 7+ days
      neverActiveUsers: neverActiveUsers.slice(0, 20), // Users who have never used the app
      staleLoginUsers: staleLoginUsers.slice(0, 20), // Users who haven't logged in recently
      currentlyActive: activeSessions.map(s => ({
        sessionId: s._id,
        userId: s.userId?._id,
        userName: s.userId?.name,
        startedAt: s.startedAt,
        activeTimeMs: s.activeTimeMs,
        activeTimeFormatted: formatDurationMs(s.activeTimeMs),
        deviceType: s.deviceType
      })),
      availableRoles: availableRoles.map(r => ({ id: r._id, name: r.name })),
      filters: {
        dateRange,
        startDate: startDate?.toISOString(),
        endDate: endDate.toISOString()
      }
    }, 'Admin activity summary retrieved');
    
  } catch (error) {
    logger.error('Failed to get admin activity summary', {
      userId: req.user.id,
      error: error.message
    });
    throw APIError.operationFailed('Failed to retrieve activity summary');
  }
}));

/**
 * GET /api/activity/admin/user/:userId
 * Get detailed activity for a specific user
 * MANAGE_USERS only
 */
router.get('/admin/user/:userId', [
  auth(['MANAGE_USERS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { userId } = req.params;
  const { dateRange = '30' } = req.query;
  const { startDate, endDate } = getDateRange(dateRange);
  
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw APIError.validation('Invalid user ID');
  }
  
  try {
    // Get user info
    const user = await User.findById(userId)
      .select('name email deletedAt')
      .populate('dynamicRole', 'name key');
    
    if (!user) {
      throw APIError.notFound('User not found');
    }
    
    // Get session stats
    const sessionStats = await UserActivitySession.getUserSessionStats(
      userId,
      startDate,
      endDate
    );
    
    // Get daily summaries
    const dailySummaries = await UserActivitySummary.getUserSummaries(
      userId,
      startDate,
      endDate
    );
    
    // Get recent sessions with more detail
    const recentSessions = await UserActivitySession.find({
      userId,
      startedAt: { $gte: startDate, $lte: endDate }
    })
      .sort({ startedAt: -1 })
      .limit(20);

    // Audit trail: track admin viewing specific user's activity
    auditLog(req, {
      action: 'VIEW',
      category: 'analytics',
      entityType: 'UserActivity',
      entityId: user._id,
      entityName: user.name,
      after: { dateRange, requestedBy: req.user.id }
    });

    responsePatterns.success(res, {
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isActive: !user.deletedAt,
        role: user.dynamicRole?.name || 'No Role'
      },
      stats: {
        totalActiveTimeMs: sessionStats.totalActiveTimeMs,
        totalActiveTimeFormatted: formatDurationMs(sessionStats.totalActiveTimeMs),
        totalSessions: sessionStats.totalSessions,
        avgSessionTimeMs: sessionStats.avgSessionTimeMs,
        avgSessionTimeFormatted: formatDurationMs(sessionStats.avgSessionTimeMs),
        daysActive: dailySummaries.length
      },
      dailyTrend: dailySummaries.map(s => ({
        date: s.dateString,
        activeTimeMs: s.totalActiveTimeMs,
        activeTimeFormatted: formatDurationMs(s.totalActiveTimeMs),
        sessions: s.totalSessions,
        deviceBreakdown: s.deviceBreakdown
      })),
      recentSessions: recentSessions.map(s => ({
        sessionId: s._id,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        status: s.status,
        activeTimeMs: s.activeTimeMs,
        activeTimeFormatted: formatDurationMs(s.activeTimeMs),
        heartbeatCount: s.heartbeatCount,
        deviceType: s.deviceType
      })),
      filters: {
        dateRange,
        startDate: startDate?.toISOString(),
        endDate: endDate.toISOString()
      }
    }, 'User activity details retrieved');
    
  } catch (error) {
    if (error.isApiError) throw error;
    
    logger.error('Failed to get user activity details', {
      targetUserId: userId,
      requesterId: req.user.id,
      error: error.message
    });
    throw APIError.operationFailed('Failed to retrieve user activity details');
  }
}));

/**
 * GET /api/activity/admin/inactive
 * Get list of inactive users
 * MANAGE_USERS only
 */
router.get('/admin/inactive', [
  auth(['MANAGE_USERS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { days = 7 } = req.query;
  const inactiveDays = parseInt(days) || 7;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - inactiveDays);
  
  try {
    // Get users with their last activity from SESSIONS (more accurate than summaries)
    const usersWithActivity = await UserActivitySession.aggregate([
      {
        $group: {
          _id: '$userId',
          lastActivityAt: { $max: '$lastHeartbeat' },
          totalSessions: { $sum: 1 }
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
          'user.deletedAt': null
        }
      },
      {
        $project: {
          userId: '$_id',
          userName: '$user.name',
          userEmail: '$user.email',
          lastActivityAt: 1,
          totalSessions: 1,
          daysSinceActive: {
            $divide: [
              { $subtract: [new Date(), '$lastActivityAt'] },
              1000 * 60 * 60 * 24
            ]
          }
        }
      }
    ]);
    
    // Filter to get users who haven't been active in X days
    const inactiveUsers = usersWithActivity
      .filter(u => u.lastActivityAt < cutoffDate)
      .sort((a, b) => a.lastActivityAt - b.lastActivityAt);
    
    // Get IDs of users who have had any activity
    const activeUserIds = usersWithActivity.map(u => u.userId);
    
    // Get users who have NEVER had any activity session
    const allActiveUsers = await User.find({
      deletedAt: null,
      _id: { $nin: activeUserIds }
    }).select('name email createdAt').populate('dynamicRole', 'name');
    
    const neverActiveUsers = allActiveUsers.map(u => ({
      userId: u._id,
      userName: u.name,
      userEmail: u.email,
      role: u.dynamicRole?.name || 'No Role',
      accountCreatedAt: u.createdAt,
      neverActive: true
    }));
    
    // Audit trail: track admin viewing inactive users
    auditLog(req, {
      action: 'VIEW',
      category: 'analytics',
      entityType: 'InactiveUsers',
      entityName: `Inactive users (${inactiveDays}+ days)`,
      after: { thresholdDays: inactiveDays, inactiveCount: inactiveUsers.length, neverActiveCount: neverActiveUsers.length }
    });

    responsePatterns.success(res, {
      inactiveUsers: inactiveUsers.map(u => ({
        userId: u.userId,
        userName: u.userName,
        lastActivityAt: u.lastActivityAt,
        daysSinceActive: Math.floor(u.daysSinceActive),
        totalSessions: u.totalSessions
      })),
      neverActiveUsers,
      summary: {
        inactiveCount: inactiveUsers.length,
        neverActiveCount: neverActiveUsers.length,
        totalConcern: inactiveUsers.length + neverActiveUsers.length,
        thresholdDays: inactiveDays
      }
    }, 'Inactive users retrieved');
    
  } catch (error) {
    logger.error('Failed to get inactive users', {
      error: error.message
    });
    throw APIError.operationFailed('Failed to retrieve inactive users');
  }
}));

/**
 * POST /api/activity/admin/aggregate
 * Manually trigger aggregation of session data into summaries
 * Useful for backfilling or testing
 * MANAGE_USERS only
 */
router.post('/admin/aggregate', [
  auth(['MANAGE_USERS'])
], catchAsync(async (req, res) => {
  const { dateString } = req.body; // Optional specific date to aggregate
  
  try {
    let targetDate;
    if (dateString) {
      targetDate = dateString;
    } else {
      // Default to yesterday
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      targetDate = yesterday.toISOString().split('T')[0];
    }
    
    // Get all sessions for that date
    const sessions = await UserActivitySession.find({
      sessionDate: targetDate
    });
    
    // Group by user
    const userSessions = {};
    for (const session of sessions) {
      const uid = session.userId.toString();
      if (!userSessions[uid]) {
        userSessions[uid] = [];
      }
      userSessions[uid].push(session);
    }
    
    // Aggregate each user's sessions
    const results = [];
    for (const [userId, userSessionList] of Object.entries(userSessions)) {
      const sessionData = {
        totalActiveTimeMs: userSessionList.reduce((sum, s) => sum + (s.activeTimeMs || 0), 0),
        totalSessions: userSessionList.length,
        totalHeartbeats: userSessionList.reduce((sum, s) => sum + (s.heartbeatCount || 0), 0),
        firstActivityAt: new Date(Math.min(...userSessionList.map(s => s.startedAt))),
        lastActivityAt: new Date(Math.max(...userSessionList.map(s => s.lastHeartbeat))),
        deviceBreakdown: {
          desktop: userSessionList.filter(s => s.deviceType === 'desktop').length,
          mobile: userSessionList.filter(s => s.deviceType === 'mobile').length,
          tablet: userSessionList.filter(s => s.deviceType === 'tablet').length,
          unknown: userSessionList.filter(s => s.deviceType === 'unknown').length
        },
        avgSessionTimeMs: userSessionList.reduce((sum, s) => sum + (s.activeTimeMs || 0), 0) / userSessionList.length,
        longestSessionMs: Math.max(...userSessionList.map(s => s.activeTimeMs || 0))
      };
      
      const summary = await UserActivitySummary.updateDailySummary(
        userId,
        targetDate,
        sessionData
      );
      
      results.push({
        userId,
        dateString: targetDate,
        totalActiveTimeMs: summary.totalActiveTimeMs,
        totalSessions: summary.totalSessions
      });
    }
    
    logger.info('Manual aggregation completed', {
      triggeredBy: req.user.id,
      targetDate,
      usersProcessed: results.length
    });

    // Audit trail: critical write operation on activity data
    auditLog(req, {
      action: 'UPDATE',
      category: 'analytics',
      entityType: 'UserActivitySummary',
      entityName: `Manual aggregation for ${targetDate}`,
      after: { targetDate, usersProcessed: results.length }
    });

    responsePatterns.success(res, {
      dateProcessed: targetDate,
      usersProcessed: results.length,
      results
    }, 'Aggregation completed successfully');
    
  } catch (error) {
    logger.error('Manual aggregation failed', {
      error: error.message
    });
    throw APIError.operationFailed('Failed to run aggregation');
  }
}));

module.exports = router;
