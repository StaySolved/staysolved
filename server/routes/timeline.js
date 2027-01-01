// routes/timeline.js - Production Line Timeline API
// Aggregates events from Issues, Changeovers and the changes to a line's settings (SheetChange) into a unified chronological stream.

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { readOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const mongoose = require('mongoose');
const moment = require('moment-timezone');
const Issue = require('../models/Issue');
const ChangeoverExecution = require('../models/ChangeoverExecution');
const SheetChange = require('../models/SheetChange');
const ThingNote = require('../models/ThingNote');
const Line = require('../models/Line');
const Asset = require('../models/Asset');
const { resolutionLabels } = require('../services/pastFixesService');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE_LARGE, MAX_PAGE_SIZE } = require('../constants/pagination');

const { getFacilityTimezone, SHIFTS, shiftAt } = require('../config/timezone.config');
const MAX_QUERY_DOCS = 500; // Internal per-collection fetch cap (not user-facing pagination)

/**
 * The key of the shift a timestamp falls into by today's shift hours (facility timezone),
 * or null between shifts. The timeline's shift filter takes a shift's key, or 'all'.
 */
function getShiftForTimestamp(date) {
  return shiftAt(new Date(date)).key;
}

/**
 * Build UTC date range from local date strings + optional shift filter
 */
function buildDateRange(startDate, endDate, shift) {
  let rangeStart = moment.tz(startDate, 'YYYY-MM-DD', getFacilityTimezone()).startOf('day');
  let rangeEnd = moment.tz(endDate, 'YYYY-MM-DD', getFacilityTimezone()).endOf('day');

  if (shift && shift !== 'all' && SHIFTS[shift]) {
    const { start, end } = SHIFTS[shift];
    // For each day in the range, we include the shift hours
    // Simple approach: just filter post-query since shift spans may cross midnight
    // But we can narrow the date range for efficiency
    // end may pass 24 for an overnight shift; adding hours rolls into the next day.
    // An overnight shift also covers the early hours of the first day, so keep the day start then.
    if (end <= 24) rangeStart = rangeStart.clone().startOf('day').add(start, 'hours');
    rangeEnd = rangeEnd.clone().startOf('day').add(end, 'hours');
  }

  return {
    $gte: rangeStart.utc().toDate(),
    $lte: rangeEnd.utc().toDate()
  };
}

/**
 * Get actor name from populated user ref
 */
function getActor(userRef) {
  if (!userRef) return null;
  if (typeof userRef === 'object' && userRef.name) {
    return { _id: userRef._id, name: userRef.name };
  }
  return { _id: userRef, name: 'Unknown' };
}

// ==================== EVENT NORMALIZERS ====================

/**
 * @param {Object} label - root cause and action names (pastFixesService.resolutionLabels)
 */
function normalizeIssueEvents(issues, requestedTypes, shift, label) {
  const events = [];

  for (const issue of issues) {
    const lineName = issue.line?.name || 'Unknown';
    const lineNames = issue.line?.names; // the line's name in other languages, for the client
    // How it was fixed, by name: shown on its entries and in its details
    const fix = issue.status === 'resolved' && issue.resolution ? {
      fixedBy: (issue.resolvedBy || []).map(u => u?.name).filter(Boolean),
      rootCause: issue.resolution.rootCause ? label.rootCause(issue.resolution.rootCause) : null,
      rootCauseNames: issue.resolution.rootCause ? label.rootCauseNames(issue.resolution.rootCause) : undefined,
      actions: (issue.resolution.actionsTaken || []).map(label.action),
      actionNames: (issue.resolution.actionsTaken || []).map(label.actionNames),
      details: issue.resolution.additionalComments || '',
      resolvedAt: issue.resolvedAt
    } : null;

    // Issue created
    if (requestedTypes.has('issues')) {
      events.push({
        _id: `issue-${issue._id}`,
        timestamp: issue.createdAt,
        eventType: 'issue_created',
        category: 'issue',
        severity: 'warning',
        title: `Issue reported on ${lineName}`,
        titleKey: 'issueReported', titleValues: { line: lineName, lineNames },
        description: issue.description,
        actor: getActor(issue.createdBy),
        sourceId: issue._id.toString(),
        sourceType: 'Issue',
        metadata: {
          status: issue.status,
          lineId: issue.line?._id?.toString() || null,
          lineName,
          lineNames,
          station: issue.station?.name || null,
          stationNames: issue.station?.names,
          fix,
          hasAttachments: issue.attachments?.length > 0,
          attachmentCount: issue.attachments?.length || 0
        }
      });
    }

    // Issue resolved
    if (requestedTypes.has('issues') && issue.resolvedAt && issue.resolvedBy?.length > 0) {
      events.push({
        _id: `issue-${issue._id}-resolved`,
        timestamp: issue.resolvedAt,
        eventType: 'issue_resolved',
        category: 'issue',
        severity: 'success',
        title: `Issue resolved on ${lineName}`,
        titleKey: 'issueResolved', titleValues: { line: lineName, lineNames },
        description: issue.resolution?.additionalComments || null,
        actor: getActor(issue.resolvedBy[0]),
        sourceId: issue._id.toString(),
        sourceType: 'Issue',
        metadata: {
          rootCause: fix?.rootCause || null,
          actionsTaken: fix?.actions || [],
          lineId: issue.line?._id?.toString() || null,
          lineName,
          lineNames,
          station: issue.station?.name || null,
          stationNames: issue.station?.names,
          problem: issue.description,
          fix,
          hasResolutionAttachments: issue.resolution?.resolutionAttachments?.length > 0
        }
      });
    }

    // Issue deferred
    if (requestedTypes.has('issues') && issue.deferral?.deferredAt) {
      events.push({
        _id: `issue-${issue._id}-deferred`,
        timestamp: issue.deferral.deferredAt,
        eventType: 'issue_deferred',
        category: 'issue',
        severity: 'warning',
        title: `Issue deferred on ${lineName}`,
        titleKey: 'issueDeferred', titleValues: { line: lineName, lineNames },
        description: issue.deferral.action?.what || issue.deferral.reasonLabel || null,
        actor: getActor(issue.deferral.deferredBy),
        sourceId: issue._id.toString(),
        sourceType: 'Issue',
        metadata: {
          reasonLabel: issue.deferral.reasonLabel,
          targetDate: issue.deferral.action?.due?.date || null
        }
      });
    }

    // Issue recurrences
    if (requestedTypes.has('issues') && issue.recurrences?.length > 0) {
      issue.recurrences.forEach((rec, idx) => {
        events.push({
          _id: `issue-${issue._id}-recurrence-${idx}`,
          timestamp: rec.reportedAt,
          eventType: 'issue_recurrence',
          category: 'issue',
          severity: 'error',
          title: `Issue recurrence on ${lineName}`,
          titleKey: 'issueRecurrence', titleValues: { line: lineName, lineNames },
          description: rec.notes || null,
          actor: getActor(rec.reportedBy),
          sourceId: issue._id.toString(),
          sourceType: 'Issue',
          metadata: {
            recurrenceIndex: idx + 1,
            totalRecurrences: issue.recurrences.length
          }
        });
      });
    }

    // Quality hold
    if (requestedTypes.has('quality') && issue.isQualityRelated && issue.qualityHold) {
      const holdTimestamp = issue.qualityHold.holdInfoCompletedAt || issue.qualityHold.holdDetails?.holdPlacedAt || issue.createdAt;
      events.push({
        _id: `issue-${issue._id}-quality`,
        timestamp: holdTimestamp,
        eventType: 'quality_hold',
        category: 'quality',
        severity: 'error',
        title: `Quality hold on ${lineName}`,
        titleKey: 'qualityHold', titleValues: { line: lineName, lineNames },
        description: issue.qualityHold.cleanPointDescription || null,
        actor: getActor(issue.qualityHold.holdInfoCompletedBy || issue.qualityHold.holdDetails?.holdPlacedBy || issue.createdBy),
        sourceId: issue._id.toString(),
        sourceType: 'Issue',
        metadata: {
          holdInfoCompleted: issue.qualityHold.holdInfoCompleted,
          affectedProductNames: issue.qualityHold.affectedProductNames || [],
          productOnHold: issue.qualityHold.productOnHold,
          dispositionStatus: issue.qualityHold.disposition?.status,
          holdTagNumber: issue.qualityHold.holdDetails?.holdTagNumber
        }
      });
    }

    // Work notes (skip types that already have first-class events above)
    const DUPLICATE_NOTE_TYPES = new Set(['resolved', 'deferred', 'recurrence']);
    if (requestedTypes.has('workNotes') && issue.workNotes?.length > 0) {
      issue.workNotes.forEach((note, idx) => {
        if (DUPLICATE_NOTE_TYPES.has(note.eventType)) return;
        const noteEventType = mapWorkNoteEventType(note.eventType);
        const noteSeverity = mapWorkNoteSeverity(note.eventType);
        events.push({
          _id: `issue-wn-${issue._id}-${idx}`,
          timestamp: note.createdAt,
          eventType: noteEventType,
          category: 'workNote',
          severity: noteSeverity,
          title: getWorkNoteTitle(note, lineName),
          titleKey: `note_${WORK_NOTE_TITLE_TYPES.has(note.eventType) ? note.eventType : 'other'}`, titleValues: { line: lineName, lineNames },
          description: note.text,
          actor: note.isSystemGenerated ? { _id: null, name: 'System' } : getActor(note.createdBy),
          sourceId: issue._id.toString(),
          sourceType: 'Issue',
          metadata: {
            isSystemGenerated: note.isSystemGenerated,
            // A note the app wrote: its message and values, so it is said in the reader's language
            messageKey: note.messageKey || null,
            params: note.params || null,
            originalEventType: note.eventType,
            hasPhoto: !!note.photo?.url
          }
        });
      });
    }
  }

  return events;
}

function mapWorkNoteEventType(noteEventType) {
  const map = {
    'status_change': 'status_change',
    'worker_joined': 'worker_joined',
    'worker_detached': 'worker_detached',
    'deferred': 'issue_deferred',
    'resumed': 'issue_resumed',
    'resolved': 'issue_resolved',
    'monitoring_started': 'monitoring_started',
    'monitoring_confirmed': 'monitoring_confirmed',
    'monitoring_ineffective': 'monitoring_ineffective',
    'manual': 'work_note',
    'recurrence': 'issue_recurrence'
  };
  return map[noteEventType] || 'work_note';
}

function mapWorkNoteSeverity(noteEventType) {
  const map = {
    'status_change': 'info',
    'worker_joined': 'success',
    'worker_detached': 'warning',
    'deferred': 'warning',
    'resumed': 'info',
    'resolved': 'success',
    'monitoring_started': 'info',
    'monitoring_confirmed': 'success',
    'monitoring_ineffective': 'error',
    'manual': 'info',
    'recurrence': 'error'
  };
  return map[noteEventType] || 'info';
}

const WORK_NOTE_TITLE_TYPES = new Set(['status_change', 'worker_joined', 'worker_detached', 'deferred', 'resumed', 'resolved', 'monitoring_started', 'monitoring_confirmed', 'monitoring_ineffective', 'manual', 'recurrence']);

function getWorkNoteTitle(note, lineName) {
  const titles = {
    'status_change': `Status changed on ${lineName}`,
    'worker_joined': `Technician joined on ${lineName}`,
    'worker_detached': `Technician left on ${lineName}`,
    'deferred': `Issue deferred on ${lineName}`,
    'resumed': `Issue resumed on ${lineName}`,
    'resolved': `Issue resolved on ${lineName}`,
    'monitoring_started': `Monitoring started on ${lineName}`,
    'monitoring_confirmed': `Fix confirmed on ${lineName}`,
    'monitoring_ineffective': `Fix ineffective on ${lineName}`,
    'manual': `Work note added on ${lineName}`,
    'recurrence': `Recurrence noted on ${lineName}`
  };
  return titles[note.eventType] || `Work note on ${lineName}`;
}

function normalizeChangeoverEvents(changeovers) {
  const events = [];

  for (const co of changeovers) {
    const toolingLabel = ChangeoverExecution.toolingNames(co.toToolings) || 'Unknown tooling';
    const fromLabel = ChangeoverExecution.toolingNames(co.fromToolings) || 'Fresh setup';

    // Scheduled
    events.push({
      _id: `co-${co._id}-scheduled`,
      timestamp: co.createdAt || co.scheduledStart,
      eventType: 'changeover_scheduled',
      category: 'changeover',
      severity: 'info',
      title: `Changeover scheduled`,
      titleKey: 'changeoverScheduled', titleValues: {},
      description: `${fromLabel} \u2192 ${toolingLabel}`,
      actor: getActor(co.scheduledBy),
      sourceId: co._id.toString(),
      sourceType: 'ChangeoverExecution',
      metadata: {
        changeoverId: co.changeoverId,
        fromToolings: co.fromToolings,
        toToolings: co.toToolings,
        scheduledStart: co.scheduledStart,
        status: co.status
      }
    });

    // Started
    if (co.actualStart) {
      events.push({
        _id: `co-${co._id}-started`,
        timestamp: co.actualStart,
        eventType: 'changeover_started',
        category: 'changeover',
        severity: 'warning',
        title: `Changeover started`,
        titleKey: 'changeoverStarted', titleValues: {},
        description: `${fromLabel} \u2192 ${toolingLabel}`,
        actor: getActor(co.startedBy),
        sourceId: co._id.toString(),
        sourceType: 'ChangeoverExecution',
        metadata: {
          changeoverId: co.changeoverId,
          fromToolings: co.fromToolings,
          toToolings: co.toToolings
        }
      });
    }

    // Abandoned: started and given up, with the reason
    if (co.abandonedAt) {
      events.push({
        _id: `co-${co._id}-abandoned`,
        timestamp: co.abandonedAt,
        eventType: 'changeover_abandoned',
        category: 'changeover',
        severity: 'warning',
        title: 'Changeover abandoned',
        titleKey: 'changeoverAbandoned', titleValues: {},
        description: co.abandonReason || '',
        actor: getActor(co.abandonedBy),
        sourceId: co._id.toString(),
        sourceType: 'ChangeoverExecution',
        metadata: { changeoverId: co.changeoverId }
      });
    }

    // Completed
    if (co.actualCompletion) {
      const durationMin = co.actualStart
        ? Math.round((co.actualCompletion - co.actualStart) / 60000)
        : null;
      events.push({
        _id: `co-${co._id}-completed`,
        timestamp: co.actualCompletion,
        eventType: 'changeover_completed',
        category: 'changeover',
        severity: 'success',
        title: `Changeover completed${durationMin ? ` (${durationMin} min)` : ''}`,
        titleKey: durationMin ? 'changeoverCompletedIn' : 'changeoverCompleted', titleValues: { minutes: durationMin },
        description: `${fromLabel} \u2192 ${toolingLabel}`,
        actor: getActor(co.completedBy),
        sourceId: co._id.toString(),
        sourceType: 'ChangeoverExecution',
        metadata: {
          changeoverId: co.changeoverId,
          durationMinutes: durationMin
        }
      });
    }
  }

  return events;
}

// A note on the line, or on something under it, with no call (models/ThingNote.js)
function normalizeNoteEvents(notes) {
  return notes.map(note => ({
    _id: `tn-${note._id}`,
    timestamp: note.at,
    eventType: 'thing_note',
    category: 'note',
    severity: 'info',
    title: `Note on ${note.thing?.name || 'the line'}`,
    titleKey: 'thingNote', titleValues: { thing: note.thing?.name || '', thingNames: note.thing?.names },
    description: note.words,
    actor: getActor(note.by),
    sourceId: note._id.toString(),
    sourceType: 'ThingNote',
    metadata: { thing: note.thing?._id || null }
  }));
}

// What was bought for the line or something on it, when it arrived (models/PurchaseRequest.js)
function normalizePurchaseEvents(requests) {
  const says = require('../services/purchaseService').says;
  return requests.map(request => ({
    _id: `pr-${request._id}`,
    timestamp: request.received.at,
    eventType: 'purchase_received',
    category: 'purchase',
    severity: 'info',
    title: `Bought: ${says(request)}`,
    titleKey: 'bought', titleValues: { what: says(request), thing: request.for?.name || '', thingNames: request.for?.names },
    description: [request.number, request.order?.vendor, request.received?.where && `Put at ${request.received.where}`].filter(Boolean).join(' · '),
    actor: getActor(request.received.by),
    sourceId: request._id.toString(),
    sourceType: 'PurchaseRequest',
    metadata: { number: request.number, vendor: request.order?.vendor || '', where: request.received?.where || '', thing: request.for?._id || null }
  }));
}

// A change to a line's settings (models/SheetChange.js): the standard changed, a value
// changed at the line, set back, made the standard, or copied in
function normalizeParameterEvents(changes) {
  return changes.map(change => ({
    _id: `sc-${change._id}`,
    timestamp: change.at,
    eventType: 'parameter_changed',
    category: 'parameter',
    severity: 'info',
    title: `${change.name} changed`,
    titleKey: 'parameterChanged', titleValues: { name: change.name },
    description: `${change.from ?? '-'} \u2192 ${change.to ?? '-'}`,
    actor: getActor(change.by),
    sourceId: change._id.toString(),
    sourceType: 'SheetChange',
    metadata: {
      parameterName: change.name,
      previousValue: change.from,
      newValue: change.to,
      // standard, deviation, set_back, made_standard or copied
      what: change.what,
      reason: change.reason || null
    }
  }));
}

// ==================== MAIN ENDPOINT ====================

/**
 * GET /api/timeline
 * Returns a unified chronological event stream for a line.
 */
router.get('/', [
  auth(['VIEW_LINES']),
  readOperationsLimiter
], catchAsync(async (req, res) => {
  const {
    lineId,
    startDate,
    endDate,
    shift = 'all',
    eventTypes: eventTypesParam,
    actor,
    search,
    page: pageParam = String(DEFAULT_PAGE),
    limit: limitParam = String(DEFAULT_PAGE_SIZE_LARGE)
  } = req.query;

  // Validate lineId
  if (!lineId || !mongoose.Types.ObjectId.isValid(lineId)) {
    throw APIError.validation('Valid lineId is required');
  }

  const lineObjectId = new mongoose.Types.ObjectId(lineId);

  // Verify line exists
  const line = await Line.findById(lineObjectId).select('name').lean();
  if (!line) {
    throw APIError.lineNotFound('Line not found');
  }

  // Parse pagination
  const page = Math.max(1, parseInt(pageParam) || DEFAULT_PAGE);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limitParam) || DEFAULT_PAGE_SIZE_LARGE));

  // Parse date range (default to today)
  const today = moment.tz(getFacilityTimezone()).format('YYYY-MM-DD');
  const dateRange = buildDateRange(startDate || today, endDate || today, shift);

  // Parse requested event types
  const allTypes = new Set(['issues', 'changeovers', 'parameters', 'quality', 'workNotes', 'notes', 'purchases']);
  const requestedTypes = eventTypesParam
    ? new Set(eventTypesParam.split(',').filter(t => allTypes.has(t)))
    : allTypes;

  // Parse actor filter
  const actorFilter = actor && mongoose.Types.ObjectId.isValid(actor)
    ? new mongoose.Types.ObjectId(actor)
    : null;

  // Build queries in parallel
  const queries = [];

  // Query 1: Issues (for issues, quality, and workNotes categories)
  const needsIssues = requestedTypes.has('issues') || requestedTypes.has('quality') || requestedTypes.has('workNotes');
  if (needsIssues) {
    const issueQuery = {
      line: lineObjectId,
      createdAt: { $lte: dateRange.$lte }
    };
    // Include issues created before the range if they have events within the range
    // We'll filter events by timestamp after normalization

    if (actorFilter) {
      issueQuery.$or = [
        { createdBy: actorFilter },
        { resolvedBy: actorFilter },
        { 'deferral.deferredBy': actorFilter },
        { 'workNotes.createdBy': actorFilter },
        { 'recurrences.reportedBy': actorFilter }
      ];
    }

    queries.push(
      Issue.find(issueQuery)
        .populate('createdBy', 'name')
        .populate('resolvedBy', 'name')
        .populate('deferral.deferredBy', 'name')
        .populate('deferral.action', 'what due')
        .populate('workNotes.createdBy', 'name')
        .populate('recurrences.reportedBy', 'name')
        .populate(require('../services/holdService').ON_ISSUE)
        .populate('line', 'name names')
        .populate('station', 'name names')
        .select('-embedding -aiAnalysis')
        .sort({ createdAt: -1 })
        .limit(MAX_QUERY_DOCS)
        .lean()
    );
  } else {
    queries.push(Promise.resolve([]));
  }

  // Query 2: Changeovers
  if (requestedTypes.has('changeovers')) {
    const coQuery = {
      lineId: lineObjectId,
      $or: [
        { scheduledStart: dateRange },
        { actualStart: dateRange },
        { actualCompletion: dateRange },
        { createdAt: dateRange }
      ]
    };

    if (actorFilter) {
      coQuery.$and = [
        {
          $or: [
            { scheduledBy: actorFilter },
            { startedBy: actorFilter },
            { completedBy: actorFilter }
          ]
        }
      ];
    }

    queries.push(
      ChangeoverExecution.find(coQuery)
        .populate('scheduledBy', 'name')
        .populate('startedBy', 'name')
        .populate('completedBy', 'name')
        .populate('abandonedBy', 'name')
        .sort({ createdAt: -1 })
        .limit(MAX_QUERY_DOCS)
        .lean()
    );
  } else {
    queries.push(Promise.resolve([]));
  }

  // Query 3: changes to the line's settings
  if (requestedTypes.has('parameters')) {
    queries.push(
      SheetChange.find({ line: lineObjectId, at: dateRange, ...(actorFilter && { by: actorFilter }) })
        .populate('by', 'name')
        .sort({ at: -1, _id: -1 })
        .limit(MAX_QUERY_DOCS)
        .lean()
    );
  } else {
    queries.push(Promise.resolve([]));
  }

  // Query 4: notes on the line, or on something under it, with no call
  if (requestedTypes.has('notes')) {
    queries.push(
      ThingNote.find({ line: lineObjectId, at: dateRange, ...(actorFilter && { by: actorFilter }) })
        .populate('by', 'name')
        .populate('thing', 'name names')
        .sort({ at: -1 })
        .limit(MAX_QUERY_DOCS)
        .lean()
    );
  } else {
    queries.push(Promise.resolve([]));
  }

  // What was bought for the line or anything under it, once it arrived (purchase requests)
  if (requestedTypes.has('purchases')) {
    const under = await Asset.find({ $or: [{ _id: lineObjectId }, { ancestors: lineObjectId }] }).select('_id').lean();
    queries.push(require('../services/purchaseService').boughtFor(under.map(one => one._id), dateRange.$gte, dateRange.$lte));
  } else {
    queries.push(Promise.resolve([]));
  }

  // Execute all queries in parallel
  const [issues, changeovers, paramChanges, notes, purchases] = await Promise.all(queries);
  const label = await resolutionLabels(
    issues.map(i => i.resolution?.rootCause),
    issues.flatMap(i => i.resolution?.actionsTaken || [])
  );

  // Normalize into unified events
  let allEvents = [
    ...normalizeIssueEvents(issues, requestedTypes, shift, label),
    ...normalizeChangeoverEvents(changeovers),
    ...normalizeParameterEvents(paramChanges),
    ...normalizeNoteEvents(notes),
    ...normalizePurchaseEvents(purchases)
  ];

  // Filter events to date range (some issue events may be outside range)
  allEvents = allEvents.filter(e => {
    const ts = new Date(e.timestamp);
    return ts >= dateRange.$gte && ts <= dateRange.$lte;
  });

  // Filter by shift if specified
  if (shift && shift !== 'all') {
    allEvents = allEvents.filter(e => getShiftForTimestamp(e.timestamp) === shift);
  }

  // Filter by search text
  if (search && search.trim()) {
    const searchLower = search.trim().toLowerCase();
    allEvents = allEvents.filter(e =>
      (e.title && e.title.toLowerCase().includes(searchLower)) ||
      (e.description && e.description.toLowerCase().includes(searchLower)) ||
      (e.metadata?.parameterName && e.metadata.parameterName.toLowerCase().includes(searchLower))
    );
  }

  // Sort by timestamp descending (newest first)
  allEvents.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  // Compute summary counts before pagination
  const summary = {
    issues: allEvents.filter(e => e.category === 'issue').length,
    changeovers: allEvents.filter(e => e.category === 'changeover').length,
    parameters: allEvents.filter(e => e.category === 'parameter').length,
    quality: allEvents.filter(e => e.category === 'quality').length,
    workNotes: allEvents.filter(e => e.category === 'workNote').length,
    notes: allEvents.filter(e => e.category === 'note').length,
    purchases: allEvents.filter(e => e.category === 'purchase').length,
    total: allEvents.length
  };

  // Paginate
  const totalPages = Math.ceil(allEvents.length / limit);
  const skip = (page - 1) * limit;
  const paginatedEvents = allEvents.slice(skip, skip + limit);

  responsePatterns.success(res, {
    events: paginatedEvents,
    summary,
    pagination: {
      page,
      limit,
      total: allEvents.length,
      totalPages
    },
    line: {
      _id: line._id,
      lineName: line.name
    }
  });
}));

module.exports = router;
