// server/routes/userStats.js
// User Performance Stats - Issues reporting and resolution statistics
// Provides stats for current user and their direct reports
// An administrator can see ALL users (same pattern as Training Reports)

const { holdsPermission } = require('../config/permissions');
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { getDateRange } = require('../utils/statsHelpers');

const User = require('../models/User');
const Issue = require('../models/Issue');

// ==================== HELPER FUNCTIONS ====================

/**
 * Calculate user stats from aggregation results
 * 
 * STATS CALCULATION EXPLANATION:
 * 
 * 1. issuesReported: Count of Issue documents where createdBy === userId
 *    - Simple countDocuments query on Issue collection
 * 
 * 2. issuesResolved: Count of Issue documents where:
 *    - resolvedBy array contains userId (user participated in resolution)
 *    - status === 'resolved'
 *    - Note: resolvedBy is an array because multiple technicians can work on an issue
 * 
 * 3. qualityIssuesResolved: Same as issuesResolved but with additional filter:
 *    - isQualityRelated === true
 *    - This field is set when the reported problem is quality-related
 * 
 * 4. avgResolutionTimeMs: Average time from issue creation to resolution
 *    - Calculated as: resolvedAt - createdAt (in milliseconds)
 *    - Only for issues where user is in resolvedBy array
 *    - Uses MongoDB aggregation to compute $avg of the difference
 * 
 * @param {string} userId - User ID to calculate stats for
 * @param {Date|null} startDate - Start date filter (null for all time)
 * @param {Date} endDate - End date filter
 * @returns {Object} User statistics
 */
const calculateUserStats = async (userId, startDate, endDate) => {
  const userObjectId = new mongoose.Types.ObjectId(userId);
  
  // Build date match condition
  const dateMatch = startDate 
    ? { createdAt: { $gte: startDate, $lte: endDate } }
    : { createdAt: { $lte: endDate } };
  
  // 1. Issues Reported Count
  // Query: Find all issues created by this user within date range
  const issuesReported = await Issue.countDocuments({
    createdBy: userObjectId,
    ...dateMatch
  });
  
  // 2. Issues Resolved Count
  // Query: Find all resolved issues where this user is in the resolvedBy array
  // Note: resolvedBy is an array - MongoDB $in or direct match works on arrays
  const issuesResolved = await Issue.countDocuments({
    resolvedBy: userObjectId,
    status: 'resolved',
    ...dateMatch
  });
  
  // 3. Quality Issues Resolved Count
  // Query: Same as above but with isQualityRelated filter
  const qualityIssuesResolved = await Issue.countDocuments({
    resolvedBy: userObjectId,
    status: 'resolved',
    isQualityRelated: true,
    ...dateMatch
  });
  
  // 4. Average Resolution Time (in milliseconds)
  // Aggregation pipeline:
  // - Match resolved issues where user is in resolvedBy
  // - Project the time difference: resolvedAt - createdAt
  // - Group to calculate average, min, max
  const resolutionTimeResult = await Issue.aggregate([
    {
      $match: {
        resolvedBy: userObjectId,
        status: 'resolved',
        resolvedAt: { $exists: true },
        ...dateMatch
      }
    },
    {
      $project: {
        resolutionTime: { $subtract: ['$resolvedAt', '$createdAt'] }
      }
    },
    {
      $group: {
        _id: null,
        avgResolutionTime: { $avg: '$resolutionTime' },
        minResolutionTime: { $min: '$resolutionTime' },
        maxResolutionTime: { $max: '$resolutionTime' },
        totalResolved: { $sum: 1 }
      }
    }
  ]);
  
  const resolutionStats = resolutionTimeResult[0] || {
    avgResolutionTime: null,
    minResolutionTime: null,
    maxResolutionTime: null,
    totalResolved: 0
  };
  
  return {
    issuesReported,
    issuesResolved,
    qualityIssuesResolved,
    avgResolutionTimeMs: resolutionStats.avgResolutionTime,
    minResolutionTimeMs: resolutionStats.minResolutionTime,
    maxResolutionTimeMs: resolutionStats.maxResolutionTime
  };
};

/**
 * Calculate rankings for all users in a given time period
 * 
 * RANKING CALCULATION EXPLANATION:
 * 
 * reportedRankings:
 * - Aggregation groups all issues by createdBy field
 * - Counts issues per user
 * - Sorts descending (most issues first)
 * - User's rank = their position in this sorted array + 1
 * 
 * resolvedRankings:
 * - First unwinds the resolvedBy array (since multiple users can resolve)
 * - This creates one document per resolver per issue
 * - Groups by the unwound resolvedBy value
 * - Counts how many times each user appears
 * - Sorts descending
 * 
 * @param {Date|null} startDate - Start date filter
 * @param {Date} endDate - End date filter
 * @returns {Object} { reportedRankings, resolvedRankings }
 */
const calculateRankings = async (startDate, endDate) => {
  const dateMatch = startDate 
    ? { createdAt: { $gte: startDate, $lte: endDate } }
    : { createdAt: { $lte: endDate } };
  
  // Ranking for issues reported
  // Groups by createdBy, counts, sorts by count descending
  const reportedRankings = await Issue.aggregate([
    { $match: dateMatch },
    {
      $group: {
        _id: '$createdBy',
        count: { $sum: 1 }
      }
    },
    { $sort: { count: -1 } }
  ]);
  
  // Ranking for issues resolved
  // Unwinds resolvedBy array because it's an array field
  // This means if 2 users resolved an issue, both get credit
  const resolvedRankings = await Issue.aggregate([
    { 
      $match: { 
        status: 'resolved',
        ...dateMatch 
      } 
    },
    { $unwind: '$resolvedBy' },
    {
      $group: {
        _id: '$resolvedBy',
        count: { $sum: 1 }
      }
    },
    { $sort: { count: -1 } }
  ]);
  
  return { reportedRankings, resolvedRankings };
};

/**
 * The people who report to a person (services/peopleService.js): the ones set to report to
 * them, and the ones with nobody set in a role under theirs who share their crew or an area.
 * A role alone decides nothing: four supervisors who share a role do not each see every
 * operator's statistics.
 * @param {string} userId
 * @returns {Promise<object[]>} people with their role's name
 */
const getDirectReports = userId => require('../services/peopleService').reportsOf(userId);

/**
 * Get viewable users for the stats page
 * Similar pattern to Training Reports - an administrator gets the admin view
 * 
 * @param {string} viewerId - The ID of the user trying to view stats
 * @returns {Promise<{users: Object[], isAdmin: boolean}>}
 */
const getViewableUsers = async (viewerId) => {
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
      });
    
    if (!viewer) {
      return { users: [], isAdmin: false };
    }
    
    // An administrator can see everyone
    const viewerPermissions = viewer.allPermissions || [];
    if (holdsPermission(viewerPermissions, 'SUPER_ADMIN')) {
      const allUsers = await User.find({ deletedAt: null })
        .populate('dynamicRole', 'name key')
        .select('_id name email dynamicRole')
        .sort({ name: 1 });
      
      logger.info('HR admin accessing user stats - returning all users', {
        viewerId,
        totalUsers: allUsers.length
      });
      
      return {
        users: allUsers,
        isAdmin: true
      };
    }
    
    // Otherwise, return direct reports only
    const directReports = await getDirectReports(viewerId);
    
    return {
      users: directReports,
      isAdmin: false
    };
  } catch (error) {
    logger.error('Error getting viewable users for stats', { viewerId, error: error.message });
    return { users: [], isAdmin: false };
  }
};

// ==================== ROUTES ====================

/**
 * GET /api/user-stats/my-stats
 * Get current user's performance statistics
 * 
 * Query Parameters:
 * - dateRange: '7', '30', '90', '365', or 'all' (default: '30')
 * 
 * Returns:
 * - User's own stats with rankings
 */
router.get('/my-stats', [
  auth(['VIEW_USER_STATS']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { dateRange = '30' } = req.query;
  const userId = req.user.id;
  
  const { startDate, endDate } = getDateRange(dateRange);
  
  // Get user info
  const user = await User.findById(userId)
    .select('name email')
    .populate('dynamicRole', 'name key');
  
  if (!user) {
    throw APIError.notFound('User not found');
  }
  
  // Calculate stats
  const stats = await calculateUserStats(userId, startDate, endDate);
  
  // Calculate rankings
  const { reportedRankings, resolvedRankings } = await calculateRankings(startDate, endDate);
  
  // Find user's rank positions
  const reportedRank = reportedRankings.findIndex(r => r._id.toString() === userId) + 1;
  const resolvedRank = resolvedRankings.findIndex(r => r._id.toString() === userId) + 1;
  
  logger.info('User stats retrieved', {
    userId,
    dateRange,
    stats
  });

  // Audit trail: track who viewed performance data
  auditLog(req, {
    action: 'VIEW',
    category: 'analytics',
    entityType: 'UserStats',
    entityId: user._id,
    entityName: user.name,
    after: { dateRange }
  });

  responsePatterns.success(res, {
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.dynamicRole?.name || 'No Role'
    },
    stats: {
      ...stats,
      reportedRank: reportedRank || null,
      totalUsersReported: reportedRankings.length,
      resolvedRank: resolvedRank || null,
      totalUsersResolved: resolvedRankings.length
    },
    filters: {
      dateRange,
      startDate: startDate?.toISOString() || null,
      endDate: endDate.toISOString()
    }
  }, 'User statistics retrieved successfully');
}));

/**
 * GET /api/user-stats/team-stats
 * Get performance statistics for current user and their direct reports (or all users for admins)
 * 
 * Query Parameters:
 * - dateRange: '7', '30', '90', '365', or 'all' (default: '30')
 * - roleId: Filter by role ID (optional, only for admin view)
 * - sortBy: 'name', 'issuesReported', 'issuesResolved', 'qualityIssuesResolved' (default: 'name')
 * - sortOrder: 'asc' or 'desc' (default: 'asc' for name, 'desc' for stats)
 * 
 * Returns:
 * - Current user's stats
 * - Array of direct reports (or all users for admins) with their stats
 * - isAdmin flag
 * - Available roles for filtering
 */
router.get('/team-stats', [
  auth(['VIEW_USER_STATS']),
  require('../services/plantSettingsService').requireOption('activityStats', 'Per-person activity and stats are switched off for this plant (Plant Settings)'),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { 
    dateRange = '30', 
    roleId = 'all',
    sortBy = 'name',
    sortOrder
  } = req.query;
  const userId = req.user.id;
  
  const { startDate, endDate } = getDateRange(dateRange);
  
  // Get current user info
  const currentUser = await User.findById(userId)
    .select('name email')
    .populate('dynamicRole', 'name key');
  
  if (!currentUser) {
    throw APIError.notFound('User not found');
  }
  
  // Get viewable users (direct reports or all users for admins)
  const { users: viewableUsers, isAdmin } = await getViewableUsers(userId);
  
  // Apply role filter if specified and in admin view
  let filteredUsers = viewableUsers;
  if (isAdmin && roleId && roleId !== 'all') {
    filteredUsers = viewableUsers.filter(u => 
      u.dynamicRole?._id?.toString() === roleId
    );
  }
  
  // Calculate rankings (we'll use these for all users)
  const { reportedRankings, resolvedRankings } = await calculateRankings(startDate, endDate);
  
  // Helper to get rank for a user
  const getUserRanks = (uid) => {
    const uidStr = uid.toString();
    const reportedRank = reportedRankings.findIndex(r => r._id.toString() === uidStr) + 1;
    const resolvedRank = resolvedRankings.findIndex(r => r._id.toString() === uidStr) + 1;
    return {
      reportedRank: reportedRank || null,
      resolvedRank: resolvedRank || null
    };
  };
  
  // Calculate stats for current user
  const currentUserStats = await calculateUserStats(userId, startDate, endDate);
  const currentUserRanks = getUserRanks(userId);
  
  // Calculate stats for each viewable user
  const userStatsPromises = filteredUsers.map(async (report) => {
    const stats = await calculateUserStats(report._id.toString(), startDate, endDate);
    const ranks = getUserRanks(report._id);
    
    return {
      user: {
        _id: report._id,
        name: report.name,
        email: report.email,
        role: report.dynamicRole?.name || 'No Role',
        roleId: report.dynamicRole?._id?.toString() || null
      },
      stats: {
        ...stats,
        ...ranks
      }
    };
  });
  
  let userStats = await Promise.all(userStatsPromises);
  
  // Apply sorting
  const effectiveSortOrder = sortOrder || (sortBy === 'name' ? 'asc' : 'desc');
  
  userStats.sort((a, b) => {
    let comparison = 0;
    
    switch (sortBy) {
      case 'issuesReported':
        comparison = a.stats.issuesReported - b.stats.issuesReported;
        break;
      case 'issuesResolved':
        comparison = a.stats.issuesResolved - b.stats.issuesResolved;
        break;
      case 'qualityIssuesResolved':
        comparison = a.stats.qualityIssuesResolved - b.stats.qualityIssuesResolved;
        break;
      case 'name':
      default:
        comparison = a.user.name.localeCompare(b.user.name);
        break;
    }
    
    return effectiveSortOrder === 'desc' ? -comparison : comparison;
  });
  
  // Extract unique roles from viewable users for the filter dropdown
  const availableRoles = [];
  const roleMap = new Map();
  viewableUsers.forEach(u => {
    if (u.dynamicRole?._id && u.dynamicRole?.name) {
      const roleIdStr = u.dynamicRole._id.toString();
      if (!roleMap.has(roleIdStr)) {
        roleMap.set(roleIdStr, u.dynamicRole.name);
        availableRoles.push({
          id: roleIdStr,
          name: u.dynamicRole.name
        });
      }
    }
  });
  availableRoles.sort((a, b) => a.name.localeCompare(b.name));
  
  logger.info('Team stats retrieved', {
    userId,
    dateRange,
    isAdmin,
    roleFilter: roleId,
    sortBy,
    sortOrder: effectiveSortOrder,
    totalUsers: filteredUsers.length
  });

  // Audit trail: track who viewed team/all-user performance data
  auditLog(req, {
    action: 'VIEW',
    category: 'analytics',
    entityType: 'TeamStats',
    entityName: isAdmin ? 'All Users (Admin View)' : 'Direct Reports',
    after: { dateRange, roleFilter: roleId, isAdmin, usersViewed: filteredUsers.length }
  });

  responsePatterns.success(res, {
    currentUser: {
      user: {
        _id: currentUser._id,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.dynamicRole?.name || 'No Role'
      },
      stats: {
        ...currentUserStats,
        ...currentUserRanks,
        totalUsersReported: reportedRankings.length,
        totalUsersResolved: resolvedRankings.length
      }
    },
    directReports: userStats,
    isAdmin,
    availableRoles,
    summary: {
      totalDirectReports: filteredUsers.length,
      totalViewableUsers: viewableUsers.length,
      totalUsersReported: reportedRankings.length,
      totalUsersResolved: resolvedRankings.length
    },
    filters: {
      dateRange,
      roleId,
      sortBy,
      sortOrder: effectiveSortOrder,
      startDate: startDate?.toISOString() || null,
      endDate: endDate.toISOString()
    }
  }, 'Team statistics retrieved successfully');
}));

/**
 * GET /api/user-stats/user/:userId
 * Get performance statistics for a specific user
 * Requires VIEW_USERS permission or user must be a direct report
 * 
 * Query Parameters:
 * - dateRange: '7', '30', '90', '365', or 'all' (default: '30')
 */
router.get('/user/:userId', [
  auth(['VIEW_USER_STATS']),
  require('../services/plantSettingsService').requireOption('activityStats', 'Per-person activity and stats are switched off for this plant (Plant Settings)'),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { dateRange = '30' } = req.query;
  const targetUserId = req.params.userId;
  const requesterId = req.user.id;
  
  // Validate target user ID
  if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
    throw APIError.validation('Invalid user ID');
  }
  
  // Check authorization: must be self, an administrator, or target is direct report
  const requester = await User.findById(requesterId)
    .populate({
      path: 'dynamicRole',
      populate: { path: 'permissions' }
    })
    .populate({
      path: 'additionalRoles',
      populate: { path: 'permissions' }
    });
  
  const requesterPermissions = requester?.allPermissions || [];
  const seesEveryone = holdsPermission(requesterPermissions, 'SUPER_ADMIN');
  const isSelf = targetUserId === requesterId;
  
  if (!seesEveryone && !isSelf) {
    // Check if target is a direct report
    const directReports = await getDirectReports(requesterId);
    const isDirectReport = directReports.some(r => r._id.toString() === targetUserId);
    
    if (!isDirectReport) {
      throw APIError.forbidden('You can only view stats for yourself or your direct reports');
    }
  }
  
  const { startDate, endDate } = getDateRange(dateRange);
  
  // Get target user info
  const targetUser = await User.findById(targetUserId)
    .select('name email')
    .populate('dynamicRole', 'name key');
  
  if (!targetUser) {
    throw APIError.notFound('User not found');
  }
  
  // Calculate stats
  const stats = await calculateUserStats(targetUserId, startDate, endDate);
  
  // Calculate rankings
  const { reportedRankings, resolvedRankings } = await calculateRankings(startDate, endDate);
  
  const reportedRank = reportedRankings.findIndex(r => r._id.toString() === targetUserId) + 1;
  const resolvedRank = resolvedRankings.findIndex(r => r._id.toString() === targetUserId) + 1;
  
  logger.info('User stats retrieved by other user', {
    requesterId,
    targetUserId,
    dateRange
  });

  // Audit trail: track who viewed a specific user's performance data
  auditLog(req, {
    action: 'VIEW',
    category: 'analytics',
    entityType: 'UserStats',
    entityId: targetUser._id,
    entityName: targetUser.name,
    after: { dateRange, viewedBy: requesterId, isSelf }
  });

  responsePatterns.success(res, {
    user: {
      _id: targetUser._id,
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.dynamicRole?.name || 'No Role'
    },
    stats: {
      ...stats,
      reportedRank: reportedRank || null,
      totalUsersReported: reportedRankings.length,
      resolvedRank: resolvedRank || null,
      totalUsersResolved: resolvedRankings.length
    },
    filters: {
      dateRange,
      startDate: startDate?.toISOString() || null,
      endDate: endDate.toISOString()
    }
  }, 'User statistics retrieved successfully');
}));

module.exports = router;
