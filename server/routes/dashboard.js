// routes/dashboard.js

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const Line = require('../models/Line');
const Issue = require('../models/Issue');
const ChangeoverExecution = require('../models/ChangeoverExecution');
const treeService = require('../services/treeService');
const { installedIn } = require('../services/whatRuns');
const runService = require('../services/runService');
const { isModuleOn } = require('../services/plantSettingsService');
const { CHANGEOVER_STATUS } = require('../constants/statusEnums');
const User = require('../models/User');
const { calculateLinesPriorities } = require('../utils/priorityCalculator');
// Permissions are handled through auth middleware and user.permissions array


/**
 * GET /api/dashboard/lines
 * Optimized endpoint for dashboard display - fetches only data needed for line cards
 * 
 * Query Parameters:
 * - displayMode: 'wall' for full descriptions, omit for truncated descriptions
 * 
 * Returns:
 * - Line basic info (name, id)
 * - Issue counts and latest open issue preview (full or truncated based on displayMode)
 * - Priority calculations
 * - Active changeover info (if user has permissions)
 */
router.get('/lines', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  
  // Check if this is for wall display (needs full descriptions)
  const isWallDisplay = req.query.displayMode === 'wall';
  
  // Get all lines with minimal data (same as original - no isActive filter)
  const lines = await Line.find().inUse()
    .select('name names order ancestors createdAt deletedAt')
    .lean();

  if (lines.length === 0) {
    return responsePatterns.success(res, {
      lines: [],
      metadata: {
        totalLines: 0,
        timestamp: new Date().toISOString(),
        queryTime: Date.now() - startTime
      }
    }, 'No machines found');
  }

  const lineIds = lines.map(m => m._id);

  // The area each line is in: the board groups by it
  const areaOf = await treeService.areaFinder(lines);
  // The toolings in each line: the ones that sit right under it in the tree
  const installed = await installedIn(lines.map(line => line._id));
  // What each line is making now, and what is next
  const making = await runService.nowOn(lines.map(line => line._id));

  // Get issue summaries using two separate queries for accurate results
  // FIXED: This resolves the issue where red cards didn't show descriptions
  // when the most recent issue wasn't open (even if open issues existed)
  
  // Get issue counts: only the active ones, so a refresh doesn't read every issue ever logged
  const issueCounts = await Issue.aggregate([
    { $match: { line: { $in: lineIds }, status: { $in: ['open', 'in_progress', 'long_term_action'] } } },
    {
      $group: {
        _id: '$line',
        openIssuesCount: {
          $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] }
        },
        inProgressIssuesCount: {
          $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] }
        },
        longTermActionCount: {
          $sum: { $cond: [{ $eq: ['$status', 'long_term_action'] }, 1, 0] }
        }
      }
    }
  ]);

  // Get ALL open issues for each line (sorted newest first)
  const allOpenIssues = await Issue.aggregate([
    { 
      $match: { 
        line: { $in: lineIds },
        status: 'open'
      } 
    },
    { $sort: { urgent: -1, createdAt: -1 } }, // Urgent first, then newest first
    {
      $group: {
        _id: '$line',
        openIssues: {
          $push: {
            _id: '$_id',
            description: { $ifNull: ['$description', 'No description provided'] },
            additionalComments: { $ifNull: ['$additionalComments', ''] },
            createdAt: '$createdAt',
            status: '$status',
            createdBy: '$createdBy',
            // Its kind of call (an icon and a word), whether it is urgent and who it asks for
            kind: { name: '$kind.name', names: '$kind.names', icon: '$kind.icon' },
            isProblem: { $ifNull: ['$isProblem', true] },
            urgent: { $ifNull: ['$urgent', false] },
            // Stopped, or running badly, where the person said
            lineState: { $ifNull: ['$lineState', null] },
            // Who has said "seen, coming"
            seenBy: { $ifNull: ['$seen.name', []] },
            asksFor: { trade: '$asksFor.trade.name', tradeNames: '$asksFor.trade.names', person: '$asksFor.person.name' },
            // A quality problem (its hold is filled in below, for "Needs quality follow-up")
            isQualityRelated: { $ifNull: ['$isQualityRelated', false] }
          }
        }
      }
    }
  ]);

  // Get ALL in-progress issues for each line (sorted by when work started)
  const allInProgressIssues = await Issue.aggregate([
    { 
      $match: { 
        line: { $in: lineIds },
        status: 'in_progress'
      } 
    },
    { $sort: { urgent: -1, inProgressAt: -1, createdAt: -1 } }, // Urgent first, then by when work started
    {
      $group: {
        _id: '$line',
        inProgressIssues: {
          $push: {
            _id: '$_id',
            description: { $ifNull: ['$description', 'No description provided'] },
            additionalComments: { $ifNull: ['$additionalComments', ''] },
            createdAt: '$createdAt',
            inProgressAt: '$inProgressAt',
            status: '$status',
            createdBy: '$createdBy',
            // Its kind of call (an icon and a word), whether it is urgent and who it asks for
            kind: { name: '$kind.name', names: '$kind.names', icon: '$kind.icon' },
            isProblem: { $ifNull: ['$isProblem', true] },
            urgent: { $ifNull: ['$urgent', false] },
            // Stopped, or running badly, where the person said
            lineState: { $ifNull: ['$lineState', null] },
            // Who has said "seen, coming"
            seenBy: { $ifNull: ['$seen.name', []] },
            asksFor: { trade: '$asksFor.trade.name', tradeNames: '$asksFor.trade.names', person: '$asksFor.person.name' },
            // Work stopped until a part arrives: a tag on the amber card
            waitingForParts: { $ifNull: ['$partsWait.isWaiting', false] },
            // What the open wait is for and when it is expected (the last wait is the open one)
            waitKind: { $arrayElemAt: ['$partsWait.waits.kind', -1] },
            waitExpectedAt: { $arrayElemAt: ['$partsWait.waits.expectedAt', -1] },
            // A quality problem (its hold is filled in below, for "Needs quality follow-up")
            isQualityRelated: { $ifNull: ['$isQualityRelated', false] }
          }
        }
      }
    }
  ]);

  // Get ALL long-term action issues for each line (sorted by deferred date)
  const allLongTermIssues = await Issue.aggregate([
    { 
      $match: { 
        line: { $in: lineIds },
        status: 'long_term_action'
      } 
    },
    { $sort: { 'deferral.deferredAt': -1, createdAt: -1 } }, // Sort by when deferred
    {
      $group: {
        _id: '$line',
        longTermIssues: {
          $push: {
            _id: '$_id',
            description: { $ifNull: ['$description', 'No description provided'] },
            additionalComments: { $ifNull: ['$additionalComments', ''] },
            createdAt: '$createdAt',
            status: '$status',
            createdBy: '$createdBy',
            deferral: {
              // (the action's id here; what it says is filled in below)
              action: '$deferral.action',
              deferredAt: '$deferral.deferredAt',
              reasonLabel: '$deferral.reasonLabel'
            },
            // A quality problem (its hold is filled in below, for "Needs quality follow-up")
            isQualityRelated: { $ifNull: ['$isQualityRelated', false] }
          }
        }
      }
    }
  ]);
  // What each was set aside to do, whose it is and by when (stored on its action)
  await require('../services/actionService').onDeferrals(allLongTermIssues.flatMap(group => group.longTermIssues));
  // Whether quality has answered each quality problem's hold (a record of its own)
  await require('../services/holdService').onIssues([
    ...allOpenIssues.flatMap(group => group.openIssues),
    ...allInProgressIssues.flatMap(group => group.inProgressIssues),
    ...allLongTermIssues.flatMap(group => group.longTermIssues)
  ].filter(issue => issue.isQualityRelated), 'holdInfoCompleted');

  // Combine the results
  const issueSummaries = issueCounts.map(countData => {
    const openIssuesData = allOpenIssues.find(
      issueData => issueData._id.toString() === countData._id.toString()
    );
    const inProgressIssuesData = allInProgressIssues.find(
      issueData => issueData._id.toString() === countData._id.toString()
    );
    const longTermIssuesData = allLongTermIssues.find(
      issueData => issueData._id.toString() === countData._id.toString()
    );
    
    return {
      _id: countData._id,
      openIssuesCount: countData.openIssuesCount,
      inProgressIssuesCount: countData.inProgressIssuesCount,
      longTermIssuesCount: countData.longTermActionCount,
      openIssues: openIssuesData?.openIssues || [],
      inProgressIssues: inProgressIssuesData?.inProgressIssues || [],
      longTermIssues: longTermIssuesData?.longTermIssues || []
    };
  });

  // Temporary fixes still in place on each line: a small count on its card
  const temporaryFixCounts = await Issue.temporaryFixCounts(lineIds);
  // Holds open on each line, until their product is dispositioned (and checked again)
  const holdsOpen = await require('../services/holdService').openOnLines(lineIds);

  // Create issue summary map
  const issueSummaryMap = issueSummaries.reduce((acc, summary) => {
    acc[summary._id.toString()] = summary;
    return acc;
  }, {});

  // Get active changeovers if user has permissions
  let changeoverMap = {};
  // While the plant has changeovers switched on. Anyone who sees the board is told that a
  // line is in a changeover: without it, the line reads as making nothing, with no reason.
  const hasChangeoverPermissions = await isModuleOn('changeovers');
  if (hasChangeoverPermissions) {
    try {
      // The changeover in progress on each line, with what it goes to (the changeover keeps
      // the toolings themselves, each with its name)
      const inProgress = await ChangeoverExecution.find({ lineId: { $in: lineIds }, status: CHANGEOVER_STATUS.IN_PROGRESS })
        .select('changeoverId lineId toToolings kind nextRun')
        .lean();
      inProgress.forEach((changeover) => {
        changeoverMap[changeover.lineId.toString()] = {
          changeoverId: changeover.changeoverId,
          toTooling: ChangeoverExecution.toolingNames(changeover.toToolings),
          toToolings: changeover.toToolings,
          // Its kind, by the plant's name for it: one that names no tooling is known by it
          kind: changeover.kind?.name ? { name: changeover.kind.name, names: changeover.kind.names } : null,
          // What the line makes after it, where that was said
          nextRun: ChangeoverExecution.saysWhatIsNext(changeover) ? changeover.nextRun : null
        };
      });
    } catch (error) {
      logger.warn('Failed to fetch changeover data for dashboard', {
        error: error.message,
        userId: req.user.id
      });
      // Continue without changeover data rather than failing the whole request
    }
  }

  // Combine all data for each line
  const linesWithData = lines.map(line => {
    const lineId = line._id.toString();
    // The line's place in the plant's own order (1 comes first); none until the plant gives it one
    const adminRank = line.order || null;
    const issueSummary = issueSummaryMap[lineId];
    const changeover = changeoverMap[lineId];

    return {
      _id: line._id,
      name: line.name,
      // Names in other languages
      names: line.names,
      area: areaOf(line),
      installedToolings: installed.get(lineId) || [],
      run: making.get(lineId).run,
      nextRun: making.get(lineId).next,
      adminRank,
      openIssuesCount: issueSummary?.openIssuesCount || 0,
      inProgressIssuesCount: issueSummary?.inProgressIssuesCount || 0,
      longTermIssuesCount: issueSummary?.longTermIssuesCount || 0,
      temporaryFixCount: temporaryFixCounts.get(lineId) || 0,
      holdsOpen: holdsOpen.get(String(lineId)) || [],
      openIssues: issueSummary?.openIssues || [],
      inProgressIssues: issueSummary?.inProgressIssues || [],
      longTermIssues: issueSummary?.longTermIssues || [],
      activeChangeover: changeover || null
    };
  });

  // Populate createdBy for all issues (bulk lookup for efficiency)
  const userIdsToLookup = new Set();
  linesWithData.forEach(line => {
    line.openIssues?.forEach(issue => {
      if (issue.createdBy) userIdsToLookup.add(issue.createdBy.toString());
    });
    line.inProgressIssues?.forEach(issue => {
      if (issue.createdBy) userIdsToLookup.add(issue.createdBy.toString());
    });
    line.longTermIssues?.forEach(issue => {
      if (issue.createdBy) userIdsToLookup.add(issue.createdBy.toString());
    });
  });
  
  if (userIdsToLookup.size > 0) {
    try {
      const users = await User.find({ _id: { $in: Array.from(userIdsToLookup) } })
        .select('_id name')
        .lean();
      
      const userMap = users.reduce((acc, user) => {
        acc[user._id.toString()] = user;
        return acc;
      }, {});
      
      // Apply user data to all issues
      linesWithData.forEach(line => {
        line.openIssues?.forEach(issue => {
          if (issue.createdBy) {
            const userId = issue.createdBy.toString();
            const user = userMap[userId];
            issue.createdBy = user ? {
              _id: user._id,
              name: user.name
            } : {
              _id: userId,
              name: 'Unknown User'
            };
          }
        });
        line.inProgressIssues?.forEach(issue => {
          if (issue.createdBy) {
            const userId = issue.createdBy.toString();
            const user = userMap[userId];
            issue.createdBy = user ? {
              _id: user._id,
              name: user.name
            } : {
              _id: userId,
              name: 'Unknown User'
            };
          }
        });
        line.longTermIssues?.forEach(issue => {
          if (issue.createdBy) {
            const userId = issue.createdBy.toString();
            const user = userMap[userId];
            issue.createdBy = user ? {
              _id: user._id,
              name: user.name
            } : {
              _id: userId,
              name: 'Unknown User'
            };
          }
        });
      });
    } catch (error) {
      logger.warn('Failed to populate user data for dashboard', { error: error.message });
      // Set safe defaults for all issues
      linesWithData.forEach(line => {
        line.openIssues?.forEach(issue => {
          if (issue.createdBy) {
            issue.createdBy = {
              _id: issue.createdBy,
              name: 'Unknown User'
            };
          }
        });
        line.inProgressIssues?.forEach(issue => {
          if (issue.createdBy) {
            issue.createdBy = {
              _id: issue.createdBy,
              name: 'Unknown User'
            };
          }
        });
        line.longTermIssues?.forEach(issue => {
          if (issue.createdBy) {
            issue.createdBy = {
              _id: issue.createdBy,
              name: 'Unknown User'
            };
          }
        });
      });
    }
  }

  // Calculate priorities (this doesn't need parameter data)
  const totalLines = lines.length;
  const linesWithPriorities = calculateLinesPriorities(linesWithData, totalLines);

  // What people said each line is doing, from its calls that are not closed: stopped comes
  // before running badly, and both before a line nobody said anything about
  const SAID = { stopped: 2, running_badly: 1 };
  for (const line of linesWithPriorities) {
    const states = [...(line.openIssues || []), ...(line.inProgressIssues || [])].map(issue => issue.lineState).filter(Boolean);
    line.saidState = states.includes('stopped') ? 'stopped' : states.includes('running_badly') ? 'running_badly' : null;
  }

  // Sort by what was said about the line, then priority score, admin rank and name
  const sortedLines = linesWithPriorities.sort((a, b) => {
    if ((SAID[b.saidState] || 0) !== (SAID[a.saidState] || 0)) return (SAID[b.saidState] || 0) - (SAID[a.saidState] || 0);
    // Sort by priority score first
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    
    // Then by admin ranking
    if (a.adminRank && b.adminRank) {
      return a.adminRank - b.adminRank;
    }
    if (a.adminRank && !b.adminRank) return -1;
    if (!a.adminRank && b.adminRank) return 1;
    
    // Finally by line name
    return a.name.localeCompare(b.name);
  });

  // Prepare response with priority data in the expected format
  const finalLines = sortedLines.map(line => ({
    ...line,
    priorityData: {
      finalScore: line.priorityScore,
      severity: line.priorityLevel,
      breakdown: line.priorityBreakdown || {}
    }
  }));

  const queryTime = Date.now() - startTime;

  logger.info('Dashboard data retrieved successfully', {
    userId: req.user.id,
    lineCount: finalLines.length,
    queryTime,
    hasChangeoverPermissions,
    isWallDisplay
  });

  responsePatterns.success(res, {
    lines: finalLines,
    metadata: {
      totalLines: totalLines,
      timestamp: new Date().toISOString(),
      queryTime
    }
  }, 'Dashboard data retrieved successfully');
}));

module.exports = router;
