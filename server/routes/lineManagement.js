// routes/lineManagement.js

// =============================================================================
// IMPORTS
// =============================================================================

// 1. Express
const express = require('express');
const router = express.Router();

// 2. Third-party libraries
const multer = require('multer');
const mongoose = require('mongoose');
const fs = require('fs').promises;
const { validationResult, body, param } = require('express-validator');
const { namesRule } = require('../utils/namesRule');

// 3. Middleware
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const normalizeFormData = require('../middleware/normalizeFormData');

// 4. Utils
const { validationChains, belongsToRules } = require('../utils/validationRules');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { emitRealTimeUpdate } = require('../utils/realTimeUpdates');

// Every answer that carries an issue names its tooling and its station, as the list does:
// the line window folds each answer into the issue it shows, and an answer without them
// replaced "Die: Vanilla die" with a database id.
const actionService = require('../services/actionService');
const holdService = require('../services/holdService');
const Hold = require('../models/Hold');
const { ON_ISSUE: ACTION_ON_ISSUE } = actionService;
const ISSUE_NAMES = [
  // What the line was making when it was reported
  { path: 'run', select: 'number products trial' },
  { path: 'station', select: 'name names' },
  // Who corrected a recorded fix, and who said a temporary fix was made permanent
  { path: 'resolution.corrections.correctedBy', select: 'name' },
  { path: 'resolution.temporary.madePermanentBy', select: 'name' },
  // Who said work was waiting for parts
  { path: 'partsWait.waits.startedBy', select: 'name' },
  // Set aside: the action that says what is to be done, whose it is and by when
  { path: 'deferral.action', select: ACTION_ON_ISSUE },
  // A quality problem: its hold, a record of its own, carried as `qualityHold`
  holdService.ON_ISSUE
];
const withNames = query => query.populate(ISSUE_NAMES);
const tellService = require('../services/tellService');
const { seenBefore, sameProblemAs, resolutionLabels } = require('../services/pastFixesService');
const { myReports } = require('../services/myReportsService');
const { auditLog } = require('../utils/auditLogger');
const { clientKeyOf } = require('../utils/clientKey');
const { calculateLinePriority, calculateLinesPriorities } = require('../utils/priorityCalculator');
const { createMulterConfig, deleteCloudinaryFile } = require('../utils/fileUtils');
const { triggerAnalysis } = require('../services/issueAnalysisService');
const { getStationsForLine, isStationOfLine } = require('../services/stationService');
const { isModuleOn } = require('../services/plantSettingsService');
const { ISSUE_STATUS, ASSET_ROLE, STAGE_KIND } = require('../constants/statusEnums');

// 5. Models
const Line = require('../models/Line');
const Issue = require('../models/Issue');
const ListEntry = require('../models/ListEntry');
const listService = require('../services/listService');
const { resolveProblem } = require('../services/issueRefs');
const Tooling = require('../models/Tooling');
const Product = require('../models/Product');
const Asset = require('../models/Asset');
const AssetType = require('../models/AssetType');
const { validateRequest } = require('../utils/assetCrudHelpers');
const treeService = require('../services/treeService');
const runService = require('../services/runService');
const formService = require('../services/formService');
const setupSheetService = require('../services/setupSheetService');
const callKindService = require('../services/callKindService');
const belongsToService = require('../services/belongsToService');
const { productsOfLine, productsOfTooling, productsByTooling, isInLine, installedIn, stages: plantStages } = require('../services/whatRuns');

// =============================================================================
// CONFIGURATION
// =============================================================================

// Issue photos: Cloudinary, or the server's disk without it (utils/fileStorage.js)
const upload = multer(createMulterConfig('staysolved-issues', 'issue'));

const emitUpdate = (req, eventType, data) => {
  const io = req.app.locals.io;
  if (io) {
    emitRealTimeUpdate(io, eventType, data);
    
    // Also emit quality-related events to quality_dashboard room
    if (eventType.includes('QUALITY_') || 
        (eventType === 'ISSUE_CREATED' && data?.issue?.isQualityRelated) ||
        (eventType === 'ISSUE_STATUS_UPDATED' && data?.isQualityRelated) ||
        (eventType === 'ISSUE_DELETED' && data?.isQualityRelated) ||
        (eventType === 'ISSUE_DEFERRED' && data?.isQualityRelated) ||
        (eventType === 'ISSUE_RESUMED' && data?.isQualityRelated) ||
        (eventType === 'ISSUE_REOPENED' && data?.isQualityRelated)) {
      emitRealTimeUpdate(io, eventType, data, 'quality_dashboard');
    }
  }
};

// Shared handler for logging a recurrence on an existing issue (quality or non-quality)
/**
 * Who a report asks for: { trade } or { person }, each with its name as it is now, or null.
 * @param {object} body - askForTrade or askForPerson, an id
 */
async function whoItAsksFor(body) {
  const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
  if (body.askForTrade) {
    const trade = isId(body.askForTrade) && await require('../models/Trade').findById(body.askForTrade).select('name names').lean();
    if (!trade) throw APIError.validation('Pick a trade from the plant\'s list');
    return { trade: { item: trade._id, name: trade.name, names: trade.names } };
  }
  if (body.askForPerson) {
    const person = isId(body.askForPerson) && await require('../models/User').findOne({ _id: body.askForPerson, deletedAt: null }).select('name').lean();
    if (!person) throw APIError.validation('Pick a person who is on record');
    return { person: { item: person._id, name: person.name } };
  }
  return null;
}

/**
 * What a fix keeps of the plant's own fields on the resolve form, with the form's needed
 * fields asked for (services/formService.js). The form sends `answers`; anything else that
 * resolves an issue sends none and is not asked.
 */
const fixAnswers = (req, issue, resolution) => formService.onSave('issue_resolve', req.body, {
  was: issue.toObject().resolution?.answers || [],
  by: req.user.id,
  values: {
    additionalComments: String(resolution?.additionalComments || '').trim(),
    images: [...(req.files || []), ...(issue.resolution?.resolutionAttachments || [])]
  }
});

const handleIssueRecurrence = async (existingIssue, req, line, res) => {
  // Details are welcome but not needed: reporting again stays three taps
  const recurrenceNotes = (req.body.additionalComments || '').trim() || 'Reported again';

  const recurrenceAttachments = (req.files || []).map(file => ({
    filename: file.filename,
    originalName: file.originalname,
    url: file.path,
    cloudinaryId: file.filename,
    mimetype: file.mimetype,
    size: file.size,
    uploadedAt: new Date()
  }));

  // A repeat report that says the line is stopped (or running badly) says how it is now
  if (['stopped', 'running_badly'].includes(req.body.lineState)) existingIssue.lineState = req.body.lineState;
  // A repeat report that says it is urgent makes the open call urgent
  if (req.body.urgent === 'true' || req.body.urgent === true) existingIssue.urgent = true;

  // (the report's key, so the same report sent again adds nothing more)
  const clientKey = clientKeyOf(req);
  if (clientKey) existingIssue.clientKeys = [...(existingIssue.clientKeys || []), clientKey];
  const { recurrence, wasReopened } = existingIssue.addRecurrence({
    notes: recurrenceNotes,
    attachments: recurrenceAttachments,
    answers: req.reportAnswers
  }, req.user.id);

  const reopenSuffix = wasReopened ? ' Reopened from long-term action.' : '';
  existingIssue.addWorkNote(
    `Issue recurred — reported by ${req.user.name}.${reopenSuffix}`,
    req.user.id,
    { isSystemGenerated: true, eventType: 'recurrence', messageKey: wasReopened ? 'recurredReopened' : 'recurred', params: { name: req.user.name } }
  );

  await existingIssue.save();

  setImmediate(() => triggerAnalysis(existingIssue._id, 'recurrence', req.app.locals.io));

  const populatedExisting = await withNames(Issue.findById(existingIssue._id))
    .populate('createdBy', 'name')
    .populate('recurrences.reportedBy', 'name')
    .lean();

  emitUpdate(req, wasReopened ? 'ISSUE_RECURRENCE_REOPENED' : 'ISSUE_RECURRENCE_LOGGED', {
    lineId: req.params.lineId,
    lineName: line.name,
    issueId: existingIssue._id.toString(),
    recurrence: {
      reportedBy: { _id: req.user.id, name: req.user.name },
      reportedAt: recurrence.reportedAt,
      notes: recurrence.notes
    },
    wasReopened,
    previousStatus: wasReopened ? ISSUE_STATUS.LONG_TERM_ACTION : existingIssue.status,
    newStatus: wasReopened ? ISSUE_STATUS.OPEN : existingIssue.status,
    priority: wasReopened ? 'HIGH' : 'MEDIUM'
  });

  tellService.happened('call.back', {
    title: `${line.name}: ${existingIssue.description}`, body: recurrenceNotes || '', link: '/dashboard',
    line: line._id, urgent: existingIssue.urgent === true, about: { kind: 'issue', item: existingIssue._id, line: line._id },
    alert: {
    event: 'issue.recurred',
    priority: wasReopened ? 'HIGH' : 'MEDIUM',
    issueId: existingIssue._id.toString(),
    lineId: line._id.toString(),
    lineName: line.name,
    description: existingIssue.description,
    station: populatedExisting.station?.name,
    stationNames: populatedExisting.station?.names,
    details: recurrenceNotes,
    reportedBy: req.user.name,
    photoCount: recurrenceAttachments.length,
    recurrenceCount: existingIssue.recurrences.length,
    wasReopened
    }
  });

  logger.info('Issue recurrence logged', {
    userId: req.user.id,
    lineId: req.params.lineId,
    issueId: existingIssue._id,
    recurrenceCount: existingIssue.recurrences.length,
    wasReopened
  });

  return responsePatterns.success(res, {
    ...populatedExisting,
    _isRecurrence: true,
    _recurrenceCount: existingIssue.recurrences.length,
    _wasReopened: wasReopened
  }, wasReopened
    ? 'Issue recurred and has been reopened from long-term action'
    : 'Issue recurrence logged on existing active issue'
  );
};

// What the line form offers: the plant's kinds of line, and the places a line can sit under
router.get('/choices', [auth(['MANAGE_LINES']), readOperationsLimiter], catchAsync(async (req, res) => {
  await treeService.ensureTypes(req.user.id);
  const [kinds, places, defaultPlace] = await Promise.all([
    AssetType.find({ role: ASSET_ROLE.LINE }).select('name key').sort({ createdAt: 1, _id: 1 }).lean(),
    treeService.placesForLines(),
    treeService.defaultPlace()
  ]);
  responsePatterns.success(res, { kinds, places, defaultPlace }, 'Choices for a line');
}));

// The plant's lines. A retired line is left out (it is offered nowhere) unless the caller
// asks for them too: ?retired=include, as the setup page does.
router.get('/', [auth(['VIEW_LINES']), readOperationsLimiter], catchAsync(async (req, res) => {
  const { include = '', sortBy = 'priority', fields = '' } = req.query;
  const findLines = () => (req.query.retired === 'include' ? Line.find() : Line.find().inUse());
  
  // LIGHTWEIGHT MODE: Return only basic fields for dropdowns/selects
  // This prevents 30+ second timeouts when only line names are needed
  if (fields === 'basic') {
    const lines = await findLines()
      .select('_id name names switchedOffAt')
      // Line 2 before Line 10
      .sort({ name: 1 })
      .collation({ locale: 'en', numericOrdering: true })
      .lean();
    
    return responsePatterns.success(res, { 
      lines,
      count: lines.length 
    }, 'Lines fetched successfully (basic mode)');
  }
  
  // FULL MODE: Original heavy query with all data
  const includes = include.split(',');

  const lines = await findLines()
    .populate('assetType', 'name key')
    .select('name names order parents ancestors assetType switchedOffAt createdAt')
    .lean();

  // What the tree says about each line: its kind (its type), the node it sits under, its
  // area (the nearest area above it), and its place in the plant's own order (1 comes
  // first; none until the plant gives it one)
  const areaOf = await treeService.areaFinder(lines);
  // The toolings in each line: the ones that sit right under it in the tree
  const installed = await installedIn(lines.map(line => line._id));
  // What each line is making now, and what is next
  const making = await runService.nowOn(lines.map(line => line._id));
  const linesWithRankings = lines.map(({ assetType, parents, ancestors, ...line }) => ({
    ...line,
    installedToolings: installed.get(String(line._id)) || [],
    run: making.get(String(line._id)).run,
    nextRun: making.get(String(line._id)).next,
    kind: assetType ? { _id: assetType._id, name: assetType.name } : null,
    parent: parents?.[0] || null,
    area: areaOf({ ancestors }),
    adminRank: line.order || null
  }));

  let linesWithIssues = linesWithRankings;
  if (includes.includes('issues') || sortBy === 'priority') {
    const lineIds = lines.map(m => m._id);
    // The open count for the order, counted by the database (every issue the lines ever had
    // was loaded for it before); the issues themselves only when the caller asks for them
    const counted = await Issue.aggregate([
      { $match: { line: { $in: lineIds }, status: ISSUE_STATUS.OPEN, deletedAt: null } },
      { $group: { _id: '$line', count: { $sum: 1 } } }
    ]);
    const openIssueCount = Object.fromEntries(counted.map(row => [String(row._id), row.count]));
    const issuesByLine = {};
    if (includes.includes('issues')) {
      const issues = await Issue.find({ line: { $in: lineIds } })
        .populate('createdBy', 'name')
        .populate('inProgressBy', 'name')
        .populate('resolvedBy', 'name')
        .lean();
      for (const issue of issues) (issuesByLine[String(issue.line)] ||= []).push(issue);
    }

    linesWithIssues = linesWithRankings.map(line => ({
      ...line,
      issues: includes.includes('issues') ? (issuesByLine[line._id.toString()] || []) : undefined,
      openIssuesCount: openIssueCount[line._id.toString()] || 0
    }));
  }

  // Whether each line has settings (its kind has any): the card then offers its settings
  const withSettings = await setupSheetService.linesWithSettings(linesWithIssues);
  const linesWithParams = linesWithIssues.map(line => ({ ...line, hasSettings: withSettings.has(String(line._id)) }));

  // The order is among the lines in use
  const totalLines = lines.filter(line => !line.switchedOffAt).length;
  const linesWithPriorities = calculateLinesPriorities(linesWithParams, totalLines);
  
  let sortedLines;
  if (sortBy === 'priority') {
    sortedLines = linesWithPriorities.sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      
      if (a.adminRank && b.adminRank) {
        return a.adminRank - b.adminRank;
      }
      
      if (a.adminRank && !b.adminRank) return -1;
      if (!a.adminRank && b.adminRank) return 1;
      
      return a.name.localeCompare(b.name);
    });
  } else {
    sortedLines = linesWithPriorities.sort((a, b) => a.name.localeCompare(b.name));
  }

  responsePatterns.success(res, { 
    lines: sortedLines.map(line => ({
      ...line,
      priorityData: {
        finalScore: line.priorityScore,
        severity: line.priorityLevel,
        breakdown: line.priorityBreakdown || {}
      }
    })),
    message: 'Lines fetched successfully'
  });
}));

router.post('/', [
  auth(['MANAGE_LINES']),
  writeOperationsLimiter,
  ...validationChains.createOrUpdateLine,
  namesRule,
  validateRequest
], catchAsync(async (req, res) => {
  const { name, typeId, parentId, notes } = req.body;

  // .lean() safe: existence check only, no document methods needed
  const existingLine = await Line.findOne({ name }).lean();
  if (existingLine) {
    throw APIError.resourceInUse('Line', name, ['existing line entry']);
  }

  // A line is a node of the plant's tree: its kind is its type, its place the node above it
  const line = await treeService.createLine({ name, names: req.body.names, typeId, parentId, notes, userId: req.user.id });

  auditLog(req, {
    action: 'CREATE',
    category: 'asset',
    entityType: 'Line',
    entityId: line._id,
    entityName: line.name,
    after: { lineName: line.name }
  });

  emitUpdate(req, 'LINE_CREATED', {
    line: {
      _id: line._id,
      lineName: line.name,
      createdAt: line.createdAt
    },
    addedBy: {
      id: req.user.id,
      name: req.user.name
    }
  });

  logger.info('Machine created successfully', {
    userId: req.user.id,
    lineId: line._id,
    lineName: line.name
  });

  responsePatterns.created(res, line, 'Line added successfully');
}));

// The plant's own order of its lines: a number on each line (1 comes first). The board's
// "sort by priority" weighs it, and the tree lists the lines beside each other by it.
// Body: { order: [{ lineId, position }] }. A line that is not listed keeps its place.
router.put('/order', [
  auth(['MANAGE_LINES']),
  writeOperationsLimiter,
  body('order').isArray({ min: 1 }).withMessage('order must be a list with at least one line'),
  body('order.*.lineId').custom(id => mongoose.Types.ObjectId.isValid(id)).withMessage('Invalid line ID format'),
  body('order.*.position').isInt({ min: 1, max: 9999 }).withMessage('A position is a whole number from 1')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }
  const { order } = req.body;
  const ids = order.map(entry => String(entry.lineId));
  if (new Set(ids).size !== ids.length) throw APIError.validation('A line is listed twice');
  if (new Set(order.map(entry => Number(entry.position))).size !== order.length) throw APIError.validation('Two lines have the same position');

  const lines = await Line.find({ _id: { $in: ids } }).select('name order');
  if (lines.length !== ids.length) throw APIError.validation('Some line IDs do not exist');

  const before = lines.map(line => ({ line: line.name, position: line.order || null }));
  const positionOf = new Map(order.map(entry => [String(entry.lineId), Number(entry.position)]));
  await Line.bulkWrite(lines.map(line => ({
    updateOne: { filter: { _id: line._id }, update: { $set: { order: positionOf.get(String(line._id)), lastModifiedBy: req.user.id } } }
  })));

  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Line',
    entityName: 'Order of the lines',
    before: { order: before },
    after: { order: lines.map(line => ({ line: line.name, position: positionOf.get(String(line._id)) })) }
  });
  logger.info('Order of the lines saved', { userId: req.user.id, lines: lines.length });

  responsePatterns.success(res, null, 'Order saved');
}));

// Update line
router.put('/:lineId', [
  auth(['MANAGE_LINES']),
  writeOperationsLimiter,
  ...validationChains.validateLineId,
  ...validationChains.createOrUpdateLine,
  namesRule,
  validateRequest
], catchAsync(async (req, res) => {
  const { lineId } = req.params;
  const { name, typeId, parentId } = req.body;

  const line = await Line.findById(lineId);
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', lineId, 'update operation');
  }

  // Snapshot before state for audit
  const before = {
    lineName: line.name,
    ...(typeId !== undefined && { kind: String(line.assetType) }),
    ...(parentId !== undefined && { under: line.parents?.[0] ? String(line.parents[0]) : null })
  };

  // Its kind: another type of role "line"
  if (typeId && String(typeId) !== String(line.assetType)) {
    line.assetType = (await treeService.lineType(typeId))._id;
  }

  // One line of a name
  if (name && name !== line.name) {
    const existingLine = await Line.findOne({ name, _id: { $ne: lineId } });
    if (existingLine) {
      throw APIError.resourceInUse('Line', name, ['existing line entry']);
    }
    line.name = name;
  }

  line.setNames(req.body.names);
  line.lastModifiedBy = req.user.id;
  await line.save();

  // Its place: under an area or the plant (null: the top of the tree). Left out: it stays.
  if (parentId !== undefined) {
    if (parentId && !(await Asset.exists({ _id: parentId }))) throw APIError.validation('The place it sits under was not found');
    await treeService.moveNode(line, parentId || null, req.user.id);
  }

  auditLog(req, {
    action: 'UPDATE',
    category: 'asset',
    entityType: 'Line',
    entityId: line._id,
    entityName: line.name,
    before,
    after: {
      lineName: line.name,
      ...(typeId !== undefined && { kind: String(line.assetType) }),
      ...(parentId !== undefined && { under: line.parents?.[0] ? String(line.parents[0]) : null })
    }
  });

  emitUpdate(req, 'LINE_UPDATED', {
    line: {
      _id: line._id,
      lineName: line.name,
      updatedAt: new Date()
    },
    updatedBy: {
      id: req.user.id,
      name: req.user.name
    }
  });

  logger.info('Machine updated successfully', {
    userId: req.user.id,
    lineId: line._id,
    lineName: line.name
  });

  responsePatterns.success(res, line, 'Line updated successfully');
}));

// Retire a line, or bring it back. A retired line is on no board and in no list people pick
// from; what happened on it keeps its name. Its stations go and come back with it.
const setRetired = retired => catchAsync(async (req, res) => {
  const line = await Line.findById(req.params.lineId);
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', req.params.lineId, retired ? 'retire' : 'bring back');
  }
  const was = Boolean(line.switchedOffAt);
  const now = await treeService.setRetired(line, retired, req.user.id);
  if (was !== retired) {
    auditLog(req, {
      action: 'UPDATE',
      category: 'asset',
      entityType: 'Line',
      entityId: line._id,
      entityName: line.name,
      before: { retired: was },
      after: { retired }
    });
    emitUpdate(req, 'LINE_UPDATED', {
      line: { _id: line._id, lineName: line.name, updatedAt: new Date() },
      updatedBy: { id: req.user.id, name: req.user.name }
    });
  }
  responsePatterns.success(res, now, retired ? 'Line retired' : 'Line brought back');
});
const retireRules = [auth(['MANAGE_LINES']), writeOperationsLimiter, ...validationChains.validateLineId, validateRequest];
router.post('/:lineId/retire', retireRules, setRetired(true));
router.post('/:lineId/bring-back', retireRules, setRetired(false));

router.delete('/:lineId', [
  auth(['MANAGE_LINES']),
  writeOperationsLimiter,
  ...validationChains.validateLineId
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const line = await Line.findOne({ _id: req.params.lineId, deletedAt: null });
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', req.params.lineId, 'deletion operation');
  }

  // A line that toolings fit or products run on is not deleted
  await treeService.refuseDeleteIfSetUp(line);

  // A line that anything was reported on stays: the history, the charts and the reports
  // need its name. It is retired instead.
  await treeService.refuseDeleteIfReported(line);

  // The line and what is under it leave the tree; the records stay, marked as removed
  await treeService.removeLine(line, req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'asset',
    entityType: 'Line',
    entityId: line._id,
    entityName: line.name,
    before: { lineName: line.name }
  });

  emitUpdate(req, 'LINE_DELETED', {
    lineId: line._id,
    lineName: line.name,
    deletedBy: {
      id: req.user.id,
      name: req.user.name
    }
  });

  logger.info('Machine deleted successfully', {
    userId: req.user.id,
    lineId: line._id,
    lineName: line.name
  });

  responsePatterns.success(res, null, 'Line removed successfully');
}));

// A resolved issue keeps its fix: the root cause, the actions and the time it was fixed are
// what the charts count. A second resolve (two technicians with the dialog open, the second
// saving some seconds after the first) used to overwrite the first fix and move its time, and
// a status change put the issue back to open with its fix still on it.
// When a fixed problem comes back it is reported again, which is what makes it a repeat.
/**
 * Refuses a person whose role does not hold the permission an action asks for. Seeing the
 * lines used to be enough for everything done to an issue; each action has its own now.
 * @param {string} what - the action in words, for the refusal: "resolve issues"
 */
/**
 * The others who fixed an issue beside the person who records the fix: a colleague, a
 * contractor, an outside firm on record with no sign-in. They are named on the fix with them.
 */
async function alsoFixedBy(issue, named) {
  const people = await require('../services/peopleService').peopleFrom(named);
  people.filter(id => !issue.resolvedBy.some(one => String(one) === id)).forEach(id => issue.resolvedBy.push(id));
}

function refuseWithout(req, permission, what) {
  if (!req.user.hasPermission(permission)) throw APIError.forbidden(`Your role does not let you ${what}`);
}

function refuseIfResolved(issue, status) {
  if (issue.status !== ISSUE_STATUS.RESOLVED) return;
  const again = status === ISSUE_STATUS.RESOLVED;
  throw new APIError({
    status: 409,
    code: 'CONFLICT',
    message: again
      ? 'This issue is already resolved. Close it and open it again to see how it was fixed.'
      : 'A resolved issue stays resolved. If the problem is back, report it again.',
    details: { reason: again ? 'ALREADY_RESOLVED' : 'RESOLVED_STAYS' }
  });
}

/** The temporary-fix part of a fix as the resolve form sends it (JSON, or text from the form with photos) */
const temporaryFrom = (resolution) => {
  const isTemporary = [true, 'true'].includes(resolution?.isTemporary);
  return { isTemporary, needs: isTemporary ? String(resolution.temporaryNeeds || '').trim().slice(0, 200) : undefined };
};

/**
 * "This makes the temporary fix permanent": the resolve form offers it when the same problem
 * is fixed again on a line where a temporary fix is still in place. A fix that is itself
 * temporary can't make another one permanent.
 */
async function makeEarlierFixesPermanent(issue, userId, asked) {
  if (![true, 'true'].includes(asked) || issue.resolution?.temporary?.isTemporary) return;
  const earlier = await Issue.temporaryFixesInPlace({ line: issue.line, _id: { $ne: issue._id }, ...sameProblemAs(issue) });
  for (const one of earlier) {
    one.markFixPermanent(userId, issue._id);
    await one.save();
  }
}

/**
 * The words a resolved note uses for its root cause: the plant's label, as the technician
 * picked it, never the stored key (not "Issue resolved: film_roll_defect")
 */
async function rootCauseLabel(key) {
  if (!key) return 'Unknown root cause';
  return (await listService.byKey('root_causes')).get(key)?.name || key;
}

router.get('/issues', auth(['VIEW_LINES']), readOperationsLimiter, catchAsync(async (req, res) => {
  const { lineIds } = req.query;
  if (!lineIds) {
    throw APIError.validationWithGuidance(
      'Line IDs parameter is required',
      [{ field: 'lineIds', message: 'Provide comma-separated line IDs' }],
      ['Include lineIds query parameter', 'Format: ?lineIds=id1,id2,id3']
    );
  }

  const lineIdArray = lineIds.split(',');

  const existingLines = await Line.countDocuments({
    _id: { $in: lineIdArray }
  });

  if (existingLines !== lineIdArray.length) {
    throw APIError.validationWithGuidance(
      'One or more machine IDs are invalid',
      [{ field: 'lineIds', message: 'Some line IDs do not exist' }],
      ['Verify all machine IDs exist', 'Check for typos in machine IDs', 'Ensure you have access to all machines']
    );
  }

  // Only the issues reported between from and to, when given (the shift report asks for its
  // dates): without them this sends every issue the plant ever logged
  const filter = { line: { $in: lineIdArray } };
  const createdAt = {};
  for (const [param, op] of [['from', '$gte'], ['to', '$lt']]) {
    if (req.query[param] === undefined) continue;
    const when = new Date(req.query[param]);
    if (Number.isNaN(when.getTime())) {
      throw APIError.validation(`${param} must be a date`, [{ field: param, message: 'Use an ISO date' }]);
    }
    createdAt[op] = when;
  }
  if (Object.keys(createdAt).length > 0) filter.createdAt = createdAt;

  // .lean() safe: read-only data returned directly to API response
  const issues = await Issue.find(filter)
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('line', 'name')
    .sort({ createdAt: -1 })
    .lean();

  logger.info('Machine issues retrieved successfully', {
    userId: req.user.id,
    lineCount: lineIdArray.length
  });

  responsePatterns.success(res, { issues }, 'Issues fetched successfully');
}));

router.get('/:lineId/issues', auth(['VIEW_LINES']), readOperationsLimiter, catchAsync(async (req, res) => {
  // .lean() safe: existence check only
  const line = await Line.findById(req.params.lineId).lean();
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', req.params.lineId, 'issue retrieval');
  }

  // With resolvedLimit (the line window): every active issue but only the latest resolved
  // ones, plus how often each problem was reported, for the problem tiles. Without it, the
  // whole history, as before.
  const resolvedLimit = req.query.resolvedLimit === undefined ? null : parseInt(req.query.resolvedLimit, 10);
  if (resolvedLimit !== null && !(resolvedLimit >= 0 && resolvedLimit <= 200)) {
    throw APIError.validation('resolvedLimit must be 0 to 200', [{ field: 'resolvedLimit', message: 'A number from 0 to 200' }]);
  }

  const withDetails = query => withNames(query)
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('recurrences.reportedBy', 'name')
    .sort({ createdAt: -1 })
    .lean(); // .lean() safe: read-only data returned directly to API response

  const lineId = new mongoose.Types.ObjectId(req.params.lineId);
  let issues;
  let extra = {};
  if (resolvedLimit === null) {
    issues = await withDetails(Issue.find({ line: lineId }));
  } else {
    const [active, resolved, resolvedTotal, problemCounts] = await Promise.all([
      withDetails(Issue.find({ line: lineId, status: { $ne: 'resolved' } })),
      withDetails(Issue.find({ line: lineId, status: 'resolved' }).limit(resolvedLimit)),
      Issue.countDocuments({ line: lineId, status: 'resolved' }),
      Issue.aggregate([
        { $match: { line: lineId, deletedAt: null } },
        { $group: { _id: '$description', count: { $sum: 1 } } },
        // By name where counts tie: the tiles on the line window must not swap places
        // between one opening and the next
        { $sort: { count: -1, _id: 1 } },
        { $limit: 50 }
      ])
    ]);
    issues = [...active, ...resolved];
    extra = { resolvedTotal, problemCounts: problemCounts.map(p => ({ problem: p._id, count: p.count })) };
  }

  logger.info('Machine specific issues retrieved', {
    userId: req.user.id,
    lineId: req.params.lineId
  });

  responsePatterns.success(res, { issues, ...extra }, 'Issues fetched successfully');
}));

router.post('/:lineId/issues', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  // A report a tablet held and sent again: the issue it made or added to is the answer, and
  // nothing more is stored (its photos are not taken in a second time)
  catchAsync(async (req, res, next) => {
    const key = clientKeyOf(req);
    const had = key && await Issue.findOne({ line: req.params.lineId, clientKeys: key }).select('_id').lean();
    if (!had) return next();
    const issue = await withNames(Issue.findById(had._id)).populate('createdBy', 'name').lean();
    return responsePatterns.success(res, { ...issue, _alreadyHad: true }, 'This report reached the server before');
  }),
  upload.array('images', 5), 
  ...validationChains.createIssue
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the issue details',
      errors.array(),
      ['Check description format', 'Ensure required fields are completed', 'Verify file uploads are valid']
    );
  }

  // .lean() safe: only reading line name for validation and logging
  const line = await Line.findById(req.params.lineId).lean();
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', req.params.lineId, 'issue creation');
  }
  if (line.switchedOffAt) {
    throw APIError.conflict(`'${line.name}' is retired: nothing new is reported on it.`, { reason: 'LINE_RETIRED' });
  }

  // Optional station: must be one of this line's stations (an asset under its Line)
  const stationId = req.body.stationId || null;
  if (stationId && !(await isStationOfLine(stationId, req.params.lineId))) {
    throw APIError.badRequest('That station does not belong to this line');
  }

  // The kind of call: a problem (when the report names no kind), or one of the plant's other
  // kinds. A call that is not a problem names no problem; it is described by its kind.
  const kind = await callKindService.kindFor(req.body.kindId, req.user.id);
  const isProblem = kind.builtIn === 'problem';

  // The problem must be one of the plant's (by id, or its exact name); the issue stores its
  // id and its current name
  // "Something else": a problem that is not in the list, in the person's own words or as a
  // photo alone. It names no problem until whoever keeps the list makes it one.
  const somethingElse = isProblem && (req.body.somethingElse === 'true' || req.body.somethingElse === true);
  const ownWords = somethingElse ? String(req.body.words || '').trim().slice(0, 300) : '';
  if (somethingElse && !ownWords && !(req.files || []).length) {
    throw APIError.validation('Say what it is in a few words, or add a photo');
  }
  const problem = isProblem && !somethingElse ? await resolveProblem({ problemId: req.body.problemId, description: req.body.description }) : null;
  req.body.description = somethingElse ? (ownWords || 'Something else') : isProblem ? problem.problemName : kind.name;

  // Check if this is a quality-related issue
  // With the Quality holds module off, quality problems are logged as normal issues
  const isQualityRelated = isProblem && (req.body.isQualityRelated === 'true' || req.body.isQualityRelated === true)
    && await isModuleOn('quality');
  
  // Parse quality product IDs from FormData array format
  let qualityProductIds = [];
  if (isQualityRelated) {
    // Try indexed format first (qualityProductIds[0], qualityProductIds[1], etc.)
    let i = 0;
    while (req.body[`qualityProductIds[${i}]`]) {
      qualityProductIds.push(req.body[`qualityProductIds[${i}]`]);
      i++;
    }
    
    // If no indexed format found, try direct array format
    if (qualityProductIds.length === 0 && req.body.qualityProductIds) {
      if (Array.isArray(req.body.qualityProductIds)) {
        qualityProductIds = req.body.qualityProductIds;
      } else if (typeof req.body.qualityProductIds === 'string') {
        // Single value sent as string
        qualityProductIds = [req.body.qualityProductIds];
      }
    }
  }
  const qualityToolingId = req.body.qualityToolingId;

  // Stopped, or only running badly: said or not
  const lineState = ['stopped', 'running_badly'].includes(req.body.lineState) ? req.body.lineState : null;
  // Urgent, and who it asks for (one of the plant's trades, or a person), each as said
  const urgent = req.body.urgent === 'true' || req.body.urgent === true;
  const asksFor = await whoItAsksFor(req.body);

  // The plant's own fields on the report form, and the form's fields it made needed. A
  // report that adds to an open issue is asked the same and keeps its own answers.
  req.reportAnswers = await formService.onSave('issue_report', req.body, {
    by: req.user.id,
    values: { stationId, additionalComments: (req.body.additionalComments || '').trim(), images: req.files || [] }
  });

  // ==================== DUPLICATE / RECURRENCE CHECK ====================
  // Instead of blocking duplicate issues, log a recurrence on the existing issue.
  // If the existing issue is deferred (long_term_action), auto-reopen it to 'open'.
  const activeStatuses = [ISSUE_STATUS.OPEN, ISSUE_STATUS.IN_PROGRESS, ISSUE_STATUS.LONG_TERM_ACTION];

  if (isQualityRelated && qualityProductIds.length > 0) {
    // For quality issues: check if same issue exists with the same tooling (or, on a line
    // that runs none, with no tooling) AND overlapping products
    // No .lean() — we need document methods for addRecurrence
    const existingQualityIssue = await Issue.findOne({
      line: req.params.lineId,
      description: req.body.description,
      status: { $in: activeStatuses },
      isQualityRelated: true,
      // (the tooling is on the issue's hold)
      _id: { $in: await Hold.distinct('issue', { line: req.params.lineId, affectedTooling: qualityToolingId || null }) },
      station: stationId
    }).populate('qualityHold');

    if (existingQualityIssue) {
      const selectedProducts = await Product.find({ _id: { $in: qualityProductIds } }).select('productName');
      const selectedProductNames = selectedProducts.map(p => p.productName);

      const existingProductNames = existingQualityIssue.qualityHold?.affectedProductNames || [];
      const overlappingProducts = selectedProductNames.filter(pn => existingProductNames.includes(pn));

      // Only treat as recurrence if ALL selected products overlap with existing issue
      if (overlappingProducts.length > 0 && overlappingProducts.length === selectedProductNames.length) {
        return handleIssueRecurrence(existingQualityIssue, req, line, res);
      }
    }
  } else if (!somethingElse) {
    // (two reports in people's own words are never taken for the same thing)
    // For non-quality issues: check line + station + description
    // (the same problem at two different stations is two issues; station null also matches issues without the field)
    // The same problem already open on this line and station: the report adds to that issue,
    // whichever tooling was ticked
    const duplicateQuery = {
      line: req.params.lineId,
      station: stationId,
      // The same problem, or the same kind of call, still open here
      ...(isProblem
        ? { $or: [{ problem: problem._id }, { problem: { $exists: false }, description: problem.problemName }] }
        : { 'kind.id': kind._id }),
      status: { $in: activeStatuses }
    };

    // No .lean() — we need document methods for addRecurrence
    const existingIssue = await Issue.findOne(duplicateQuery);

    if (existingIssue) {
      return handleIssueRecurrence(existingIssue, req, line, res);
    }
  }
  // ==================== END DUPLICATE / RECURRENCE CHECK ====================

  const issueData = {
    ...(problem && { problem: problem._id }),
    ...(somethingElse && { unlisted: { words: ownWords, at: new Date() } }),
    // Its kind as it is now: the name, the icon and the rules stay with the call
    ...callKindService.stamp(kind),
    urgent,
    lineState,
    ...(asksFor && { asksFor }),
    description: req.body.description,
    additionalComments: req.body.additionalComments || '',
    answers: req.reportAnswers,
    createdBy: req.user.id,
    line: req.params.lineId,
    station: stationId,
    // What the line was making when this was reported (never read as a cause), and whether
    // that was a trial run: { run, trial }
    ...(await runService.stampFor(req.params.lineId)),
    status: ISSUE_STATUS.OPEN
  };
  // A kind that is counted only: the person already dealt with it, so it is closed as it is sent
  if (kind.countedOnly) {
    Object.assign(issueData, { status: ISSUE_STATUS.RESOLVED, resolvedBy: [req.user.id], resolvedAt: new Date() });
  }

  // A quality problem asks for a hold: a record of its own, made once the issue is saved
  let askedHold = null;
  if (isQualityRelated) {
    const selectedProducts = await Product.find({ _id: { $in: qualityProductIds } }).select('productName');
    issueData.isQualityRelated = true;
    askedHold = { tooling: qualityToolingId || null, productNames: selectedProducts.map(p => p.productName), productIds: selectedProducts.map(p => p._id) };
  }

  const issue = new Issue({ ...issueData, ...(clientKeyOf(req) && { clientKeys: [clientKeyOf(req)] }) });

  if (req.files && req.files.length > 0) {
    req.files.forEach(file => {
      issue.addAttachment(file, req.user.id);
    });
  }

  await issue.save();
  if (askedHold) await holdService.askFor(issue, askedHold);

  // Fire-and-forget AI analysis (of a problem: another kind of call has nothing to analyse)
  if (isProblem) setImmediate(() => triggerAnalysis(issue._id, 'created', req.app.locals.io));

  const populatedIssue = await issue.populate([
    { path: 'createdBy', select: 'name' },
    ...ISSUE_NAMES
  ]);

  // Nobody is called for something that is already dealt with
  if (!kind.countedOnly) tellService.happened('call.reported', {
    title: `${line.name}: ${issue.description}`, body: issue.additionalComments?.trim() || '', link: '/dashboard',
    line: line._id, urgent: issue.urgent === true, about: { kind: 'issue', item: issue._id, line: line._id },
    alert: {
    event: 'issue.reported',
    priority: 'HIGH',
    issueId: issue._id.toString(),
    lineId: line._id.toString(),
    lineName: line.name,
    description: issue.description,
    station: populatedIssue.station?.name,
    stationNames: populatedIssue.station?.names,
    details: issue.additionalComments?.trim(),
    reportedBy: populatedIssue.createdBy?.name,
    photoCount: issue.attachments?.length || 0
    }
  });

  emitUpdate(req, 'ISSUE_CREATED', {
    lineId: req.params.lineId,
    lineName: line.name,
    issue: {
      _id: populatedIssue._id,
      description: populatedIssue.description,
      status: populatedIssue.status,
      createdBy: populatedIssue.createdBy,
      createdAt: populatedIssue.createdAt,
      attachmentCount: populatedIssue.attachments?.length || 0,
      isQualityRelated: isQualityRelated
    },
    priority: 'HIGH' 
  });

  logger.info('Issue created successfully', {
    userId: req.user.id,
    lineId: req.params.lineId,
    issueId: issue._id,
    attachmentCount: issue.attachmentCount,
    isQualityRelated: isQualityRelated
  });

  responsePatterns.created(res, populatedIssue, 'Issue added successfully');
}));

router.put('/:lineId/issues/:issueId/edit', [
  auth(['VIEW_LINES']),
  upload.array('images', 5),
  ...validationChains.updateIssue
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the issue update details',
      errors.array(),
      ['Check field formats', 'Ensure file uploads are valid', 'Verify required fields']
    );
  }

  const { lineId, issueId } = req.params;
  const { description, additionalComments } = req.body;

  // .lean() safe: only reading line name for error messages
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', lineId, 'issue update');
  }

  // NO .lean() here: issue uses document methods (.canUserEdit, .updateWithTracking, .save, etc.)
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.resourceNotFoundWithContext('Issue', issueId, `line ${line.name}`);
  }

  if (!issue.canUserEdit(req.user)) {
    throw APIError.forbidden('You can only edit your own issues or you need super admin permissions');
  }

  // A changed problem must be one of the plant's, and the issue then points at it
  let newDescription = description;
  if (description !== undefined && description !== issue.description) {
    const problem = await resolveProblem({ problemId: req.body.problemId, description });
    issue.problem = problem._id;
    newDescription = problem.problemName;
  }
  issue.updateWithTracking({
    description: newDescription,
    additionalComments
  }, req.user.id);

  if (req.files && req.files.length > 0) {
    req.files.forEach(file => {
      issue.addAttachment(file, req.user.id);
    });
  }

  await issue.save();

  // Fire-and-forget AI re-analysis
  if (issue.status !== ISSUE_STATUS.RESOLVED) {
    setImmediate(() => triggerAnalysis(issue._id, 'edited', req.app.locals.io));
  }

  logger.info('Issue updated successfully', {
    userId: req.user.id,
    lineId,
    issueId,
    hasNewAttachments: req.files?.length > 0
  });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('lastEditedBy', 'name')
    .lean();

  emitUpdate(req, 'ISSUE_UPDATED', { lineId, issue: populatedIssue, updatedBy: req.user.id });
  responsePatterns.success(res, populatedIssue, 'Issue updated successfully');
}));

router.delete('/:lineId/issues/:issueId', [
  auth(['VIEW_LINES']),
  ...validationChains.validateIssueId
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const { lineId, issueId } = req.params;

  // .lean() safe: only reading line name for logging/events
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.resourceNotFoundWithContext('Line', lineId, 'issue status update');
  }

  // NO .lean() here: issue uses .canUserEdit() document method
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (!issue.canUserEdit(req.user)) {
    throw APIError.forbidden('You can only delete your own issues or you need super admin permissions');
  }

  // Store isQualityRelated before deletion for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  const inaccessibleFiles = [];
  for (const attachment of issue.attachments) {
    try {
      await fs.access(attachment.path);
    } catch (error) {
      inaccessibleFiles.push(attachment.filename);
    }
  }

  if (inaccessibleFiles.length > 0) {
    logger.warn('Some attachment files already missing during deletion', {
      issueId,
      missingFiles: inaccessibleFiles
    });
  }

  // Collect all attachments for parallel deletion
  const allAttachments = [
    ...issue.attachments,
    ...(issue.resolution?.resolutionAttachments || [])
  ];

  // Delete all attachments in parallel using Promise.all for better performance
  const deletionResults = await Promise.all(
    allAttachments.map(async (attachment) => {
      try {
        const publicId = attachment.cloudinaryId || attachment.filename;
        if (!await deleteCloudinaryFile(publicId, 'issue-delete')) throw new Error('File not deleted');
        return { success: true, filename: attachment.filename };
      } catch (error) {
        return { success: false, filename: attachment.filename, error: error.message };
      }
    })
  );

  // Check for any failures
  const fileDeletionErrors = deletionResults.filter(r => !r.success);
  if (fileDeletionErrors.length > 0) {
    const failedFiles = fileDeletionErrors.map(err => err.filename);
    throw APIError.fileOperationFailed(
      'delete attachments',
      failedFiles,
      'File deletion service unavailable'
    );
  }

  // Soft-delete the issue (never hard-deleted)
  const beforeSnapshot = issue.toObject();
  await issue.softDelete(req.user.id);

  auditLog(req, {
    action: 'DELETE',
    category: 'asset',
    entityType: 'Issue',
    entityId: issue._id,
    entityName: issue.description,
    before: beforeSnapshot,
    after: null
  });

  emitUpdate(req, 'ISSUE_DELETED', {
    lineId,
    lineName: line.name,
    issueId,
    isQualityRelated,
    deletedBy: {
      id: req.user.id,
      name: req.user.name
    }
  });

  logger.info('Issue deleted successfully', {
    userId: req.user.id,
    lineId,
    issueId,
    deletedAttachments: issue.attachments.length,
    deletedResolutionAttachments: issue.resolution?.resolutionAttachments?.length || 0
  });

  responsePatterns.success(res, null, 'Issue deleted successfully');
}));

// New endpoint to handle resolution with attachments
router.put('/:lineId/issues/:issueId/resolve-with-attachments', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  upload.array('images', 5),
  normalizeFormData,
  ...validationChains.updateIssueStatus
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the resolution details',
      errors.array(),
      ['Check root cause selection', 'Ensure actions taken are selected', 'Verify file uploads are valid']
    );
  }

  const { lineId, issueId } = req.params;
  const { status } = req.body;
  
  // Resolution data is already normalized by normalizeFormData middleware
  const resolution = req.body.resolution || {
    rootCause: '',
    actionsTaken: [],
    additionalComments: ''
  };

  // .lean() safe: only reading line name for error messages
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses document methods (.save, .addResolutionAttachment, etc.)
  const issue = await Issue.findOne({
    _id: issueId,
    line: lineId
  });

  if (!issue) {
    throw APIError.resourceNotFoundWithContext('Issue', issueId, `line ${line.name}`);
  }
  refuseIfResolved(issue, status);

  // Validate resolution is complete
  if (status === ISSUE_STATUS.RESOLVED) {
    if (!resolution.rootCause) {
      throw APIError.validationWithGuidance(
        'Root cause is required when resolving an issue',
        [{ field: 'resolution.rootCause', message: 'Root cause must be selected' }],
        ['Select a root cause from the dropdown']
      );
    }
    if (!resolution.actionsTaken || resolution.actionsTaken.length === 0) {
      throw APIError.validationWithGuidance(
        'Actions taken are required when resolving an issue',
        [{ field: 'resolution.actionsTaken', message: 'At least one action must be selected' }],
        ['Select one or more actions taken', 'Choose all that apply']
      );
    }
  }

  const previousStatus = issue.status;

  // Update issue resolution
  if (status === ISSUE_STATUS.RESOLVED) {
    if (!issue.resolvedBy.includes(req.user.id)) {
      issue.resolvedBy.push(req.user.id);
      issue.resolvedAt = new Date();
    }
    await alsoFixedBy(issue, req.body.alsoFixedBy);

    // Clear monitoring if active
    if (issue.monitoring?.isMonitoring) {
      issue.monitoring.isMonitoring = false;
    }

    const answers = await fixAnswers(req, issue, resolution);
    issue.resolution = {
      rootCause: resolution.rootCause || '',
      actionsTaken: resolution.actionsTaken,
      additionalComments: resolution.additionalComments,
      resolutionAttachments: issue.resolution?.resolutionAttachments || [],
      temporary: temporaryFrom(resolution),
      answers
    };
    
    // Add resolution attachments if provided
    if (req.files && req.files.length > 0) {
      // Check total attachment count
      const existingCount = issue.resolution?.resolutionAttachments?.length || 0;
      const newCount = req.files.length;
      const totalCount = existingCount + newCount;
      
      if (totalCount > 5) {
        throw APIError.validationWithGuidance(
          `Cannot add ${newCount} files. Maximum 5 resolution attachments allowed (currently have ${existingCount})`,
          [{ field: 'images', message: 'Too many attachments' }],
          ['Remove some existing attachments first', 'Upload fewer files']
        );
      }
      
      req.files.forEach(file => {
        issue.addResolutionAttachment(file, req.user.id);
      });
    }
  }

  // Add system work note for resolution
  if (status === ISSUE_STATUS.RESOLVED) {
    const rootCauseText = await rootCauseLabel(issue.resolution.rootCause);
    await issue.addWorkNote(
      `Issue resolved: ${rootCauseText}`,
      req.user.id,
      { isSystemGenerated: true, eventType: 'resolved', messageKey: 'resolved', params: { cause: rootCauseText, causeKey: issue.resolution.rootCause || null } }
    );
  } else {
    await issue.addStatusChangeNote(previousStatus, status, req.user.id, req.user.name);
  }

  issue.status = status;
  await issue.save();
  if (status === ISSUE_STATUS.RESOLVED) await makeEarlierFixesPermanent(issue, req.user.id, req.body.makesPermanent);

  // Store isQualityRelated for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  emitUpdate(req, 'ISSUE_STATUS_UPDATED', {
    lineId,
    lineName: line.name,
    issueId,
    previousStatus,
    newStatus: status,
    resolution: resolution,
    hasResolutionAttachments: req.files?.length > 0,
    isQualityRelated,
    updatedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: status === ISSUE_STATUS.RESOLVED ? 'MEDIUM' : 'HIGH'
  });

  logger.info('Issue resolved with attachments', {
    userId: req.user.id,
    lineId,
    issueId,
    newStatus: status,
    resolutionAttachmentCount: req.files?.length || 0
  });

  // Re-populate the issue with user references before returning
  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Issue resolved successfully');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/seen
 * "Seen, coming": a person who works on issues says they have seen the call, before anyone
 * starts on it. The person who sent it then knows someone is coming.
 */
router.post('/:lineId/issues/:issueId/seen', [auth(['VIEW_LINES', 'WORK_ON_ISSUES']), writeOperationsLimiter], catchAsync(async (req, res) => {
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  if (issue.status !== ISSUE_STATUS.OPEN) throw APIError.conflict('Someone is on it already, or it is closed', { reason: 'NOT_WAITING' });
  if (!issue.seen.some(one => String(one.by) === String(req.user.id))) {
    issue.seen.push({ by: req.user.id, name: req.user.name, at: new Date() });
    issue.addWorkNote(`Seen by ${req.user.name}, coming.`, req.user.id, { isSystemGenerated: true, eventType: 'seen', messageKey: 'seen', params: { name: req.user.name } });
    await issue.save();
    emitUpdate(req, 'ISSUE_UPDATED', { lineId, issueId, updatedBy: req.user.id });
  }
  const populatedIssue = await withNames(Issue.findById(issueId)).populate('createdBy', 'name').populate('workNotes.createdBy', 'name').lean();
  responsePatterns.success(res, populatedIssue, 'Seen');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/off-it
 * "I'm off it": a person who is on a call hands it to a named person ({ to }), or leaves it
 * (nobody left on it: it goes back to waiting). A note says where the job stands.
 * Someone who may change other people's reports can take a person off a call too ({ person }).
 */
router.post('/:lineId/issues/:issueId/off-it', [
  auth(['VIEW_LINES', 'WORK_ON_ISSUES']),
  writeOperationsLimiter,
  body('to').optional({ checkFalsy: true }).isMongoId().withMessage('Pick a person'),
  body('person').optional({ checkFalsy: true }).isMongoId().withMessage('Pick a person'),
  body('note').optional({ nullable: true }).isString().withMessage('A note is text').trim().isLength({ max: 300 }).withMessage('A note has up to 300 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Please fix what was sent', errors.array());
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  if (issue.status !== ISSUE_STATUS.IN_PROGRESS) throw APIError.conflict('Nobody is on this one', { reason: 'NOT_IN_PROGRESS' });

  // Who comes off it: the person asking, or someone they may take off it
  const leaving = String(req.body.person || req.user.id);
  if (leaving !== String(req.user.id)) refuseWithout(req, 'EDIT_REPORTS', 'take someone else off a call');
  if (!issue.inProgressBy.some(id => String(id) === leaving)) throw APIError.conflict('That person is not on this one', { reason: 'NOT_ON_IT' });
  const User = require('../models/User');
  const who = leaving === String(req.user.id) ? req.user.name : (await User.findById(leaving).select('name').lean())?.name || 'Someone';

  let to = null;
  if (req.body.to) {
    to = await User.findOne({ _id: req.body.to, deletedAt: null }).select('name noSignIn endsOn');
    if (!to || to.noSignIn || to.hasEnded()) throw APIError.validation('Pick a person who can take it');
    if (String(to._id) === leaving) throw APIError.validation('Pick someone else');
  }
  const note = req.body.note ? ` ${req.body.note}` : '';
  issue.inProgressBy = issue.inProgressBy.filter(id => String(id) !== leaving);
  if (to) {
    if (!issue.inProgressBy.some(id => String(id) === String(to._id))) issue.inProgressBy.push(to._id);
    issue.addWorkNote(`${who} handed it to ${to.name}.${note}`.slice(0, 500), req.user.id, { isSystemGenerated: true, eventType: 'handed_on', messageKey: 'handedTo', params: { name: who, to: to.name, note: req.body.note || '' } });
  } else {
    issue.addWorkNote(`${who} is off it.${note}`.slice(0, 500), req.user.id, { isSystemGenerated: true, eventType: 'handed_on', messageKey: 'offIt', params: { name: who, note: req.body.note || '' } });
    // Nobody left on it: back to waiting, for whoever sees it next
    if (!issue.inProgressBy.length) {
      issue.status = ISSUE_STATUS.OPEN;
      issue.backToWaitingAt = new Date();
      issue.seen = [];
    }
  }
  await issue.save();
  emitUpdate(req, 'ISSUE_STATUS_UPDATED', { lineId, issueId, previousStatus: ISSUE_STATUS.IN_PROGRESS, newStatus: issue.status, updatedBy: { id: req.user.id, name: req.user.name }, priority: 'MEDIUM' });
  const populatedIssue = await withNames(Issue.findById(issueId)).populate('createdBy', 'name').populate('inProgressBy', 'name').populate('workNotes.createdBy', 'name').lean();
  responsePatterns.success(res, populatedIssue, to ? 'Handed on' : 'Off it');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/move
 * A report sent on the wrong line is moved to the right one: { toLineId }. By the person
 * who sent it while it is not resolved, or by whoever may change other people's reports.
 * It keeps who reported it and when; its station goes (a station is the other line's), and
 * it is stamped with what the right line was making now. Refused where the same thing is
 * already open on that line.
 */
router.post('/:lineId/issues/:issueId/move', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  body('toLineId').isMongoId().withMessage('Pick the line it belongs on')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Pick the line it belongs on', errors.array());
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  if (issue.status === ISSUE_STATUS.RESOLVED) throw APIError.conflict('A closed one stays where it was', { reason: 'ALREADY_RESOLVED' });
  if (!issue.canUserEdit(req.user)) throw APIError.forbidden('You can move your own report, or you need the right to change other people\'s');

  const [from, to] = await Promise.all([Line.findById(lineId).select('name').lean(), Line.findById(req.body.toLineId).select('name switchedOffAt').lean()]);
  if (!to) throw APIError.validation('That line was not found');
  if (String(to._id) === String(lineId)) throw APIError.validation('It is on that line already');
  if (to.switchedOffAt) throw APIError.conflict(`'${to.name}' is retired: nothing new is reported on it.`, { reason: 'LINE_RETIRED' });

  // The same problem, or the same kind of call, already open there (a report in a person's
  // own words is never taken for another)
  if (!issue.unlisted?.at || issue.problem) {
    const sameThere = await Issue.exists({
      line: to._id,
      status: { $in: [ISSUE_STATUS.OPEN, ISSUE_STATUS.IN_PROGRESS, ISSUE_STATUS.LONG_TERM_ACTION] },
      ...(issue.isProblem === false ? { 'kind.id': issue.kind?.id } : { $or: [{ problem: issue.problem }, { problem: { $exists: false }, description: issue.description }] })
    });
    if (sameThere) throw APIError.conflict(`The same thing is already open on '${to.name}'. Add to that one there, and remove this report.`, { reason: 'SAME_OPEN_THERE' });
  }

  issue.line = to._id;
  issue.station = null;
  Object.assign(issue, await runService.stampFor(to._id));
  issue.addWorkNote(`Moved from ${from?.name || 'another line'} to ${to.name} by ${req.user.name}.`, req.user.id, {
    isSystemGenerated: true, eventType: 'moved', messageKey: 'moved', params: { from: from?.name || '', to: to.name, name: req.user.name }
  });
  await issue.save();

  // Both lines' boards and windows hear it
  emitUpdate(req, 'ISSUE_DELETED', { lineId, issueId, deletedBy: { id: req.user.id, name: req.user.name } });
  emitUpdate(req, 'ISSUE_UPDATED', { lineId: String(to._id), issueId, updatedBy: req.user.id });
  auditLog(req, { action: 'UPDATE', category: 'issue', entityType: 'Issue', entityId: issue._id, entityName: issue.description, before: { line: from?.name }, after: { line: to.name } });
  responsePatterns.success(res, { issueId: issue._id, line: { _id: to._id, name: to.name } }, 'Moved');
}));

/**
 * PUT /api/lines/:lineId/issues/:issueId/line-state
 * Say what the line is doing because of this call: { lineState: 'stopped' | 'running_badly' | null }.
 * The person who sent it, whoever works on issues, or whoever may change reports: a line
 * starts running again while the fix carries on. It sets the order on the board.
 */
router.put('/:lineId/issues/:issueId/line-state', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  body('lineState').custom(value => [null, '', 'stopped', 'running_badly'].includes(value)).withMessage('Stopped, running badly, or nothing said')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Say what the line is doing', errors.array());
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  if (issue.status === ISSUE_STATUS.RESOLVED) throw APIError.conflict('This one is closed', { reason: 'ALREADY_RESOLVED' });
  const mine = String(issue.createdBy) === String(req.user.id);
  if (!mine && !req.user.hasPermission('WORK_ON_ISSUES')) refuseWithout(req, 'EDIT_REPORTS', 'say what the line is doing on a call someone else sent');
  issue.lineState = req.body.lineState || null;
  await issue.save();
  emitUpdate(req, 'ISSUE_UPDATED', { lineId, issueId, updatedBy: req.user.id });
  const populatedIssue = await withNames(Issue.findById(issueId)).populate('createdBy', 'name').populate('inProgressBy', 'name').populate('workNotes.createdBy', 'name').lean();
  responsePatterns.success(res, populatedIssue, 'Said');
}));

/**
 * PUT /api/lines/:lineId/issues/:issueId/urgency
 * Say a call is urgent, or that it is not: { urgent }. The person who sent it, or whoever
 * may change other people's reports. It sets the order of the calls on a line.
 */
router.put('/:lineId/issues/:issueId/urgency', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  body('urgent').isBoolean().withMessage('urgent is true or false')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Say whether it is urgent', errors.array());
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  if (issue.status === ISSUE_STATUS.RESOLVED) throw APIError.conflict('This one is closed', { reason: 'ALREADY_RESOLVED' });
  if (String(issue.createdBy) !== String(req.user.id)) refuseWithout(req, 'EDIT_REPORTS', 'change the urgency of a call someone else sent');
  issue.urgent = req.body.urgent === true || req.body.urgent === 'true';
  await issue.save();
  emitUpdate(req, 'ISSUE_UPDATED', { lineId, issueId, updatedBy: req.user.id });
  const populatedIssue = await withNames(Issue.findById(issueId)).populate('createdBy', 'name').populate('inProgressBy', 'name').populate('workNotes.createdBy', 'name').lean();
  responsePatterns.success(res, populatedIssue, issue.urgent ? 'Marked urgent' : 'No longer urgent');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/close
 * Close a call of a kind that asks for no fix (waiting for material, need help): one tap,
 * with a note if the person has one. The people who work on issues close it, and so does
 * the person who sent it. A problem is closed with its fix (the resolve routes above).
 */
router.post('/:lineId/issues/:issueId/close', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  body('note').optional({ nullable: true }).isString().withMessage('A note is text').trim().isLength({ max: 500 }).withMessage('A note has up to 500 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw APIError.validation('Please fix the note', errors.array());
  const { lineId, issueId } = req.params;
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.notFound('Issue not found');
  refuseIfResolved(issue, ISSUE_STATUS.RESOLVED);
  if (issue.isProblem !== false || issue.kind?.asksFix) {
    throw APIError.validation('This one is closed with its fix: a root cause and what was done');
  }
  if (String(issue.createdBy) !== String(req.user.id)) refuseWithout(req, 'WORK_ON_ISSUES', 'close a call someone else sent');

  const previousStatus = issue.status;
  issue.resolvedBy.push(req.user.id);
  issue.resolvedAt = new Date();
  issue.resolution = { actionsTaken: [], additionalComments: req.body.note || '' };
  await issue.addStatusChangeNote(previousStatus, ISSUE_STATUS.RESOLVED, req.user.id, req.user.name);
  issue.status = ISSUE_STATUS.RESOLVED;
  await issue.save();

  const line = await Line.findById(lineId).select('name').lean();
  emitUpdate(req, 'ISSUE_STATUS_UPDATED', {
    lineId, lineName: line?.name, issueId, previousStatus, newStatus: ISSUE_STATUS.RESOLVED,
    updatedBy: { id: req.user.id, name: req.user.name }, priority: 'MEDIUM'
  });
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();
  responsePatterns.success(res, populatedIssue, 'Call closed');
}));

/**
 * PUT /api/lines/:lineId/issues/:issueId/resolution
 * Correct a fix that was recorded wrong: the root cause, the actions or the details. The
 * fix it replaces stays on the issue with who corrected it and why; the time it was fixed
 * and the people who fixed it do not change, so time to fix stays what it was.
 */
router.put('/:lineId/issues/:issueId/resolution', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  ...validationChains.correctFix
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the correction',
      errors.array(),
      ['Pick a root cause and at least one action', 'Say why the fix is being corrected']
    );
  }

  const { lineId, issueId } = req.params;
  const { resolution, reason } = req.body;

  // .lean() safe: only reading line name for error messages
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses document methods (.correctFix, .addWorkNote, .save)
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.resourceNotFoundWithContext('Issue', issueId, `line ${line.name}`);
  }
  if (issue.status !== ISSUE_STATUS.RESOLVED) {
    throw new APIError({ status: 409, code: 'CONFLICT', message: 'Only a resolved issue has a fix to correct.', details: { reason: 'NOT_RESOLVED' } });
  }
  if (!issue.canUserCorrectFix(req.user.id, req.user.permissions || [])) {
    throw APIError.forbidden('Only the people who fixed this issue, or someone whose role lets them correct other people\'s fixes, can correct its fix');
  }

  // "Correct the fix" can change what it belongs to as well
  await belongsToService.take(issue, req.body);
  const { causeChanged, previousRootCause } = issue.correctFix({
    rootCause: resolution.rootCause,
    actionsTaken: resolution.actionsTaken,
    additionalComments: resolution.additionalComments
  }, reason, req.user.id);

  // The plant's own fields on the fix are corrected with it
  issue.resolution.answers = await fixAnswers(req, issue, resolution);

  if (causeChanged) {
    const [from, to] = await Promise.all([rootCauseLabel(previousRootCause), rootCauseLabel(resolution.rootCause)]);
    issue.addWorkNote(`Fix corrected: root cause changed from ${from} to ${to}. Why: ${reason}`.slice(0, 500), req.user.id, {
      isSystemGenerated: true, eventType: 'fix_corrected', messageKey: 'fixCorrectedCause',
      params: { fromCause: from, toCause: to, fromKey: previousRootCause || null, toKey: resolution.rootCause, reason }
    });
  } else {
    issue.addWorkNote(`Fix corrected. Why: ${reason}`.slice(0, 500), req.user.id, {
      isSystemGenerated: true, eventType: 'fix_corrected', messageKey: 'fixCorrected', params: { reason }
    });
  }
  await issue.save();

  logger.info('Fix corrected', { userId: req.user.id, lineId, issueId, causeChanged });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  emitUpdate(req, 'ISSUE_UPDATED', { lineId, issue: populatedIssue, updatedBy: req.user.id });
  responsePatterns.success(res, populatedIssue, 'Fix corrected');
}));

// Update issue status (handles resolution with or without attachments)
router.put('/:lineId/issues/:issueId', [
  auth(['VIEW_LINES']),
  upload.array('images', 5), // Optional - only processes if multipart
  normalizeFormData,         // Normalize FormData structure if present
  ...validationChains.updateIssueStatus
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the status update details',
      errors.array(),
      ['Check status value', 'Provide resolution if resolving', 'Ensure valid status transition']
    );
  }

  const { status, resolution } = req.body;
  const { lineId, issueId } = req.params;

  // .lean() safe: only reading line name for error messages/logging
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses document methods (.save, .addResolutionAttachment, etc.)
  const issue = await Issue.findOne({
    _id: issueId,
    line: lineId
  });

  if (!issue) {
    throw APIError.resourceNotFoundWithContext('Issue', issueId, `line ${line.name}`);
  }
  refuseIfResolved(issue, status);
  // Each thing a person does with an issue is its own permission: resolving it, or working
  // on it (taking it, or putting it back)
  refuseWithout(req, status === ISSUE_STATUS.RESOLVED ? 'RESOLVE_ISSUES' : 'WORK_ON_ISSUES',
    status === ISSUE_STATUS.RESOLVED ? 'resolve issues' : 'work on issues');
  // What it belongs to, said with the fix (asked at resolve and defer, never at report)
  if (status === ISSUE_STATUS.RESOLVED) await belongsToService.take(issue, req.body);

  const previousStatus = issue.status;
  if (status === ISSUE_STATUS.IN_PROGRESS && !issue.inProgressBy.includes(req.user.id)) {
    issue.inProgressBy.push(req.user.id);
    // Keep when work first started; a second technician joining doesn't reset it
    // (a call that went back to waiting after "I'm off it" keeps the time it first started)
    if (!issue.inProgressAt || (previousStatus === ISSUE_STATUS.OPEN && !issue.backToWaitingAt)) issue.inProgressAt = new Date();
  }

  if (status === ISSUE_STATUS.RESOLVED) {
    if (!resolution || typeof resolution === 'string') {
      // Handle old format (string resolution)
      if (!resolution) {
        throw APIError.validationWithGuidance(
          'Resolution description is required when resolving an issue',
          [{ field: 'resolution', message: 'Resolution description must be provided' }],
          ['Describe what was done to fix the issue', 'Include details for future reference']
        );
      }
      issue.resolution = resolution;
    } else {
      // Handle new format (object with rootCause, actionsTaken, etc.)
      if (!resolution.rootCause) {
        throw APIError.validationWithGuidance(
          'Root cause is required when resolving an issue',
          [{ field: 'resolution.rootCause', message: 'Root cause must be selected' }],
          ['Select a root cause from the dropdown']
        );
      }
      if (!resolution.actionsTaken || resolution.actionsTaken.length === 0) {
        throw APIError.validationWithGuidance(
          'Actions taken are required when resolving an issue',
          [{ field: 'resolution.actionsTaken', message: 'At least one action must be selected' }],
          ['Select one or more actions taken', 'Choose all that apply']
        );
      }

      // Clear monitoring if active
      if (issue.monitoring?.isMonitoring) {
        issue.monitoring.isMonitoring = false;
      }

      const answers = await fixAnswers(req, issue, resolution);
      issue.resolution = {
        rootCause: resolution.rootCause || '',
        actionsTaken: resolution.actionsTaken,
        additionalComments: resolution.additionalComments || '',
        resolutionAttachments: issue.resolution?.resolutionAttachments || [],
        temporary: temporaryFrom(resolution),
        answers
      };
    }
    
    if (!issue.resolvedBy.includes(req.user.id)) {
      issue.resolvedBy.push(req.user.id);
      issue.resolvedAt = new Date();  
    }
    await alsoFixedBy(issue, req.body.alsoFixedBy);
    
    // Handle file attachments if present
    if (req.files && req.files.length > 0) {
      // Initialize resolution attachments if needed
      if (typeof issue.resolution === 'string') {
        // Convert string resolution to object format
        issue.resolution = {
          description: issue.resolution,
          resolutionAttachments: []
        };
      }
      if (!issue.resolution.resolutionAttachments) {
        issue.resolution.resolutionAttachments = [];
      }
      
      // Check total attachment count
      const existingCount = issue.resolution.resolutionAttachments.length;
      const newCount = req.files.length;
      const totalCount = existingCount + newCount;
      
      if (totalCount > 5) {
        throw APIError.validationWithGuidance(
          `Cannot add ${newCount} files. Maximum 5 resolution attachments allowed (currently have ${existingCount})`,
          [{ field: 'images', message: 'Too many attachments' }],
          ['Remove some existing attachments first', 'Upload fewer files']
        );
      }
      
      // Add each file as a resolution attachment
      req.files.forEach(file => {
        issue.addResolutionAttachment(file, req.user.id);
      });
    }
  }

  // Add system work note for status transitions
  if (status === ISSUE_STATUS.RESOLVED && typeof issue.resolution === 'object') {
    const rootCauseText = await rootCauseLabel(issue.resolution.rootCause);
    await issue.addWorkNote(
      `Issue resolved: ${rootCauseText}`,
      req.user.id,
      { isSystemGenerated: true, eventType: 'resolved', messageKey: 'resolved', params: { cause: rootCauseText, causeKey: issue.resolution.rootCause || null } }
    );
  } else if (previousStatus !== status) {
    await issue.addStatusChangeNote(previousStatus, status, req.user.id, req.user.name);
  }

  issue.status = status;
  await issue.save();
  if (status === ISSUE_STATUS.RESOLVED) await makeEarlierFixesPermanent(issue, req.user.id, req.body.makesPermanent);

  // Fire-and-forget AI re-analysis (skip for resolved issues)
  if (status !== ISSUE_STATUS.RESOLVED) {
    setImmediate(() => triggerAnalysis(issue._id, 'status_changed', req.app.locals.io));
  }

  // Store isQualityRelated for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  emitUpdate(req, 'ISSUE_STATUS_UPDATED', {
    lineId,
    lineName: line.name,
    issueId,
    previousStatus,
    newStatus: status,
    resolution: resolution || null,
    isQualityRelated,
    updatedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: status === ISSUE_STATUS.RESOLVED ? 'MEDIUM' : 'HIGH'
  });

  logger.info('Issue status updated', {
    userId: req.user.id,
    lineId,
    issueId,
    newStatus: status,
    hasAttachments: req.files?.length > 0
  });

  // Re-populate the issue with user references before returning
  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Issue status updated successfully');
}));

router.get('/work-distribution', [
  authAny(['VIEW_LINES', 'MANAGE_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const distribution = await Issue.getWorkDistribution();
  
  const lineWorkload = await Issue.aggregate([
    {
      $match: {
        status: ISSUE_STATUS.IN_PROGRESS
      }
    },
    {
      $group: {
        _id: '$line',
        totalIssues: { $sum: 1 },
        activeWorkers: { $sum: { $size: '$activeWorkers' } },
        workingCount: {
          $sum: {
            $size: {
              $filter: {
                input: '$activeWorkers',
                cond: { $eq: ['$$this.workStatus', 'working'] }
              }
            }
          }
        }
      }
    },
    {
      $lookup: {
        from: mongoose.model('Line').collection.name,
        localField: '_id',
        foreignField: '_id',
        as: 'line'
      }
    },
    {
      $unwind: '$line'
    },
    {
      $project: {
        lineName: '$line.name',
        totalIssues: 1,
        activeWorkers: 1,
        workingCount: 1
      }
    },
    {
      $sort: { totalIssues: -1 }
    }
  ]);

  logger.info('Work distribution retrieved', {
    requestedBy: req.user.id,
    technicianCount: distribution.length,
    lineCount: lineWorkload.length
  });

  responsePatterns.success(res, {
    technicianDistribution: distribution,
    lineWorkload,
    summary: {
      totalActiveTechnicians: distribution.length,
      totalLinesWithWork: lineWorkload.length,
      totalActiveIssues: lineWorkload.reduce((sum, m) => sum + m.totalIssues, 0),
      totalActiveWorkers: distribution.reduce((sum, t) => sum + t.activeIssues, 0)
    }
  }, 'Work distribution retrieved successfully');
}));

router.get('/priority/:lineId', [
  auth(['VIEW_LINES']),
  readOperationsLimiter,
  ...validationChains.validatePriorityParams
], catchAsync(async (req, res) => {
  // The rules above were declared but never checked
  const inputErrors = validationResult(req);
  if (!inputErrors.isEmpty()) {
    throw APIError.validation('Validation error', inputErrors.array());
  }

  const line = await Line.findById(req.params.lineId);
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const adminRank = line.order || null;

  const openIssues = await Issue.find({ 
    line: req.params.lineId,
    status: ISSUE_STATUS.OPEN
  }).countDocuments();

  const totalLines = await Line.countDocuments({ switchedOffAt: null });

  const priorityData = calculateLinePriority(adminRank, openIssues, totalLines);

  responsePatterns.success(res, priorityData, 'Priority data retrieved successfully');
}));

// ==================== LONG-TERM ACTION ENDPOINTS ====================

// Validation for deferral data
const validateDeferral = [
  body('reason')
    .notEmpty().withMessage('Reason is required')
    .isMongoId().withMessage('Invalid reason ID'),
  body('plannedAction')
    .trim()
    .notEmpty().withMessage('Planned action is required')
    .isLength({ min: 1, max: 500 }).withMessage('Planned action must be between 1 and 500 characters'),
  // A calendar day in the plant, today or later: it becomes the action's day
  body('targetDate')
    .notEmpty().withMessage('Target date is required')
    .matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Target date is a day, as YYYY-MM-DD')
    .custom((value) => {
      if (value < require('../config/timezone.config').plantToday()) throw new Error('Target date must be today or in the future');
      return true;
    }),
  // Whose the action is: the person setting it aside, unless they manage actions and name another
  body('owner').optional({ values: 'falsy' }).isMongoId().withMessage('Pick a person to own it')
];

/**
 * POST /api/lines/:lineId/issues/:issueId/defer
 * Defer an issue to long-term action status
 */
router.post('/:lineId/issues/:issueId/defer', [
  auth(['VIEW_LINES', 'DEFER_ISSUES']),
  writeOperationsLimiter,
  ...validateDeferral,
  ...belongsToRules
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the deferral details',
      errors.array(),
      ['Select a valid reason', 'Provide a planned action description', 'Set a target date in the future']
    );
  }

  const { lineId, issueId } = req.params;
  const { reason, plannedAction, targetDate, owner } = req.body;

  // .lean() safe: only reading line name for logging/events
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses .deferIssue() and .save() document methods
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  // Check if user can defer this issue
  const canDefer = issue.canUserDefer(req.user.id, req.user.permissions || []);
  if (!canDefer) {
    throw APIError.forbidden('To defer an issue you have not worked on (no note of yours is on it), your role has to let you edit other people\'s reports');
  }

  // What it belongs to, said as it is set aside
  await belongsToService.take(issue, req.body);

  // Validate reason exists and is active
  // (one of the plant's reasons: the list "long_term_reasons")
  const reasonDoc = await ListEntry.findOne({ _id: reason, list: 'long_term_reasons' });
  if (!reasonDoc) {
    throw APIError.notFound('Long-term reason not found');
  }
  if (!reasonDoc.isActive) {
    throw APIError.validationWithGuidance(
      'Selected reason is not active',
      [{ field: 'reason', message: 'This reason has been deactivated' }],
      ['Select an active reason from the list']
    );
  }

  // What is to be done, whose it is and by when is an action hung on the issue: it is in
  // the owner's list and in the plant's, and is overdue once its day has passed
  // (an earlier plan for it that is still open gives way to this one)
  await actionService.issueSetAsideAgain(issue, req.user);
  const action = await actionService.create({ what: plannedAction, owner, due: { date: targetDate }, about: { kind: 'issue', item: issue._id } }, req.user);

  // Defer the issue
  const previousStatus = issue.status;
  issue.deferIssue({ reason: reasonDoc._id, reasonLabel: reasonDoc.name, action: action._id }, req.user.id);
  issue.addWorkNote(`Issue deferred: ${reasonDoc.name} — ${plannedAction}`, req.user.id, {
    isSystemGenerated: true, eventType: 'deferred', messageKey: 'deferred', params: { reason: reasonDoc.name, reasonKey: reasonDoc.key, action: plannedAction }
  });

  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'deferred', req.app.locals.io));

  // Store isQualityRelated for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  // Emit real-time update
  emitUpdate(req, 'ISSUE_DEFERRED', {
    lineId,
    lineName: line.name,
    issueId,
    previousStatus,
    newStatus: ISSUE_STATUS.LONG_TERM_ACTION,
    deferral: {
      reason: reasonDoc.name,
      plannedAction,
      targetDate
    },
    isQualityRelated,
    deferredBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: 'LOW'
  });

  logger.info('Issue deferred to long-term action', {
    userId: req.user.id,
    lineId,
    issueId,
    reasonKey: reasonDoc.key,
    targetDate
  });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('deferral.deferredBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Issue deferred to long-term action successfully');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/resume
 * Resume work on a deferred issue
 */
router.post('/:lineId/issues/:issueId/resume', [
  auth(['VIEW_LINES', 'WORK_ON_ISSUES']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId, issueId } = req.params;

  // .lean() safe: only reading line name for logging/events
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses .resumeIssue() and .save() document methods
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (issue.status !== ISSUE_STATUS.LONG_TERM_ACTION) {
    throw APIError.validationWithGuidance(
      'Issue is not in long-term action status',
      [{ field: 'status', message: `Current status is ${issue.status}` }],
      ['Only issues in long-term action status can be resumed']
    );
  }

  const previousDeferral = { reason: issue.deferral?.reasonLabel, action: issue.deferral?.action };

  // Store isQualityRelated for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  // Resume the issue back to in_progress
  issue.resumeIssue(req.user.id);
  issue.addWorkNote('Issue resumed from long-term action', req.user.id, { isSystemGenerated: true, eventType: 'resumed', messageKey: 'resumed' });
  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'resumed', req.app.locals.io));

  // Emit real-time update
  emitUpdate(req, 'ISSUE_RESUMED', {
    lineId,
    lineName: line.name,
    issueId,
    previousStatus: ISSUE_STATUS.LONG_TERM_ACTION,
    newStatus: ISSUE_STATUS.IN_PROGRESS,
    previousDeferral,
    isQualityRelated,
    resumedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: 'HIGH'
  });

  logger.info('Deferred issue resumed', {
    userId: req.user.id,
    lineId,
    issueId
  });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('deferral.history.deferredBy', 'name')
    .populate('deferral.history.resumedBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Work resumed on issue successfully');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/reopen-deferred
 * Reopen a deferred issue back to open status (without assigning worker)
 */
router.post('/:lineId/issues/:issueId/reopen-deferred', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId, issueId } = req.params;

  // .lean() safe: only reading line name for logging/events
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses .reopenDeferredIssue() and .save() document methods
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (issue.status !== ISSUE_STATUS.LONG_TERM_ACTION) {
    throw APIError.validationWithGuidance(
      'Issue is not in long-term action status',
      [{ field: 'status', message: `Current status is ${issue.status}` }],
      ['Only issues in long-term action status can be reopened']
    );
  }

  // The person who reported it, or anyone who may defer issues, brings it back
  const isReporter = issue.createdBy.toString() === req.user.id;
  if (!isReporter && !req.user.hasPermission('DEFER_ISSUES')) {
    throw APIError.forbidden('Only the person who reported it, or someone who may defer issues, can reopen a deferred issue');
  }

  const previousDeferral = { reason: issue.deferral?.reasonLabel, action: issue.deferral?.action };

  // Store isQualityRelated for websocket event
  const isQualityRelated = issue.isQualityRelated || false;

  // Reopen the issue
  issue.reopenDeferredIssue(req.user.id);
  await issue.save();

  // Emit real-time update
  emitUpdate(req, 'ISSUE_REOPENED', {
    lineId,
    lineName: line.name,
    issueId,
    previousStatus: ISSUE_STATUS.LONG_TERM_ACTION,
    newStatus: ISSUE_STATUS.OPEN,
    previousDeferral,
    isQualityRelated,
    reopenedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: 'HIGH'
  });

  logger.info('Deferred issue reopened', {
    userId: req.user.id,
    lineId,
    issueId
  });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('deferral.history.deferredBy', 'name')
    .populate('deferral.history.resumedBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Issue reopened successfully');
}));

// ==================== WORK NOTES ROUTES ====================

/**
 * POST /api/lines/:lineId/issues/:issueId/work-notes
 * Add a work note to an issue (text + optional photo)
 */
router.post('/:lineId/issues/:issueId/work-notes', [
  auth(['VIEW_LINES']),
  writeOperationsLimiter,
  upload.single('photo'),
  ...validationChains.addWorkNote
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the work note details',
      errors.array(),
      ['Keep note concise (1-500 characters)']
    );
  }

  const { lineId, issueId } = req.params;
  const { text } = req.body;

  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // NO .lean() here: issue uses document methods (.save, .addWorkNote)
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  // Auto-transition from open to in_progress when a work note is added
  if (issue.status === ISSUE_STATUS.OPEN) {
    issue.status = ISSUE_STATUS.IN_PROGRESS;
    issue.inProgressAt = new Date();
    if (!issue.inProgressBy.includes(req.user.id)) {
      issue.inProgressBy.push(req.user.id);
    }
  }

  issue.addWorkNote(text, req.user.id, { photo: req.file });
  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'work_note', req.app.locals.io));

  emitUpdate(req, 'WORK_NOTE_ADDED', {
    lineId,
    lineName: line.name,
    issueId,
    note: {
      text,
      createdBy: { id: req.user.id, name: req.user.name },
      hasPhoto: !!req.file,
      createdAt: new Date()
    },
    priority: 'LOW'
  });

  logger.info('Work note added', { userId: req.user.id, lineId, issueId, hasPhoto: !!req.file });

  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('workNotes.createdBy', 'name')
    .populate('createdBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Work note added successfully');
}));

/**
 * GET /api/lines/:lineId/issues/:issueId/work-notes
 * Get all work notes for an issue (chronological timeline)
 */
/**
 * POST /:lineId/issues/:issueId/duplicate-of/:otherId
 * Folds a duplicate into the issue it repeats: the other issue gets a
 * "reported again" entry with this one's reporter and comments, and this one is removed
 * from the lists and the counts (soft delete; it stays in the audit trail). No root cause
 * needed, so duplicates don't distort "seen before" or the charts.
 */
router.post('/:lineId/issues/:issueId/duplicate-of/:otherId', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId, issueId, otherId } = req.params;
  if (issueId === otherId) throw APIError.badRequest('An issue can\'t be a duplicate of itself');
  const [duplicate, original] = await Promise.all([
    Issue.findOne({ _id: issueId, line: lineId }),
    Issue.findOne({ _id: otherId, line: lineId })
  ]);
  if (!duplicate || !original) throw APIError.resourceNotFoundWithContext('Issue', !duplicate ? issueId : otherId, 'merging a duplicate');
  if (duplicate.status === ISSUE_STATUS.RESOLVED || original.status === ISSUE_STATUS.RESOLVED) {
    throw APIError.badRequest('Only open issues can be merged');
  }
  if (duplicate.description !== original.description) {
    throw APIError.badRequest('These are different problems');
  }

  original.addRecurrence({ notes: duplicate.additionalComments || 'Reported again', attachments: [] }, duplicate.createdBy);
  original.recurrences[original.recurrences.length - 1].reportedAt = duplicate.createdAt;
  original.addWorkNote('Duplicate report merged into this issue', req.user.id, { isSystemGenerated: true, eventType: 'recurrence', messageKey: 'merged' });
  await original.save();
  await duplicate.softDelete(req.user.id);

  auditLog(req, { action: 'DELETE', category: 'issue', entityType: 'Issue', entityId: duplicate._id, entityName: duplicate.description, after: { mergedInto: original._id } });
  emitRealTimeUpdate(req.app.locals.io, 'ISSUE_DELETED', { lineId, issueId, mergedInto: otherId });
  responsePatterns.success(res, { mergedInto: original._id }, 'Duplicate merged');
}));

router.get('/:lineId/issues/:issueId/work-notes', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId, issueId } = req.params;

  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const issue = await Issue.findOne({ _id: issueId, line: lineId })
    .populate('workNotes.createdBy', 'name')
    .select('workNotes')
    .lean();

  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  const sortedNotes = (issue.workNotes || []).sort((a, b) =>
    new Date(a.createdAt) - new Date(b.createdAt)
  );

  responsePatterns.success(res, { issueId, workNotes: sortedNotes, count: sortedNotes.length }, 'Work notes retrieved successfully');
}));

/**
 * GET /api/lines/:lineId/issues/:issueId/seen-before
 * How this problem was fixed before on this line (services/pastFixesService.js), for an
 * open issue and the top of the resolve form. seenBefore is null under the plant's rule
 * (two past fixes, unless it set another number).
 */
router.get('/:lineId/issues/:issueId/seen-before', [
  auth(['VIEW_LINES']),
  readOperationsLimiter,
  param('lineId').isMongoId(),
  param('issueId').isMongoId()
], catchAsync(async (req, res) => {
  if (!validationResult(req).isEmpty()) throw APIError.validation('Invalid line or issue');
  const issue = await Issue.findOne({ _id: req.params.issueId, line: req.params.lineId })
    .select('line problem description')
    .lean();
  if (!issue) throw APIError.issueNotFound('Issue not found');
  const [seen, line, temporary, open] = await Promise.all([
    seenBefore(issue),
    Line.findById(issue.line).select('name names').lean(),
    // A temporary fix of this problem still in place on this line (the latest, if several)
    Issue.temporaryFixesInPlace({ line: issue.line, _id: { $ne: issue._id }, ...sameProblemAs(issue) })
      .sort({ resolvedAt: -1 }).limit(1).select('resolvedAt resolvedBy resolution.temporary').populate('resolvedBy', 'name').lean(),
    // What is open against this problem on this line, and who owns each (or nobody)
    require('../services/pastFixesService').openAgainst(issue)
  ]);
  responsePatterns.success(res, {
    seenBefore: seen && { ...seen, problem: issue.description, lineName: line?.name, lineNames: line?.names },
    temporaryFix: temporary[0] ? {
      issueId: temporary[0]._id,
      fixedAt: temporary[0].resolvedAt,
      fixedBy: (temporary[0].resolvedBy || []).map(u => u.name),
      needs: temporary[0].resolution?.temporary?.needs || ''
    } : null,
    openAgainst: open
  }, 'How this problem was fixed before');
}));

// ==================== MONITORING ROUTES ====================

/**
 * POST /api/lines/:lineId/issues/:issueId/start-monitoring
 * Start monitoring mode — fix applied, waiting for confirmation
 */
router.post('/:lineId/issues/:issueId/start-monitoring', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  writeOperationsLimiter,
  upload.array('fixPhotos', 3),
  ...validationChains.startMonitoring
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the monitoring details',
      errors.array(),
      ['Describe the fix applied', 'Set realistic monitoring time']
    );
  }

  const { lineId, issueId } = req.params;
  const { fixApplied, expectedMinutes = 30 } = req.body;

  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (issue.status !== ISSUE_STATUS.IN_PROGRESS) {
    throw APIError.forbidden('Issue must be in progress to start monitoring');
  }

  issue.startMonitoring(fixApplied, req.user.id, parseInt(expectedMinutes), req.files || []);
  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'monitoring_started', req.app.locals.io));

  emitUpdate(req, 'MONITORING_STARTED', {
    lineId,
    lineName: line.name,
    issueId,
    monitoring: {
      fixApplied,
      appliedBy: { id: req.user.id, name: req.user.name },
      expectedConfirmationTime: issue.monitoring.expectedConfirmationTime
    },
    priority: 'MEDIUM'
  });

  logger.info('Monitoring started', { userId: req.user.id, lineId, issueId, expectedMinutes });

  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('monitoring.appliedBy', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Monitoring started successfully');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/confirm-monitoring
 * Confirm monitoring — fix worked, ready to resolve
 */
router.post('/:lineId/issues/:issueId/confirm-monitoring', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  writeOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId, issueId } = req.params;

  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (issue.status !== ISSUE_STATUS.IN_PROGRESS) {
    throw APIError.forbidden('Issue must be in progress to confirm monitoring');
  }

  issue.confirmMonitoring(req.user.id);
  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'monitoring_confirmed', req.app.locals.io));

  emitUpdate(req, 'MONITORING_CONFIRMED', {
    lineId,
    lineName: line.name,
    issueId,
    confirmedBy: { id: req.user.id, name: req.user.name },
    priority: 'MEDIUM'
  });

  logger.info('Monitoring confirmed', { userId: req.user.id, lineId, issueId });

  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Monitoring confirmed — you can now resolve the issue');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/mark-monitoring-ineffective
 * Mark monitoring as ineffective — return to active work
 */
router.post('/:lineId/issues/:issueId/mark-monitoring-ineffective', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  writeOperationsLimiter,
  ...validationChains.markMonitoringIneffective
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please provide a reason why the fix was ineffective',
      errors.array(),
      ['Describe what went wrong']
    );
  }

  const { lineId, issueId } = req.params;
  const { reason } = req.body;

  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  if (issue.status !== ISSUE_STATUS.IN_PROGRESS) {
    throw APIError.forbidden('Issue must be in progress to update monitoring');
  }

  issue.markMonitoringIneffective(reason, req.user.id);
  await issue.save();

  // Fire-and-forget AI re-analysis
  setImmediate(() => triggerAnalysis(issue._id, 'monitoring_ineffective', req.app.locals.io));

  emitUpdate(req, 'MONITORING_INEFFECTIVE', {
    lineId,
    lineName: line.name,
    issueId,
    reason,
    markedBy: { id: req.user.id, name: req.user.name },
    priority: 'HIGH'
  });

  logger.info('Monitoring marked ineffective', { userId: req.user.id, lineId, issueId, reason });

  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('activeWorkers.technician', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Fix marked ineffective — continue working on the issue');
}));

/**
 * GET /api/lines/my-reports
 * What happened to the problems the signed-in person reported in the last week: where each
 * stands, who fixed it and how, and how many outcomes they have not been shown yet.
 */
router.get('/my-reports', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  responsePatterns.success(res, await myReports(req.user), 'Your reports');
}));

/**
 * GET /api/lines/waiting-for-parts
 * Issues waiting for parts right now, on every line or one (?lineId=), longest wait first:
 * for the Shift Report's start-of-shift cards.
 */
router.get('/waiting-for-parts', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId } = req.query;
  if (lineId && !mongoose.isValidObjectId(lineId)) throw APIError.validation('Invalid line');
  const issues = await Issue.waitingForParts(lineId ? { line: lineId } : {})
    .select('description line station partsWait')
    .populate('line', 'name names')
    .populate('station', 'name names')
    .lean();

  responsePatterns.success(res, {
    waiting: issues.filter(i => i.line).map((i) => {
      const open = (i.partsWait?.waits || []).find(w => !w.endedAt);
      return {
        _id: i._id,
        line: { _id: i.line._id, name: i.line.name, names: i.line.names },
        station: i.station?.name || null,
        stationNames: i.station?.names,
        problem: i.description,
        since: open?.startedAt || null,
        note: open?.note || '',
        // What it waits for (an entry of the plant's kinds of wait) and when it is expected
        kind: open?.kind || 'parts',
        expectedAt: open?.expectedAt || null
      };
    })
  }, 'Issues waiting for parts');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/waiting-for-parts   { note? }
 * POST /api/lines/:lineId/issues/:issueId/parts-arrived
 * Work on an issue stops until a part arrives, and carries on when it is here. The issue
 * stays "in progress": the wait is counted apart from the working time, not as a new status.
 */
const partsWaitRoute = (action, rules = []) => [
  auth(['VIEW_LINES', 'WORK_ON_ISSUES']),
  writeOperationsLimiter,
  param('lineId').isMongoId(),
  param('issueId').isMongoId(),
  ...rules,
  catchAsync(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw APIError.validationWithGuidance('Please fix the note', errors.array(), ['Keep the note under 200 characters']);
    const { lineId, issueId } = req.params;

    // NO .lean() here: issue uses document methods (.startPartsWait, .endPartsWait, .save)
    const issue = await Issue.findOne({ _id: issueId, line: lineId });
    if (!issue) throw APIError.issueNotFound('Issue not found');
    const starting = action === 'start';
    if (issue.status !== ISSUE_STATUS.IN_PROGRESS) {
      throw new APIError({ status: 409, code: 'CONFLICT', message: 'Only an issue someone is working on can wait.', details: { reason: 'NOT_IN_PROGRESS' } });
    }
    if (starting === Boolean(issue.partsWait?.isWaiting)) {
      throw new APIError({
        status: 409, code: 'CONFLICT',
        message: starting ? 'This issue is already waiting.' : 'This issue is not waiting.',
        details: { reason: starting ? 'ALREADY_WAITING' : 'NOT_WAITING' }
      });
    }

    if (starting) {
      // The kind is one of the plant's kinds of wait that is offered now (parts where none is said)
      const kind = req.body.kind || 'parts';
      const entry = (await require('../services/listService').entries('wait_kinds')).find(one => one.key === kind);
      if (!entry) throw APIError.validation('That is not one of the plant\'s kinds of wait');
      const expectedAt = req.body.expectedAt ? new Date(req.body.expectedAt) : null;
      if (expectedAt && expectedAt < new Date(Date.now() - 60 * 1000)) throw APIError.validation('When it is expected is in the past');
      issue.startPartsWait(req.body.note, req.user.id, { kind, kindName: entry.name, expectedAt });
    } else issue.endPartsWait(req.user.id);
    await issue.save();
    logger.info(starting ? 'Issue waiting for parts' : 'Parts arrived', { userId: req.user.id, lineId, issueId });

    // .lean() safe: read-only data returned directly to API response
    const populatedIssue = await withNames(Issue.findById(issueId))
      .populate('createdBy', 'name')
      .populate('inProgressBy', 'name')
      .populate('activeWorkers.technician', 'name')
      .populate('workNotes.createdBy', 'name')
      .lean();

    // The board shows the wait on the line's card
    emitUpdate(req, 'ISSUE_STATUS_UPDATED', {
      lineId, issueId, previousStatus: issue.status, newStatus: issue.status,
      waitingForParts: starting, updatedBy: { id: req.user.id, name: req.user.name }, priority: 'MEDIUM'
    });
    responsePatterns.success(res, populatedIssue, starting ? 'Waiting for parts' : 'Parts are here');
  })
];
router.post('/:lineId/issues/:issueId/waiting-for-parts', ...partsWaitRoute('start', validationChains.startPartsWait));
router.post('/:lineId/issues/:issueId/parts-arrived', ...partsWaitRoute('end'));

/**
 * GET /api/lines/fixers
 * The people who can be named on a fix beside the person who records it: the plant's
 * people, the ones on record with no sign-in (a contractor, an outside firm) among them.
 */
router.get('/fixers', [
  auth(['VIEW_LINES', 'RESOLVE_ISSUES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const people = await require('../services/peopleService').canBeNamed(req.user.id);
  responsePatterns.success(res, { people }, 'People who can be named on a fix');
}));

/**
 * GET /api/lines/temporary-fixes
 * Temporary fixes still in place, on every line or one (?lineId=), longest in place first:
 * for the Shift Report's start-of-shift cards.
 */
router.get('/temporary-fixes', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId } = req.query;
  if (lineId && !mongoose.isValidObjectId(lineId)) throw APIError.validation('Invalid line');
  const issues = await Issue.temporaryFixesInPlace(lineId ? { line: lineId } : {})
    .select('description problem line station resolvedAt resolvedBy resolution')
    .populate('line', 'name names')
    .populate('station', 'name names')
    .populate('resolvedBy', 'name')
    .lean();
  const label = await resolutionLabels(issues.map(i => i.resolution?.rootCause), []);

  responsePatterns.success(res, {
    fixes: issues.filter(i => i.line).map(i => ({
      _id: i._id,
      line: { _id: i.line._id, name: i.line.name, names: i.line.names },
      station: i.station?.name || null,
      stationNames: i.station?.names,
      problem: i.description,
      fixedAt: i.resolvedAt,
      fixedBy: (i.resolvedBy || []).map(u => u.name),
      rootCause: i.resolution?.rootCause ? label.rootCause(i.resolution.rootCause) : null,
      rootCauseNames: i.resolution?.rootCause ? label.rootCauseNames(i.resolution.rootCause) : undefined,
      needs: i.resolution?.temporary?.needs || ''
    }))
  }, 'Temporary fixes in place');
}));

/**
 * POST /api/lines/:lineId/issues/:issueId/made-permanent
 * The temporary fix on this issue has been made permanent. Anyone who can resolve issues
 * can say so; who and when are kept.
 */
router.post('/:lineId/issues/:issueId/made-permanent', [
  auth(['VIEW_LINES', 'MAKE_FIXES_PERMANENT']),
  writeOperationsLimiter,
  param('lineId').isMongoId(),
  param('issueId').isMongoId()
], catchAsync(async (req, res) => {
  if (!validationResult(req).isEmpty()) throw APIError.validation('Invalid line or issue');
  const { lineId, issueId } = req.params;

  // NO .lean() here: issue uses document methods (.markFixPermanent, .save)
  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) throw APIError.issueNotFound('Issue not found');
  const temporary = issue.resolution?.temporary;
  if (issue.status !== ISSUE_STATUS.RESOLVED || !temporary?.isTemporary || temporary.madePermanentAt) {
    throw new APIError({ status: 409, code: 'CONFLICT', message: 'No temporary fix is in place on this issue.', details: { reason: 'NO_TEMPORARY_FIX' } });
  }

  issue.markFixPermanent(req.user.id);
  await issue.save();
  logger.info('Temporary fix made permanent', { userId: req.user.id, lineId, issueId });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .populate('inProgressBy', 'name')
    .populate('resolvedBy', 'name')
    .populate('workNotes.createdBy', 'name')
    .lean();

  emitUpdate(req, 'ISSUE_UPDATED', { lineId, issue: populatedIssue, updatedBy: req.user.id });
  responsePatterns.success(res, populatedIssue, 'Temporary fix made permanent');
}));

/**
 * GET /api/lines/:lineId/active-quality-issues
 * Get products that already have an active quality issue for a specific problem description
 * Used to disable products in the UI that already have the same issue open
 */
router.get('/:lineId/active-quality-issues', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId } = req.params;
  const { description, toolingId } = req.query;

  if (!description) {
    throw APIError.validationWithGuidance(
      'Description is required',
      [{ field: 'description', message: 'Problem description must be provided' }],
      ['Include description query parameter']
    );
  }

  // .lean() safe: existence check only
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // Find active quality issues with this description on this line
  const activeStatuses = [ISSUE_STATUS.OPEN, ISSUE_STATUS.IN_PROGRESS, ISSUE_STATUS.LONG_TERM_ACTION];
  const open = await Issue.find({ line: lineId, description, status: { $in: activeStatuses }, isQualityRelated: true }).select('_id').lean();
  // Their holds say which tooling and products (filtered by tooling, when one is named)
  const holds = await Hold.find({ issue: { $in: open.map(issue => issue._id) }, ...(toolingId && { affectedTooling: toolingId }) })
    .select('affectedTooling affectedProductNames').lean();
  const activeIssues = holds.map(hold => ({ qualityHold: hold }));

  // Collect all product names that already have this issue
  const productsWithActiveIssue = new Set();
  const toolingProductsMap = {}; // Map of toolingId -> Set of product names

  activeIssues.forEach(issue => {
    // Handle both populated (object with _id) and non-populated (ObjectId) affectedTooling
    const affectedTooling = issue.qualityHold?.affectedTooling;
    const issueToolingId = affectedTooling?._id?.toString() || affectedTooling?.toString();
    const productNames = issue.qualityHold?.affectedProductNames || [];
    
    if (issueToolingId) {
      if (!toolingProductsMap[issueToolingId]) {
        toolingProductsMap[issueToolingId] = new Set();
      }
      productNames.forEach(pn => {
        toolingProductsMap[issueToolingId].add(pn);
        productsWithActiveIssue.add(pn);
      });
    }
  });

  // Convert Sets to arrays for JSON response
  const toolingProductsWithIssues = {};
  Object.keys(toolingProductsMap).forEach(toolingId => {
    toolingProductsWithIssues[toolingId] = Array.from(toolingProductsMap[toolingId]);
  });

  responsePatterns.success(res, {
    description,
    productsWithActiveIssue: Array.from(productsWithActiveIssue),
    toolingProductsWithIssues,
    activeIssueCount: activeIssues.length
  }, 'Active quality issues retrieved successfully');
}));

/**
 * GET /api/lines/:lineId/tooling-with-products
 * Get all toolings associated with a line and their products
 * Used for quality hold modal to select affected tooling and products
 */
/**
 * GET /api/lines/:lineId/stations
 * The line's stations (assets under its Line in the asset tree), for the issue form.
 * Returns [] when the line has no Line asset or the Line has no stations.
 */
router.get('/:lineId/stations', [
  auth(['VIEW_LINES']),
  readOperationsLimiter,
  param('lineId').isMongoId().withMessage('Invalid line ID')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validation('Validation error', errors.array());
  }

  const stations = await getStationsForLine(req.params.lineId);
  responsePatterns.success(res, {
    stations: stations.map(s => ({ _id: s._id, name: s.name, assetType: s.assetType?.name || null }))
  }, 'Stations retrieved successfully');
}));

router.get('/:lineId/tooling-with-products', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const { lineId } = req.params;

  const line = await Line.findById(lineId).select('name');

  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // The toolings that fit this line, each with the products made with it, and the line's
  // own products: a line that runs no tooling still has products to pick (what goes with
  // what is stored on the product, services/whatRuns.js). A retired tooling is not offered.
  const toolings = await Tooling.find({ associatedLines: lineId }).inUse().select('name names parents').lean();
  const [made, ofLine, open, stages] = await Promise.all([
    productsByTooling(toolings.map(tooling => tooling._id)), productsOfLine(lineId), runService.openOn(lineId), plantStages(req.user.id)
  ]);
  // A product that is still being introduced runs only as a trial run: it is marked, and
  // `running` says the open run is making it (a report can name it then)
  const introducing = new Set(stages.filter(stage => stage.kind === STAGE_KIND.INTRODUCING).map(stage => String(stage._id)));
  const running = new Set((open?.products || []).map(product => String(product.product)));
  const brief = ({ _id, productName, names, stage }) => ({
    _id, productName, names, beingIntroduced: introducing.has(String(stage)), running: running.has(String(_id))
  });

  // The ones in the line now come first (a line can hold more than one)
  const toolingsWithProducts = toolings.map(tooling => ({
    _id: tooling._id,
    name: tooling.name,
    names: tooling.names,
    isCurrent: isInLine(tooling, lineId),
    products: made[String(tooling._id)].map(brief)
  }));
  const currentToolingIds = toolingsWithProducts.filter(tooling => tooling.isCurrent).map(tooling => String(tooling._id));

  // Sort to put current toolings first
  toolingsWithProducts.sort((a, b) => {
    if (a.isCurrent && !b.isCurrent) return -1;
    if (!a.isCurrent && b.isCurrent) return 1;
    return a.name.localeCompare(b.name);
  });

  logger.info('Machine tooling with products retrieved', {
    userId: req.user.id,
    lineId,
    toolingCount: toolingsWithProducts.length,
    currentToolingIds
  });

  responsePatterns.success(res, {
    line: {
      _id: line._id,
      lineName: line.name
    },
    currentToolingIds,
    toolings: toolingsWithProducts,
    // Every product that runs on this line, whatever makes it
    products: ofLine.map(brief)
  }, 'Tooling with products retrieved successfully');
}));

/**
 * PUT /api/lines/:lineId/issues/:issueId/quality-hold
 * Add or update quality hold information for an issue
 */
router.put('/:lineId/issues/:issueId/quality-hold', [
  auth(['VIEW_LINES', 'QUALITY_HOLD_RESPONSIBLE']),
  writeOperationsLimiter,
  body('affectedTooling')
    .optional()
    .isMongoId().withMessage('Invalid tooling ID'),
  body('affectedProductNames')
    .optional()
    .isArray().withMessage('Affected product numbers must be an array'),
  body('cleanPointIdentified')
    .optional()
    .isIn(['yes', 'no', 'not_applicable']).withMessage('Invalid clean point value'),
  body('cleanPointDescription')
    .optional()
    .trim()
    .isLength({ max: 500 }).withMessage('Clean point description cannot exceed 500 characters'),
  body('productOnHold')
    .optional()
    .isIn(['yes', 'no', 'not_applicable']).withMessage('Invalid product on hold value'),
  body('notOnHoldReason')
    .optional()
    .trim()
    .isLength({ max: 500 }).withMessage('Not on hold reason cannot exceed 500 characters'),
  body('holdDetails.holdTagNumber')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Hold tag number cannot exceed 100 characters'),
  body('holdDetails.location')
    .optional()
    .trim()
    .isLength({ max: 200 }).withMessage('Location cannot exceed 200 characters'),
  body('holdDetails.estimatedQuantity')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Estimated quantity cannot exceed 100 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw APIError.validationWithGuidance(
      'Please fix the quality hold details',
      errors.array(),
      ['Check field formats', 'Ensure valid selections']
    );
  }

  const { lineId, issueId } = req.params;
  const holdData = req.body;

  // .lean() safe: existence check only
  const line = await Line.findById(lineId).lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  const issue = await Issue.findOne({ _id: issueId, line: lineId });
  if (!issue) {
    throw APIError.issueNotFound('Issue not found');
  }

  // The tooling, when one is named, fits this line
  if (holdData.affectedTooling) {
    const tooling = await Tooling.findById(holdData.affectedTooling);

    if (!tooling) {
      throw APIError.validationWithGuidance(
        'Selected tooling not found',
        [{ field: 'affectedTooling', message: 'Tooling does not exist' }],
        ['Select a valid tooling from the dropdown']
      );
    }

    const toolingBelongsToLine = tooling.associatedLines.some(
      m => m.toString() === lineId
    );

    if (!toolingBelongsToLine) {
      throw APIError.validationWithGuidance(
        'Selected tooling is not associated with this machine',
        [{ field: 'affectedTooling', message: 'Tooling must be associated with this line' }],
        ['Select tooling from the machine\'s associated tooling']
      );
    }
  }

  // The products are made with that tooling; with no tooling named, they run on this line
  if (holdData.affectedProductNames && holdData.affectedProductNames.length > 0) {
    const offered = holdData.affectedTooling ? await productsOfTooling(holdData.affectedTooling) : await productsOfLine(lineId);
    const validProductNames = offered.map(p => p.productName);
    const invalidProducts = holdData.affectedProductNames.filter(
      pn => !validProductNames.includes(pn)
    );

    if (invalidProducts.length > 0) {
      throw APIError.validationWithGuidance(
        holdData.affectedTooling
          ? 'Some product numbers are not associated with the selected tooling'
          : 'Some products do not run on this machine',
        [{ field: 'affectedProductNames', message: `Invalid products: ${invalidProducts.join(', ')}` }],
        [holdData.affectedTooling ? 'Select products from the tooling\'s associated products' : 'Select products that run on this machine']
      );
    }
  }

  // Quality answers the issue's hold (one is made here for an issue that was not reported
  // as a quality problem: answering it makes it one)
  const hold = await holdService.ofIssue(issue._id) || await holdService.askFor(issue);
  await holdService.answer(hold, holdData, req.user.id);
  if (!issue.isQualityRelated) {
    issue.isQualityRelated = true;
    await issue.save();
  }

  // Emit real-time update
  emitUpdate(req, 'QUALITY_HOLD_UPDATED', {
    lineId,
    lineName: line.name,
    issueId,
    qualityHold: hold.toObject(),
    updatedBy: {
      id: req.user.id,
      name: req.user.name
    },
    priority: 'MEDIUM'
  });

  logger.info('Quality hold information updated', {
    userId: req.user.id,
    lineId,
    issueId,
    productOnHold: holdData.productOnHold,
    affectedTooling: holdData.affectedTooling
  });

  // .lean() safe: read-only data returned directly to API response
  const populatedIssue = await withNames(Issue.findById(issueId))
    .populate('createdBy', 'name')
    .lean();

  responsePatterns.success(res, populatedIssue, 'Quality hold information updated successfully');
}));

// ==================== END QUALITY HOLD ENDPOINTS ====================

module.exports = router;