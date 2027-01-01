// server/routes/kaizen.js
// Kaizen suggestion management

// ============= IMPORTS =============
// 1. Express
const express = require('express');
const router = express.Router();

// 2. Third-party libraries
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');

// 3. Middleware
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');

// 4. Utils
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { validationChains } = require('../utils/validationRules');
const { auditLog } = require('../utils/auditLogger');

// 5. Models
const Kaizen = require('../models/Kaizen');
const actionService = require('../services/actionService');
// What an idea carries of the action that puts it in place
const ACTION_ON_KAIZEN = 'what owner due firstDue moves state doneAt doneBy';

// 6. Constants
const { DEFAULT_PAGE_SIZE_SMALL, DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE } = require('../constants/pagination');

// ============= HELPER FUNCTIONS =============

/**
 * Build query object from request parameters
 * @param {Object} query - Express query params
 * @returns {Object} MongoDB query object
 */
const buildKaizenQuery = (query) => {
  const mongoQuery = {};
  if (query.status) mongoQuery.status = query.status;
  if (query.impactArea) mongoQuery.impactArea = query.impactArea;
  return mongoQuery;
};

/**
 * Parse pagination parameters with defaults
 * @param {Object} query - Express query params
 * @returns {Object} Pagination config
 */
const parsePaginationParams = (query) => {
  const page = parseInt(query.page) || 1;
  const limit = Math.min(parseInt(query.limit) || DEFAULT_PAGE_SIZE_SMALL, MAX_PAGE_SIZE); // Cap at MAX_PAGE_SIZE
  const sortBy = query.sortBy || 'createdAt';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  
  return {
    page,
    limit,
    skip: (page - 1) * limit,
    sortOptions: { [sortBy]: sortOrder }
  };
};

/**
 * Build pagination metadata for response
 * @param {number} total - Total document count
 * @param {number} page - Current page
 * @param {number} limit - Items per page
 * @returns {Object} Pagination metadata
 */
const buildPaginationMeta = (total, page, limit) => {
  const totalPages = Math.ceil(total / limit);
  return {
    totalKaizens: total,
    totalPages,
    currentPage: page,
    limit,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
};

// ============= ROUTES =============

// ============= CREATE KAIZEN SUGGESTION =============
/**
 * POST /api/kaizen
 * Create a new kaizen suggestion
 */
router.post('/', [
  writeOperationsLimiter,
  auth(['CREATE_KAIZEN']),
  ...validationChains.createKaizen
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const startTime = Date.now();
  const { title, description, impactArea, expectedOutcome, priorityLevel } = req.body;

  const kaizen = await Kaizen.create({
    title,
    description,
    impactArea,
    expectedOutcome,
    priorityLevel,
    submittedBy: req.user.id,
    votes: { like: 0, love: 0, dislike: 0 },
    voters: []
  });

  await kaizen.populate('submittedBy', 'name');

  logger.info('Kaizen suggestion created', {
    userId: req.user.id,
    kaizenId: kaizen._id,
    queryTime: Date.now() - startTime
  });

  responsePatterns.created(res, { kaizen }, 'Kaizen suggestion created successfully');
}));

// ============= GET ALL KAIZEN SUGGESTIONS =============
/**
 * GET /api/kaizen
 * Retrieve paginated list of kaizen suggestions with filtering
 * 
 * Query Parameters:
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 10, max: 100)
 * - sortBy: Field to sort by (default: createdAt)
 * - sortOrder: 'asc' or 'desc' (default: desc)
 * - status: Filter by status
 * - impactArea: Filter by impact area
 */
router.get('/', [
  readOperationsLimiter,
  auth(['VIEW_KAIZEN']),
  ...validationChains.getKaizens
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const startTime = Date.now();
  const query = buildKaizenQuery(req.query);
  const { page, limit, skip, sortOptions } = parsePaginationParams(req.query);

  // Run count and find in parallel for performance
  const [kaizens, totalKaizens] = await Promise.all([
    Kaizen.find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .populate('submittedBy', 'name')
      .populate('approvedBy', 'name')
      .populate('action', ACTION_ON_KAIZEN)
      .lean(),
    Kaizen.countDocuments(query)
  ]);

  logger.debug('Kaizen list retrieved', {
    userId: req.user.id,
    count: kaizens.length,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, {
    kaizens,
    pagination: buildPaginationMeta(totalKaizens, page, limit),
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime: Date.now() - startTime
    }
  }, 'Kaizen suggestions retrieved successfully');
}));

// ============= GET KAIZEN STATISTICS =============
/**
 * GET /api/kaizen/stats
 * Retrieve aggregated statistics for kaizen suggestions
 */
router.get('/stats', [
  readOperationsLimiter,
  auth(['VIEW_KAIZEN'])
], catchAsync(async (req, res) => {
  const startTime = Date.now();

  const stats = await Kaizen.aggregate([
    {
      $group: {
        _id: null,
        totalSuggestions: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
        approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
        totalLikes: { $sum: '$votes.like' },
        totalLoves: { $sum: '$votes.love' },
        totalDislikes: { $sum: '$votes.dislike' }
      }
    },
    {
      $project: {
        _id: 0,
        totalSuggestions: 1,
        pending: 1,
        approved: 1,
        inProgress: 1,
        completed: 1,
        rejected: 1,
        totalLikes: 1,
        totalLoves: 1,
        totalDislikes: 1
      }
    }
  ]);

  // What the kaizens that are done saved, added up by unit: [{ unit, amount, count }]
  const saved = await Kaizen.aggregate([
    { $match: { status: 'completed', 'saved.amount': { $ne: null }, deletedAt: null } },
    { $group: { _id: '$saved.unit', amount: { $sum: '$saved.amount' }, count: { $sum: 1 } } },
    { $sort: { amount: -1 } }
  ]);

  responsePatterns.success(res, {
    saved: saved.map(one => ({ unit: one._id, amount: one.amount, count: one.count })),
    stats: stats[0] || {
      totalSuggestions: 0,
      pending: 0,
      approved: 0,
      inProgress: 0,
      completed: 0,
      rejected: 0,
      totalLikes: 0,
      totalLoves: 0,
      totalDislikes: 0
    },
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime: Date.now() - startTime
    }
  }, 'Kaizen statistics retrieved successfully');
}));

// ============= GET TOP CONTRIBUTORS =============
/**
 * GET /api/kaizen/contributors
 * Retrieve leaderboard of top kaizen contributors
 */
router.get('/contributors', [
  readOperationsLimiter,
  auth(['VIEW_KAIZEN_LEADERBOARD'])
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  const limitCount = Math.min(parseInt(req.query.limit) || DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE_LARGE);

  const contributors = await Kaizen.aggregate([
    {
      $group: {
        _id: '$submittedBy',
        totalSuggestions: { $sum: 1 },
        // Approved, and still counted once the idea is started or done
        approvedSuggestions: { $sum: { $cond: [{ $in: ['$status', ['approved', 'in_progress', 'completed']] }, 1, 0] } },
        inProgressSuggestions: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
        totalScore: { 
          $sum: { 
            $add: [
              '$votes.like',
              { $multiply: ['$votes.love', 2] },
              { $multiply: ['$votes.dislike', -1] }
            ]
          }
        }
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
        user: {
          _id: '$user._id',
          name: '$user.name'
        },
        totalSuggestions: 1,
        approvedSuggestions: 1,
        inProgressSuggestions: 1,
        totalScore: 1
      }
    },
    { $sort: { totalScore: -1, totalSuggestions: -1 } },
    { $limit: limitCount }
  ]);

  responsePatterns.success(res, {
    contributors,
    metadata: {
      count: contributors.length,
      timestamp: new Date().toISOString(),
      queryTime: Date.now() - startTime
    }
  }, 'Top contributors retrieved successfully');
}));

// ============= VOTE ON KAIZEN SUGGESTION =============
/**
 * POST /api/kaizen/:id/vote
 * Cast or update a vote on a kaizen suggestion
 */
router.post('/:id/vote', [
  writeOperationsLimiter,
  auth(['CREATE_KAIZEN']),
  ...validationChains.voteKaizen
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const startTime = Date.now();
  const { id } = req.params;
  const { voteType } = req.body;
  const userId = req.user.id;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const kaizen = await Kaizen.findById(id).session(session);
    if (!kaizen) {
      throw APIError.notFound('Kaizen suggestion not found');
    }

    const existingVoteIndex = kaizen.voters.findIndex(
      vote => vote.user.toString() === userId
    );

    if (existingVoteIndex !== -1) {
      // User has already voted - update the vote
      const previousVoteType = kaizen.voters[existingVoteIndex].voteType;

      // Decrement previous vote count (with floor at 0)
      if (kaizen.votes[previousVoteType] > 0) {
        kaizen.votes[previousVoteType]--;
      }

      // Update vote type and timestamp
      kaizen.voters[existingVoteIndex].voteType = voteType;
      kaizen.voters[existingVoteIndex].votedAt = new Date();
    } else {
      // New vote
      kaizen.voters.push({
        user: userId,
        voteType,
        votedAt: new Date()
      });
    }

    // Increment new vote count
    kaizen.votes[voteType]++;

    await kaizen.save({ session });
    await session.commitTransaction();

    // Fetch updated kaizen with populated fields
    const populatedKaizen = await Kaizen.findById(id)
      .populate('submittedBy', 'name')
      .lean();

    logger.info('Kaizen vote recorded', {
      userId,
      kaizenId: id,
      voteType,
      isUpdate: existingVoteIndex !== -1,
      queryTime: Date.now() - startTime
    });

    responsePatterns.success(res, { kaizen: populatedKaizen }, 'Vote recorded successfully');
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}));

// ============= GET SINGLE KAIZEN SUGGESTION =============
/**
 * GET /api/kaizen/:id
 * Retrieve a single kaizen suggestion by ID
 */
router.get('/:id', [
  readOperationsLimiter,
  auth(['VIEW_KAIZEN'])
], catchAsync(async (req, res) => {
  const startTime = Date.now();

  const kaizen = await Kaizen.findById(req.params.id)
    .populate('submittedBy', 'name')
    .populate('approvedBy', 'name')
    .populate('action', ACTION_ON_KAIZEN)
    .lean();

  if (!kaizen) {
    throw APIError.notFound('Kaizen suggestion not found');
  }

  responsePatterns.success(res, {
    kaizen,
    metadata: {
      timestamp: new Date().toISOString(),
      queryTime: Date.now() - startTime
    }
  }, 'Kaizen suggestion retrieved successfully');
}));

// ============= UPDATE KAIZEN STATUS =============
/**
 * PUT /api/kaizen/:id/status
 * Update the status of a kaizen suggestion (approve/reject/start implementation)
 */
/**
 * PUT /api/kaizen/:id/saved   { what, amount?, unit? }
 * What a kaizen that is done saved: said by whoever manages kaizen, or whoever put it forward.
 */
router.put('/:id/saved', [writeOperationsLimiter, auth(['VIEW_KAIZEN'])], catchAsync(async (req, res) => {
  const kaizen = /^[a-f0-9]{24}$/i.test(req.params.id) && await Kaizen.findById(req.params.id);
  if (!kaizen) throw APIError.notFound('Kaizen suggestion not found');
  if (!req.user.hasPermission('MANAGE_KAIZEN') && String(kaizen.submittedBy) !== String(req.user.id)) {
    throw APIError.forbidden('Whoever manages kaizen, or whoever put it forward, says what it saved');
  }
  if (kaizen.status !== 'completed') throw APIError.conflict('What it saved is said once it is done', { reason: 'NOT_DONE' });
  const what = typeof req.body?.what === 'string' ? req.body.what.trim().slice(0, 300) : '';
  if (!what) throw APIError.validation('Say what it saved');
  const amount = req.body.amount === undefined || req.body.amount === null || req.body.amount === '' ? null : Number(req.body.amount);
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) throw APIError.validation('How much it saved is a number');
  const unit = typeof req.body.unit === 'string' ? req.body.unit.trim().slice(0, 40) : '';
  if (amount !== null && !unit) throw APIError.validation('Say what the amount is counted in');
  kaizen.saved = { what, amount, unit: amount === null ? '' : unit, by: req.user.id, at: new Date() };
  await kaizen.save();
  responsePatterns.success(res, kaizen.toObject(), 'Saved');
}));

router.put('/:id/status', [
  writeOperationsLimiter,
  auth(['MANAGE_KAIZEN']),
  ...validationChains.updateKaizenStatus
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const startTime = Date.now();
  const { id } = req.params;
  const { status } = req.body;

  // Verify kaizen exists
  const existingKaizen = await Kaizen.findById(id).lean();
  if (!existingKaizen) {
    throw APIError.notFound('Kaizen suggestion not found');
  }

  // An idea moves one step at a time: reviewed, started, done
  const NEXT_STEPS = { pending: ['approved', 'rejected'], approved: ['in_progress'], in_progress: ['completed'] };
  if (!(NEXT_STEPS[existingKaizen.status] || []).includes(status)) {
    throw APIError.badRequest(`A suggestion that is ${existingKaizen.status.replace('_', ' ')} can't be set to ${status.replace('_', ' ')}`);
  }

  // Build update object based on status
  const updates = { status };
  const now = new Date();

  switch (status) {
    case 'approved':
      updates.approvedBy = req.user.id;
      updates.approvedAt = now;
      break;
    case 'in_progress': {
      // Putting it in place is an action hung on the idea: the person starting it owns it
      // (or the person named), with a day if one is given; it is in their list from now on
      const { owner, targetDate } = req.body;
      const action = await actionService.create({
        what: existingKaizen.title, owner, due: { date: targetDate || null },
        about: { kind: 'kaizen', item: existingKaizen._id, name: existingKaizen.title }
      }, req.user);
      updates.action = action._id;
      break;
    }
    case 'completed':
      // Marked done, its action is done too (who and when are on the action)
      if (existingKaizen.action) await actionService.doneWith(existingKaizen.action, 'The suggestion was marked done', req.user);
      break;
    case 'rejected':
      // Status is already set, no additional fields needed
      break;
  }

  const updatedKaizen = await Kaizen.findByIdAndUpdate(
    id,
    { $set: updates },
    { returnDocument: 'after', runValidators: true }
  )
    .populate('submittedBy', 'name')
    .populate('approvedBy', 'name')
    .populate('action', ACTION_ON_KAIZEN)
    .lean();

  logger.info('Kaizen status updated', {
    userId: req.user.id,
    kaizenId: id,
    previousStatus: existingKaizen.status,
    newStatus: status,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, { kaizen: updatedKaizen }, 'Status updated successfully');
}));

// ============= DELETE KAIZEN SUGGESTION =============
/**
 * DELETE /api/kaizen/:id
 * Soft delete a kaizen suggestion
 */
router.delete('/:id', [
  writeOperationsLimiter,
  auth(['MANAGE_KAIZEN'])
], catchAsync(async (req, res) => {
  const startTime = Date.now();
  const { id } = req.params;

  const kaizen = await Kaizen.findById(id);
  if (!kaizen) {
    throw APIError.notFound('Kaizen suggestion not found');
  }

  const beforeSnapshot = kaizen.toObject();
  await kaizen.softDelete(req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'quality',
    entityType: 'Kaizen',
    entityId: kaizen._id,
    entityName: kaizen.title || kaizen._id,
    before: beforeSnapshot,
    after: null
  });

  logger.info('Kaizen soft-deleted', {
    userId: req.user.id,
    kaizenId: id,
    title: kaizen.title,
    queryTime: Date.now() - startTime
  });

  responsePatterns.success(res, null, 'Kaizen suggestion deleted successfully');
}));

module.exports = router;
