// routes/problemManagement.js - MIGRATED TO DYNAMIC RBAC

const express = require('express');
const router = express.Router();
const { validationChains } = require('../utils/validationRules');
const { auth } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const Problem = require('../models/Problem');
const Issue = require('../models/Issue');
const { validationResult } = require('express-validator');
const { namesRule } = require('../utils/namesRule');
const mongoose = require('mongoose');
const { exactRegex } = require('../utils/textSearch');
const { listFilter, setActive, refuseDeleteIfUsed, alreadyExists, usedBy } = require('../services/optionLists');

// GET the plant's problems. A deactivated one is in the list (isActive false) unless
// ?activeOnly=true asks for the ones offered on the report form.
router.get('/', [
  auth(),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const problems = await Problem.find({ deletedAt: null, ...listFilter(req.query.activeOnly) })
    .sort({ problemName: 1 });

  logger.info('Problems retrieved successfully', {
    userId: req.user.id,
    count: problems.length
  });

  responsePatterns.success(res, {
    problems,
    message: 'Problems fetched successfully'
  });
}));

// POST create a new problem
// ==================== REPORTED AS "SOMETHING ELSE" ====================
// A problem reported in the person's own words, or as a photo alone, names no problem. The
// people who keep the list see those here and make each one a problem: one that is in the
// list already, or a new one. The issue then counts with that problem's.

router.get('/unlisted', [auth(['MANAGE_PROBLEMS']), readOperationsLimiter], catchAsync(async (req, res) => {
  const issues = await Issue.find({ 'unlisted.at': { $ne: null }, problem: null })
    .select('description unlisted line status createdAt createdBy attachments')
    .populate('line', 'name names')
    .populate('createdBy', 'name')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  responsePatterns.success(res, {
    reports: issues.map(issue => ({
      _id: issue._id,
      words: issue.unlisted.words || '',
      line: issue.line ? { _id: issue.line._id, name: issue.line.name, names: issue.line.names } : null,
      status: issue.status,
      reportedAt: issue.createdAt,
      reportedBy: issue.createdBy?.name || '',
      photos: (issue.attachments || []).map(photo => photo.url)
    }))
  }, 'Reports of something else');
}));

// Make one a problem: { problemId } for one in the list, or { problemName } for a new one
router.post('/unlisted/:issueId/name', [
  auth(['MANAGE_PROBLEMS']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { issueId } = req.params;
  if (!mongoose.isValidObjectId(issueId)) throw APIError.validation('Invalid issue');
  const issue = await Issue.findOne({ _id: issueId, 'unlisted.at': { $ne: null }, problem: null });
  if (!issue) throw APIError.notFound('That report was not found, or is a problem already');

  let problem = null;
  if (req.body.problemId) {
    if (!mongoose.isValidObjectId(req.body.problemId)) throw APIError.validation('Pick a problem from the list');
    problem = await Problem.findById(req.body.problemId);
    if (!problem) throw APIError.validation('Pick a problem from the list');
  } else {
    const name = typeof req.body.problemName === 'string' ? req.body.problemName.trim() : '';
    if (!name || name.length > 100) throw APIError.validation('A problem needs a name of up to 100 characters');
    const existing = await Problem.findOne({ problemName: exactRegex(name), deletedAt: null });
    if (existing) throw alreadyExists(existing, 'problem', 'name');
    problem = await Problem.create({ problemName: name, addedBy: req.user.id });
    auditLog(req, { action: 'CREATE', category: 'issue', entityType: 'Problem', entityId: problem._id, entityName: problem.problemName, after: { problemName: problem.problemName, fromReport: String(issue._id) } });
  }

  issue.problem = problem._id;
  issue.description = problem.problemName;
  issue.unlisted.namedBy = req.user.id;
  issue.unlisted.namedAt = new Date();
  issue.addWorkNote(`Reported as something else${issue.unlisted.words ? ` ("${issue.unlisted.words}")` : ''}; named ${problem.problemName} by ${req.user.name}.`.slice(0, 500), req.user.id, { isSystemGenerated: true, eventType: 'named' });
  await issue.save();
  responsePatterns.success(res, { issue: { _id: issue._id, description: issue.description }, problem: { _id: problem._id, problemName: problem.problemName } }, 'Made a problem');
}));

router.post('/', [
  auth(['MANAGE_PROBLEMS']),
  writeOperationsLimiter,
  ...validationChains.createProblem,
  namesRule
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validation('Validation error', errors.array());
    }

    const { problemName, isQualityRelated } = req.body;

    const existingProblem = await Problem.findOne({
      problemName: exactRegex(problemName),
      deletedAt: null
    }).session(session);

    if (existingProblem) {
      throw alreadyExists(existingProblem, 'problem', 'name');
    }

    const problem = new Problem({
      problemName: problemName.trim(),
      isQualityRelated: isQualityRelated === true,
      addedBy: req.user.id
    });

    problem.setNames(req.body.names);
    await problem.save({ session });
    await session.commitTransaction();

    logger.info('Problem created successfully', {
      userId: req.user.id,
      problemId: problem._id,
      problemName: problem.problemName,
      isQualityRelated: problem.isQualityRelated
    });

    // Audit trail for quality configuration changes
    auditLog(req, {
      action: 'CREATE',
      category: 'quality',
      entityType: 'Problem',
      entityId: problem._id,
      entityName: problem.problemName,
      after: { problemName: problem.problemName, isQualityRelated: problem.isQualityRelated }
    });

    responsePatterns.created(res, problem, 'Problem added successfully');
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}));

// PUT update a problem
router.put('/:problemId', [
  auth(['MANAGE_PROBLEMS']),
  writeOperationsLimiter,
  ...validationChains.updateProblem,
  namesRule
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validation('Validation error', errors.array());
    }

    const { problemId } = req.params;
    const { problemName, isQualityRelated, isActive } = req.body;

    const problem = await Problem.findById(problemId).session(session);
    if (!problem) {
      throw APIError.notFound('Problem not found');
    }

    // Capture before snapshot for audit trail
    const beforeSnapshot = {
      problemName: problem.problemName,
      isQualityRelated: problem.isQualityRelated,
      isActive: problem.isActive
    };

    // If updating name, check for duplicates
    if (problemName && problemName.trim().toLowerCase() !== problem.problemName.toLowerCase()) {
      const existingProblem = await Problem.findOne({
        problemName: exactRegex(problemName),
        _id: { $ne: problemId },
        deletedAt: null
      }).session(session);

      if (existingProblem) {
        throw APIError.conflict('A problem with this name already exists');
      }

      problem.problemName = problemName.trim();
    }

    // Update isQualityRelated if provided
    if (typeof isQualityRelated === 'boolean') {
      problem.isQualityRelated = isQualityRelated;
    }

    // Deactivated: off the report form, still in the list and in its issues' history
    setActive(problem, isActive, req.user.id);

    problem.setNames(req.body.names);
    await problem.save({ session });
    // Its issues show the new name; their history stays one
    if (problem.problemName !== beforeSnapshot.problemName) {
      await Issue.updateMany({ problem: problem._id }, { $set: { description: problem.problemName } }, { session });
    }
    await session.commitTransaction();

    logger.info('Problem updated successfully', {
      userId: req.user.id,
      problemId: problem._id,
      problemName: problem.problemName,
      isQualityRelated: problem.isQualityRelated
    });

    // Audit trail with before/after snapshots
    auditLog(req, {
      action: 'UPDATE',
      category: 'quality',
      entityType: 'Problem',
      entityId: problem._id,
      entityName: problem.problemName,
      before: beforeSnapshot,
      after: { problemName: problem.problemName, isQualityRelated: problem.isQualityRelated, isActive: problem.isActive }
    });

    responsePatterns.success(res, problem, 'Problem updated successfully');
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}));

// DELETE a problem no issue uses (soft delete, so history keeps it)
router.delete('/:problemId', [
  auth(['MANAGE_PROBLEMS']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { problemId } = req.params;

  const problem = await Problem.findById(problemId);
  if (!problem) {
    throw APIError.notFound('Problem not found');
  }

  // Only a problem no issue was ever reported against. One that has a history is
  // deactivated instead, so it can come back as the same problem (services/optionLists.js).
  await refuseDeleteIfUsed(usedBy.problem(problem), 'problem');

  // Capture before snapshot for audit trail
  const beforeSnapshot = {
    problemName: problem.problemName,
    isQualityRelated: problem.isQualityRelated,
    isActive: problem.isActive
  };

  // Soft delete instead of hard delete (records stay traceable)
  await problem.softDelete(req.user.id);

  logger.info('Problem soft-deleted successfully', {
    userId: req.user.id,
    problemId: problemId,
    problemName: problem.problemName
  });

  // Audit trail for deletions
  auditLog(req, {
    action: 'DELETE',
    category: 'quality',
    entityType: 'Problem',
    entityId: problem._id,
    entityName: problem.problemName,
    before: beforeSnapshot,
    after: { isActive: false, deletedAt: problem.deletedAt }
  });

  responsePatterns.success(res, null, 'Problem deleted successfully');
}));

// POST bulk create problems
router.post('/bulk', [
  auth(['MANAGE_PROBLEMS']),
  writeOperationsLimiter,
  ...validationChains.bulkCreateProblems
], catchAsync(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validation('Validation error', errors.array());
    }

    const { problems } = req.body;

    const uniqueProblems = [...new Set(problems.map(p => p.trim()))];

    const existingProblems = await Problem.find({
      problemName: { $in: uniqueProblems },
      deletedAt: null
    }).session(session);

    const existingNames = new Set(existingProblems.map(p => p.problemName.toLowerCase()));
    const newProblems = uniqueProblems.filter(p =>
      !existingNames.has(p.toLowerCase())
    );

    if (newProblems.length === 0) {
      throw APIError.conflict('All problems already exist');
    }

    const problemDocs = newProblems.map(problemName => ({
      problemName,
      addedBy: req.user.id
    }));

    const createdProblems = await Problem.insertMany(problemDocs, { session });
    await session.commitTransaction();

    logger.info('Bulk problems created successfully', {
      userId: req.user.id,
      created: createdProblems.length,
      skipped: uniqueProblems.length - createdProblems.length
    });

    // Audit trail for bulk create
    auditLog(req, {
      action: 'CREATE',
      category: 'quality',
      entityType: 'Problem',
      entityName: `Bulk import (${createdProblems.length} problems)`,
      after: { created: createdProblems.length, names: createdProblems.map(p => p.problemName) }
    });

    responsePatterns.created(res, {
      created: createdProblems.length,
      skipped: uniqueProblems.length - createdProblems.length,
      problems: createdProblems
    }, `${createdProblems.length} problems added successfully`);
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}));

module.exports = router;
