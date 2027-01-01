// services/merlinToolHandlers.js
// Tool Handler Implementations
// Consolidated handlers for query_data, get_line_context,
// search_everything, and get_statistics.

const { logger } = require('../utils/errorHandler');
const Issue = require('../models/Issue');
const holdService = require('./holdService');
const Line = require('../models/Line');
const schemaMap = require('./merlinSchemaMap');
const { isModuleOn } = require('./plantSettingsService');
const embeddingService = require('./embeddingService');
const { pastFixes, resolutionLabels } = require('./pastFixesService');

// ─────────────────────────────────────────────────────────────────────
// Shared: Fuzzy Line Name Resolution (3-tier fallback)
// ─────────────────────────────────────────────────────────────────────

async function resolveLines(lineName) {
  if (!lineName) return [];

  // Step 1: spaces/hyphens interchangeable
  const pattern = new RegExp(looseNamePattern(lineName), 'i');
  let lines = await Line.find({ name: pattern, deletedAt: null }).lean();
  if (lines.length > 0) return lines;

  // Step 2: numeric extraction — "Machine 2" matches "Line 2"
  const numMatch = lineName.match(/\d+/);
  if (numMatch) {
    const num = numMatch[0];
    const numPattern = new RegExp(`(^|[^\\d])${num}($|[^\\d])`, 'i');
    lines = await Line.find({ name: numPattern, deletedAt: null }).lean();
    if (lines.length > 0) return lines;
  }

  // Step 3: substring fallback
  return Line.find({ name: searchRegex(lineName), deletedAt: null }).lean();
}

/** Says no line matched and lists the plant's lines, so Merlin can say which exist. */
async function noLineMessage(lineName) {
  const names = (await Line.find({ deletedAt: null }).inUse().select('name').sort({ name: 1 }).lean()).map(m => m.name);
  return `No machine found matching "${lineName}". This plant's machines are: ${names.join(', ') || 'none yet'}.`;
}

// Word matching ("film breaks" finds "Film break"), shared with embeddingService.js
const { searchWords, textConditions, searchRegex, looseNamePattern } = require('../utils/textSearch');

// ─────────────────────────────────────────────────────────────────────
// Work Notes: Keyword-based search across a line's issues
// ─────────────────────────────────────────────────────────────────────

async function handleSearchWorkNotes({ lineName, keywords, limit = 20 }) {
  if (!lineName || !keywords?.length) return { notes: [], noteCount: 0 };

  // Resolve line to get ID
  const lines = await resolveLines(lineName);
  if (lines.length === 0) return { notes: [], noteCount: 0 };

  const lineIds = lines.map(m => m._id);

  // Build keyword regex (match any keyword in work note text)
  const keywordPattern = new RegExp(
    keywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
    'i'
  );

  const issues = await Issue.find({
    line: { $in: lineIds },
    deletedAt: null,
    'workNotes.0': { $exists: true }
  })
    .select('workNotes description status line')
    .populate('workNotes.createdBy', 'name')
    .populate('line', 'name')
    .lean();

  // Filter to notes matching keywords, flatten across issues
  const matchingNotes = [];
  for (const issue of issues) {
    for (const note of (issue.workNotes || [])) {
      if (note.isSystemGenerated) continue; // Skip system-generated noise
      if (keywordPattern.test(note.text || '')) {
        matchingNotes.push({
          text: note.text?.slice(0, 300),
          author: note.createdBy?.name || 'Unknown',
          createdAt: note.createdAt,
          eventType: note.eventType,
          photo: note.photo?.url || null,
          issueDescription: issue.description?.slice(0, 150),
          issueStatus: issue.status,
          line: issue.line?.name || lineName
        });
      }
    }
  }

  // Sort by most recent first, limit
  matchingNotes.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const limited = matchingNotes.slice(0, Math.min(limit, 30));

  return {
    noteCount: limited.length,
    totalMatches: matchingNotes.length,
    keywords,
    notes: limited
  };
}

// Fuzzy tooling name resolution
async function resolveToolings(toolingName) {
  if (!toolingName) return [];
  const Tooling = require('../models/Tooling');
  const pattern = new RegExp(looseNamePattern(toolingName), 'i');
  let toolings = await Tooling.find({ name: pattern }).lean();
  if (toolings.length > 0) return toolings;

  return Tooling.find({ name: searchRegex(toolingName) }).lean();
}

// ─────────────────────────────────────────────────────────────────────
// Lazy model loader — resolves model name to Mongoose model
// ─────────────────────────────────────────────────────────────────────

const MODEL_PATHS = {
  Run: '../models/Run',
  Issue: '../models/Issue',
  Line: '../models/Line',
  Asset: '../models/Asset',
  Tooling: '../models/Tooling',
  Product: '../models/Product',
  ChangeoverExecution: '../models/ChangeoverExecution',
  Training: '../models/Training',
  TrainingAssignment: '../models/TrainingAssignment',
  PurchaseRequest: '../models/PurchaseRequest',
  SafetyIncident: '../models/SafetyIncident',
  PLCSignal: '../models/PLCSignal',
  SetupSheet: '../models/SetupSheet',
  Kaizen: '../models/Kaizen',
  HelpArticle: '../models/HelpArticle',
  AssetDocument: '../models/AssetDocument',
  Problem: '../models/Problem',
  ListEntry: '../models/ListEntry',
  DiagnosticTree: '../models/DiagnosticTree'
};

function getModel(modelName) {
  const path = MODEL_PATHS[modelName];
  if (!path) throw new Error(`Unknown model: ${modelName}`);
  return require(path);
}

// ─────────────────────────────────────────────────────────────────────
// TOOL 1: query_data — Universal collection query
// ─────────────────────────────────────────────────────────────────────

async function handleQueryData(args) {
  const { collection, filters = {}, keyword, sort, limit: rawLimit } = args;

  // Validate collection
  const schema = schemaMap.getCollection(collection);
  if (!schema) {
    return { error: `Unknown collection "${collection}". Available: ${schemaMap.listCollections().join(', ')}` };
  }

  // Collections of a module that is switched off in Plant Settings are not available
  const moduleKey = schemaMap.COLLECTION_MODULES[collection];
  if (moduleKey && !(await isModuleOn(moduleKey))) {
    return { error: `"${collection}" is not available: that module is turned off for this plant.` };
  }

  // Route to custom handler if needed
  if (schema.customHandler) {
    return handleCustomCollection(schema.customHandler, args);
  }

  // Sanitize filters
  let sanitizedFilters;
  try {
    sanitizedFilters = schemaMap.sanitizeFilters(filters, schema);
  } catch (e) {
    return { error: e.message };
  }

  // Build query filter
  const query = { ...sanitizedFilters };

  // Apply soft-delete default
  if (schema.softDelete) {
    query[schema.softDelete.field] = schema.softDelete.activeValue;
  }

  // Apply extra filters (e.g. isPublished for help_articles)
  if (schema.extraFilters) {
    Object.assign(query, schema.extraFilters);
  }

  // Help for a module that is off describes screens this plant doesn't show
  if (collection === 'help_articles') {
    Object.assign(query, await require('./helpArticleService').whileModuleOn());
  }

  // Resolve line name references in filters
  for (const [field, spec] of Object.entries(schema.queryableFields)) {
    if (spec.type === 'resolve_line' && sanitizedFilters[field] && typeof sanitizedFilters[field] === 'string') {
      const lines = await resolveLines(sanitizedFilters[field]);
      if (lines.length === 0) return { count: 0, items: [], message: await noLineMessage(sanitizedFilters[field]) };
      query[field] = { $in: lines.map(m => m._id) };
    } else if (spec.type === 'resolve_line_self' && sanitizedFilters[field] && typeof sanitizedFilters[field] === 'string') {
      // For lines collection, resolve the line name filter
      const lines = await resolveLines(sanitizedFilters[field]);
      if (lines.length === 0) return { count: 0, items: [], message: await noLineMessage(sanitizedFilters[field]) };
      query._id = { $in: lines.map(m => m._id) };
      delete query[field]; // Remove the string filter
    } else if (spec.type === 'resolve_station' && sanitizedFilters[field] && typeof sanitizedFilters[field] === 'string') {
      // Stations are assets inside a line; with a line filter too, only that line's station matches
      const Asset = require('../models/Asset');
      const stations = await Asset.find({ name: searchRegex(sanitizedFilters[field]), deletedAt: null }).select('_id').lean();
      if (stations.length === 0) return { count: 0, items: [], message: `No station found matching "${sanitizedFilters[field]}"` };
      query[field] = { $in: stations.map(s => s._id) };
    } else if (spec.type === 'resolve_tooling' && sanitizedFilters[field] && typeof sanitizedFilters[field] === 'string') {
      const toolings = await resolveToolings(sanitizedFilters[field]);
      if (toolings.length === 0) return { count: 0, items: [], message: `No tooling found matching "${sanitizedFilters[field]}"` };
      query[field] = { $in: toolings.map(m => m._id) };
    } else if (spec.type === 'keyword' && typeof sanitizedFilters[field] === 'string') {
      // Text fields match each word, ignoring case ("film breaks" finds "Film break")
      delete query[field];
      query.$and = [...(query.$and || []), ...textConditions(field, sanitizedFilters[field])];
    }
  }

  // Keyword search across text fields
  if (keyword) {
    const regex = searchRegex(keyword);
    const keywordFields = Object.entries(schema.queryableFields)
      .filter(([, spec]) => spec.type === 'keyword')
      .map(([field]) => ({ [field]: regex }));

    if (keywordFields.length > 0) {
      if (query.$or) {
        // Combine with existing $or
        query.$and = [{ $or: query.$or }, { $or: keywordFields }];
        delete query.$or;
      } else {
        query.$or = keywordFields;
      }
    }
  }

  // A collection that is one of the plant's lists reads only that list's entries
  if (schema.where) Object.assign(query, schema.where);

  // Build and execute query
  const Model = getModel(schema.model);
  const effectiveLimit = Math.min(rawLimit || schema.defaultLimit, schema.maxLimit);
  const effectiveSort = sort || schema.defaultSort;

  let dbQuery = Model.find(query);

  if (schema.defaultSelect) {
    dbQuery = dbQuery.select(schema.defaultSelect);
  }

  for (const pop of schema.defaultPopulate) {
    dbQuery = dbQuery.populate(pop);
  }

  const [items, total] = await Promise.all([
    dbQuery.sort(effectiveSort).limit(effectiveLimit).lean(),
    Model.countDocuments(query)
  ]);
  let pastFixes;
  if (collection === 'issues') {
    [pastFixes] = await Promise.all([summarizeFixes(query), nameResolutions(items)]);
    // A quality issue carries its hold (a record of its own)
    await require('./holdService').onIssues(items.filter(issue => issue.isQualityRelated));
  }

  return {
    collection,
    // total: every matching record; count: how many are listed in items
    total,
    count: items.length,
    items,
    ...(pastFixes?.length && { pastFixes })
  };
}

/** Show root causes and actions by name in a list of issues. */
async function nameResolutions(issues) {
  const resolved = issues.filter(i => i.resolution);
  if (resolved.length === 0) return;
  const label = await resolutionLabels(resolved.map(i => i.resolution.rootCause), resolved.flatMap(i => i.resolution.actionsTaken || []));
  resolved.forEach((issue) => {
    const { rootCause, actionsTaken = [] } = issue.resolution;
    if (rootCause) issue.resolution.rootCause = label.rootCause(rootCause);
    issue.resolution.actionsTaken = actionsTaken.map(label.action);
  });
}

/**
 * What fixed the resolved issues matching a query, across all of them (not only the
 * few listed): each problem, root cause and set of actions with how often, most common
 * first, by name (services/pastFixesService.js, shared with "Seen before").
 */
async function summarizeFixes(match, top = 8, { rankByWords = [] } = {}) {
  const fixes = await pastFixes(match, { top, rankByWords });
  return fixes.map(({ rootCauseKey, actionKeys, ...fix }) => fix);
}

// ─────────────────────────────────────────────────────────────────────
// Custom Collection Handlers
// ─────────────────────────────────────────────────────────────────────

async function handleCustomCollection(handlerName, args) {
  switch (handlerName) {
    case 'pm_tasks': return handlePMTasks(args);
    case 'people': return handlePeople(args);
    case 'quality_holds': return handleQualityHolds(args);
    case 'sixs_audits': return handleSixSAudits(args);
    case 'training_compliance': return handleTrainingCompliance(args);
    case 'plc_signals': return handlePLCSignals(args);
    case 'changeovers': return handleChangeovers(args);
    case 'setup_sheets': return handleSetupSheets(args);
    case 'checklist_templates': return handleChecklistTemplates(args);
    default: return { error: `Unknown custom handler: ${handlerName}` };
  }
}

/**
 * The plant's people: names, roles, shifts and crews only. Contact
 * details are never returned. Filters: name, role, shift, crew (each matches part of the text).
 */
async function handlePeople(args) {
  const User = require('../models/User');
  const { SHIFTS } = require('../config/timezone.config');
  const filters = { ...(args.filters || {}), ...(args.keyword && { name: args.keyword }) };
  const users = await User.find({}).select('name dynamicRole shift crew').populate('dynamicRole', 'name').populate('crew', 'name shift pattern').sort({ name: 1 }).lean();
  // A person in a crew works its shift: the crew's own, where it is always on one
  const shiftOf = u => u.shift || (u.crew && !u.crew.pattern?.days?.length ? u.crew.shift : null);

  const contains = (value, wanted) => !wanted || String(value || '').toLowerCase().includes(String(wanted).toLowerCase());
  const people = users
    .map(u => ({
      name: u.name,
      role: u.dynamicRole?.name || null,
      shift: shiftOf(u) && SHIFTS[shiftOf(u)] ? `${SHIFTS[shiftOf(u)].name} (${SHIFTS[shiftOf(u)].hours})` : null,
      // A person in a crew works what the crew's pattern says
      crew: u.crew?.name || null
    }))
    .filter(p => contains(p.name, filters.name) && contains(p.role, filters.role) && contains(p.shift, filters.shift) && contains(p.crew, filters.crew));

  return {
    collection: 'people',
    count: people.length,
    people: people.slice(0, 200),
    note: 'Names, roles and shifts only. Contact details are not available to Merlin.'
  };
}

async function handlePMTasks(args) {
  // PM is a kind of check: each PM check with its tasks (its questions), how often it is
  // due, whether it is due now and whether its last period went by without it
  const filters = args.filters || {};
  const plans = (await require('./checkService').plans({ kind: 'pm' }))
    .filter(plan => !filters.areaName || searchRegex(filters.areaName).test(plan.name));
  const every = plan => (plan.when?.every ? `every ${plan.when.count > 1 ? `${plan.when.count} ${plan.when.every}s` : plan.when.every}` : plan.when?.event ? `on ${plan.when.event}` : 'when someone starts it');
  const row = plan => ({
    check: plan.name, place: plan.place?.name || null, frequency: every(plan),
    tasks: plan.fields.filter(field => !field.retired).map(field => field.name),
    status: plan.missed ? 'not done in its last period' : plan.due ? 'due now' : 'done for this period'
  });
  const wanted = { overdue: plan => plan.missed, due: plan => plan.due || plan.missed }[filters.status] || (plan => plan.due || plan.missed);
  const matching = plans.filter(wanted);
  return {
    collection: 'pm_tasks',
    showing: filters.status === 'overdue' ? 'PM checks not done in their last period' : 'PM checks that are due now or were not done in their last period',
    matchingTaskCount: matching.length,
    matchingTasks: matching.slice(0, 30).map(row),
    // Every PM check and how many tasks it has, whatever its status
    allPmAreas: plans.map(plan => ({ name: plan.name, place: plan.place?.name || null, frequency: every(plan), tasksInArea: plan.fields.filter(field => !field.retired).length }))
  };
}

async function handleQualityHolds(args) {
  const filters = args.filters || {};
  const view = filters.view || 'summary';
  const limit = Math.min(args.limit || 10, 15);

  let lineId;
  if (filters.lineName) {
    const lines = await resolveLines(filters.lineName);
    if (lines.length === 0) return { issues: [], message: await noLineMessage(filters.lineName) };
    lineId = lines[0]._id;
  }

  if (view === 'summary') {
    const summary = await holdService.summary();
    return { collection: 'quality_holds', view: 'summary', ...summary };
  }

  const options = lineId ? { lineId } : {};
  let issues;
  switch (view) {
    case 'needs_followup': issues = await holdService.needingFollowUp(options); break;
    case 'not_on_hold': issues = await holdService.notOnHold(options); break;
    case 'pending_disposition': issues = await holdService.pendingDisposition(options); break;
    // Product sorted or reworked, waiting to be checked again
    case 'to_check_again': issues = await holdService.toCheckAgain(options); break;
    default: issues = [];
  }

  return {
    collection: 'quality_holds',
    view,
    count: issues.length,
    issues: issues.slice(0, limit).map(i => ({
      id: i._id,
      description: i.description?.slice(0, 150),
      line: i.line?.name || 'Unknown',
      status: i.status,
      holdCompleted: i.qualityHold?.holdInfoCompleted || false,
      productOnHold: i.qualityHold?.productOnHold,
      disposition: i.qualityHold?.disposition?.status,
      affectedProducts: i.qualityHold?.affectedProductNames || [],
      holdTag: i.qualityHold?.holdDetails?.holdTagNumber,
      holdLocation: i.qualityHold?.holdDetails?.location,
      // How much is on hold (amount and the plant's unit key) and where, each place with its lot
      quantity: i.qualityHold?.quantity?.amount != null ? i.qualityHold.quantity : null,
      places: (i.qualityHold?.places || []).map(place => ({ where: place.where, lot: place.lot || null, amount: place.amount ?? null })),
      // Steps of sorted or reworked product still to be checked again
      toCheckAgain: (i.qualityHold?.rechecks || []).filter(step => !step.done).map(step => ({ status: step.status, quantity: step.quantity })),
      createdAt: i.createdAt
    }))
  };
}

async function handleSixSAudits(args) {
  // A 6S audit is a check of the kind "audit": each audit with its target, whether it is
  // due, and its latest score, in all and under each heading
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 10, 20);
  const checkService = require('./checkService');
  const [plans, scored] = await Promise.all([checkService.plans({ kind: 'audit' }), checkService.scores({ kind: 'audit' })]);
  const byPlan = new Map(scored.plans.map(plan => [String(plan.plan), plan]));
  const areas = plans.filter(plan => !filters.name || searchRegex(filters.name).test(plan.name)).slice(0, limit).map((plan) => {
    const latest = (byPlan.get(String(plan._id))?.checks || []).slice(-1)[0];
    return {
      name: plan.name,
      description: (plan.needs || '').slice(0, 150),
      targetScorePercent: plan.target,
      isOverdue: Boolean(plan.due || plan.missed),
      ...(latest && { latestAudit: { date: latest.doneAt, auditor: latest.by, scorePercent: latest.score, scoresByHeading: latest.scores, meetsTarget: plan.target == null ? null : latest.score >= plan.target } })
    };
  });
  return { collection: 'sixs_areas', areaCount: areas.length, areas, averageByHeadingPercent: scored.headings };
}

async function handleTrainingCompliance(args) {
  const TrainingAssignment = require('../models/TrainingAssignment');
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 15, 30);

  const query = {};
  if (filters.status) query.status = filters.status;
  if (filters.isMandatory) query.isMandatory = true;

  // Overdue filter
  if (filters.overdueOnly) {
    query.status = { $in: ['assigned', 'in_progress'] };
    query.dueDate = { $lt: new Date() };
  }

  let dbQuery = TrainingAssignment.find(query)
    .populate('training', 'title category')
    .populate('user', 'name')
    .sort({ dueDate: 1 })
    .limit(limit);

  // User name filter (post-populate)
  const assignments = await dbQuery.lean();
  let filtered = assignments;
  if (filters.userName) {
    const nameRegex = searchRegex(filters.userName);
    filtered = assignments.filter(a => nameRegex.test(a.user?.name));
  }
  if (filters.trainingTitle) {
    const titleRegex = searchRegex(filters.trainingTitle);
    filtered = filtered.filter(a => titleRegex.test(a.training?.title));
  }

  // Count overdue
  const overdueTotal = await TrainingAssignment.countDocuments({
    status: { $in: ['assigned', 'in_progress'] },
    dueDate: { $lt: new Date() }
  });

  return {
    collection: 'training_assignments',
    count: filtered.length,
    overdueTotal,
    assignments: filtered.map(a => ({
      training: a.training?.title,
      category: a.training?.category,
      user: a.user?.name,
      status: a.status,
      dueDate: a.dueDate,
      isMandatory: a.isMandatory,
      isOverdue: a.dueDate && new Date() > new Date(a.dueDate) && ['assigned', 'in_progress'].includes(a.status),
      score: a.latestAttempt?.percentage,
      passed: a.latestAttempt?.passed
    }))
  };
}

async function handlePLCSignals(args) {
  const PLCSignal = require('../models/PLCSignal');
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 20, 50);

  if (filters.lines || filters.lineName) {
    const lineName = filters.lines || filters.lineName;
    const lines = await resolveLines(lineName);
    if (lines.length === 0) return { signals: [], message: await noLineMessage(lineName) };

    const signals = await PLCSignal.findByLine(lines[0]._id);
    const signalSlice = signals.slice(0, limit);

    return {
      collection: 'plc_signals',
      line: lines[0].name,
      count: signalSlice.length,
      totalSignals: signals.length,
      signals: signalSlice.map(s => ({
        name: s.name, group: s.group, dataType: s.dataType,
        value: s.currentValue?.value, quality: s.currentValue?.quality,
        unit: s.unit, lastUpdated: s.currentValue?.timestamp, isStale: s.isStale
      }))
    };
  }

  if (filters.group || args.keyword) {
    const groupName = filters.group || args.keyword;
    const groupFilter = { deletedAt: null, group: searchRegex(groupName) };
    const signals = await PLCSignal.find(groupFilter)
      .populate('lines', 'name')
      .sort({ name: 1 })
      .limit(limit)
      .lean();

    return {
      collection: 'plc_signals',
      group: groupName,
      count: signals.length,
      signals: signals.map(s => ({
        name: s.name, lines: s.lines?.map(m => m.name) || [],
        dataType: s.dataType, value: s.currentValue?.value,
        quality: s.currentValue?.quality, unit: s.unit, lastUpdated: s.currentValue?.timestamp
      }))
    };
  }

  // No filter — return groups summary
  const groups = await PLCSignal.getGroups();
  return { collection: 'plc_signals', availableGroups: groups, message: 'Specify name or group to get signal values.' };
}

async function handleChangeovers(args) {
  const ChangeoverExecution = require('../models/ChangeoverExecution');
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 10, 20);

  const query = {};
  if (filters.lineId || filters.lineName) {
    const lineName = filters.lineId || filters.lineName;
    if (typeof lineName === 'string') {
      const lines = await resolveLines(lineName);
      if (lines.length === 0) return { changeovers: [], message: await noLineMessage(lineName) };
      query.lineId = { $in: lines.map(m => m._id) };
    }
  }
  if (filters.status) query.status = filters.status;

  const { toolingNames } = ChangeoverExecution;
  const changeovers = await ChangeoverExecution.find(query)
    .populate('lineId', 'name')
    .populate('scheduledBy', 'name')
    .select('changeoverId lineId fromToolings toToolings kind targetMinutes nextRun status scheduledStart actualStart actualCompletion abandonReason')
    .sort({ scheduledStart: -1 })
    .limit(limit)
    .lean();

  // Where each one's checklist stands (a check it asked for as it started)
  const checks = await require('./checkService').ofChangeovers(changeovers.map(c => c._id));
  const result = {
    collection: 'changeovers',
    count: changeovers.length,
    changeovers: changeovers.map(c => {
      const its = checks.get(String(c._id)) || [];
      const totalItems = its.reduce((sum, check) => sum + check.asks, 0);
      const completedItems = its.reduce((sum, check) => sum + check.answered, 0);
      return {
        id: c.changeoverId,
        line: c.lineId?.name || 'Unknown',
        fromToolings: toolingNames(c.fromToolings) || 'New Setup',
        // No tooling named: one inside a run (a wash-down), or a plant that swaps none
        toToolings: toolingNames(c.toToolings) || 'None named',
        kind: c.kind?.name || null,
        insideARun: Boolean(c.kind?.inside),
        targetMinutes: c.targetMinutes || null,
        // What the line makes after it, where that was said when it was scheduled
        ...(ChangeoverExecution.saysWhatIsNext(c) && {
          thenMakes: [c.nextRun.products.map(product => product.name).join(', '), c.nextRun.number].filter(Boolean).join(' · ')
        }),
        status: c.status,
        ...(c.abandonReason && { abandonReason: c.abandonReason }),
        scheduledStart: c.scheduledStart,
        actualStart: c.actualStart,
        actualCompletion: c.actualCompletion,
        durationMinutes: c.actualStart && c.actualCompletion
          ? Math.round((new Date(c.actualCompletion) - new Date(c.actualStart)) / 60000) : null,
        checklistProgress: totalItems > 0 ? `${completedItems}/${totalItems}` : 'No checklist',
        isOverdue: c.status === 'scheduled' && new Date(c.scheduledStart) < new Date()
      };
    })
  };

  // Dashboard stats
  try {
    result.stats = await ChangeoverExecution.getDashboardStats();
  } catch (e) {
    logger.warn('getDashboardStats unavailable', { error: e.message });
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────
// TOOL 2: get_line_context — Holistic line view
// ─────────────────────────────────────────────────────────────────────

async function handleGetLineContext(args) {
  const { lineName } = args;
  const include = args.include || ['issues', 'parameters', 'tooling', 'changeovers', 'assets'];

  const lines = await resolveLines(lineName);
  if (lines.length === 0) return { error: await noLineMessage(lineName) };

  const line = lines[0];
  const lineId = line._id;

  const result = {
    line: {
      id: lineId,
      name: line.name,
      // The toolings in the line: the ones that sit right under it in the tree
      currentToolings: (await require('./whatRuns').installedInLine(lineId)).map(tooling => tooling.name),
      // What it is making now and what is next (a run); null where the plant has said nothing
      ...await (async () => {
        const { run, next } = (await require('./runService').nowOn([lineId])).get(String(lineId));
        const say = r => (r ? { products: r.products.map(p => p.name), number: r.number || undefined, since: r.startedAt || undefined, trial: r.trial || undefined } : null);
        return { making: say(run), next: say(next) };
      })()
    }
  };

  // Parallel data loading for included sections
  const loaders = [];

  if (include.includes('issues')) {
    loaders.push(
      Issue.find({ line: lineId, status: { $in: ['open', 'in_progress', 'long_term_action'] } })
        .populate('createdBy', 'name')
        .populate('activeWorkers.technician', 'name')
        .select('description status createdAt resolution activeWorkers monitoring deferral partsWait')
        .sort({ createdAt: -1 })
        .limit(15)
        .lean()
        .then(issues => {
          result.activeIssues = {
            count: issues.length,
            issues: issues.map((i) => {
              // Work has stopped until a part arrives: since when, and which part if it was said
              const wait = i.partsWait?.isWaiting && (i.partsWait.waits || []).find(w => !w.endedAt);
              return {
                id: i._id,
                description: i.description?.slice(0, 200),
                status: i.status,
                createdAt: i.createdAt,
                workers: i.activeWorkers?.filter(w => w.workStatus === 'working').map(w => w.technician?.name) || [],
                isMonitoring: i.monitoring?.isMonitoring || false,
                isDeferred: i.status === 'long_term_action',
                // (what it waits for: the plant's kind of wait, parts where older records say none)
                ...(wait && { waiting: { for: wait.kind || 'parts', since: wait.startedAt, expectedAt: wait.expectedAt || null, note: wait.note || null } })
              };
            })
          };
        })
    );
    // Fixes marked temporary that nobody has made permanent yet: what the board counts on the line's card
    loaders.push(
      Issue.temporaryFixesInPlace({ line: lineId })
        .select('description resolvedAt resolution')
        .limit(15)
        .lean()
        .then(async (fixes) => {
          const label = await resolutionLabels(fixes.map(f => f.resolution?.rootCause), []);
          result.temporaryFixes = {
            count: fixes.length,
            meaning: 'Fixes the technician marked as temporary. Each stays in place until someone makes it permanent.',
            fixes: fixes.map(f => ({
              id: f._id,
              problem: f.description?.slice(0, 200),
              fixedAt: f.resolvedAt,
              rootCause: f.resolution?.rootCause ? label.rootCause(f.resolution.rootCause) : null,
              properFixNeeds: f.resolution?.temporary?.needs || null
            }))
          };
        })
    );
  }

  if (include.includes('parameters')) {
    loaders.push(
      (async () => {
        // The line's settings as they stand now, in words
        const { count, sheetFor, parameters } = await require('./setupSheetService').said(lineId, { limit: 30 });
        result.parameters = { count, sheetFor, parameters };
      })()
    );
  }

  if (include.includes('tooling')) {
    loaders.push(
      (async () => {
        const Tooling = require('../models/Tooling');
        const toolings = await Tooling.find({ associatedLines: lineId })
          .select('name parents away switchedOffAt')
          .populate('away.status', 'name')
          .lean();
        // What goes with what is stored on the product (services/whatRuns.js)
        const { productsByTooling, productsOfLine, isInLine } = require('./whatRuns');
        const made = await productsByTooling(toolings.map(m => m._id));

        result.toolings = {
          count: toolings.length,
          // Every product that runs on this line, whatever makes it (a line may run no tooling)
          lineProducts: (await productsOfLine(lineId)).map(p => p.productName),
          toolings: toolings.map(m => ({
            name: m.name,
            products: made[String(m._id)].map(p => p.productName),
            isCurrent: isInLine(m, lineId),
            // Where it is while it is out of the line, when someone said
            ...(!isInLine(m, lineId) && m.away?.status && { where: m.away.status.name, ...(m.away.dueBack && { dueBack: m.away.dueBack }) }),
            ...(m.switchedOffAt && { retired: true })
          }))
        };
      })()
    );
  }

  if (include.includes('changeovers')) {
    loaders.push(
      (async () => {
        const ChangeoverExecution = require('../models/ChangeoverExecution');
        const { toolingNames } = ChangeoverExecution;
        const recent = await ChangeoverExecution.find({ lineId })
          .select('changeoverId fromToolings toToolings status scheduledStart actualStart actualCompletion')
          .sort({ scheduledStart: -1 })
          .limit(5)
          .lean();

        result.recentChangeovers = {
          count: recent.length,
          changeovers: recent.map(c => ({
            id: c.changeoverId,
            fromToolings: toolingNames(c.fromToolings) || 'New Setup',
            toToolings: toolingNames(c.toToolings) || 'Unknown',
            status: c.status,
            scheduledStart: c.scheduledStart,
            durationMinutes: c.actualStart && c.actualCompletion
              ? Math.round((new Date(c.actualCompletion) - new Date(c.actualStart)) / 60000) : null
          }))
        };
      })()
    );
  }

  if (include.includes('assets')) {
    loaders.push(
      (async () => {
        const Asset = require('../models/Asset');
        // The line's own node and what is under it
        const assets = await Asset.find({ $or: [{ _id: lineId }, { ancestors: lineId }], deletedAt: null })
          .populate('assetType', 'name key')
          .select('name switchedOffAt assetType path criticality notes')
          .limit(20)
          .lean();

        result.assets = {
          count: assets.length,
          assets: assets.map(a => ({
            name: a.name,
            type: a.assetType?.name,
            ...(a.switchedOffAt && { retired: true }),
            criticality: a.criticality,
            notes: a.notes?.slice(0, 100)
          }))
        };
      })()
    );
  }

  await Promise.all(loaders);
  return result;
}

// ─────────────────────────────────────────────────────────────────────
// TOOL 3: search_everything — Unified semantic + keyword search
// ─────────────────────────────────────────────────────────────────────

async function handleSearchEverything(args) {
  const { query, lineName, limit: rawLimit } = args;
  const sources = args.sources || ['knowledge', 'issues', 'assets', 'help_articles'];
  const limit = Math.min(rawLimit || 5, 10);

  const result = { query, results: [] };
  const searches = [];

  // Knowledge base semantic search
  if (sources.includes('knowledge')) {
    searches.push(
      (async () => {
        try {
          const chunks = await embeddingService.searchKnowledge(query, limit, {
            assetNamePattern: lineName || undefined
          });

          if (chunks.length > 0) {
            result.knowledge = {
              count: chunks.length,
              documents: chunks.map(c => ({
                title: c.sourceTitle,
                content: (c.text || c.content)?.slice(0, 300),
                page: c.pageNumber || (c.pageNumbers && c.pageNumbers[0]),
                category: c.sourceCategory,
                relevance: c.score ? Math.round(c.score * 100) / 100 : null
              }))
            };
          }
        } catch (e) {
          logger.warn('Knowledge search failed', { error: e.message });
        }
      })()
    );
  }

  // Similar issues (vector search)
  if (sources.includes('issues')) {
    searches.push(
      (async () => {
        let similar = [];
        try {
          similar = await embeddingService.searchSimilarIssues(query, limit, { wordFallback: false });
        } catch (e) {
          similar = [];
        }
        if (similar.length > 0) {
          result.similarIssues = {
            count: similar.length,
            issues: similar.map(i => ({
              id: i._id,
              description: i.description?.slice(0, 200),
              line: i.line?.name || 'Unknown',
              rootCause: i.resolution?.rootCause,
              actionsTaken: i.resolution?.actionsTaken,
              resolutionDetails: i.resolution?.additionalComments?.slice(0, 200),
              resolvedAt: i.resolvedAt
            }))
          };
          return;
        }

        // No AI search (plain MongoDB, or issues without embeddings): match the words of
        // the question against problem descriptions, on the named line if there is one
        const match = { $or: textConditions('description', query) };
        if (args.lineName) {
          const lines = await resolveLines(args.lineName);
          if (lines.length > 0) match.line = { $in: lines.map(m => m._id) };
        }
        const fixes = await summarizeFixes(match, limit, { rankByWords: searchWords(query) });
        if (fixes.length > 0) result.similarIssues = { matchedBy: 'words', pastFixes: fixes };
      })()
    );
  }

  // Asset search
  if (sources.includes('assets')) {
    searches.push(
      (async () => {
        const Asset = require('../models/Asset');
        const regex = searchRegex(query);
        const assetFilter = { deletedAt: null, $or: [{ name: regex }, { notes: regex }, { tags: regex }] };

        if (lineName) {
          const lines = await resolveLines(lineName);
          // Those lines and what is under them
          if (lines.length > 0) {
            const ids = lines.map(m => m._id);
            assetFilter.$and = [{ $or: [{ _id: { $in: ids } }, { ancestors: { $in: ids } }] }];
          }
        }

        const assets = await Asset.find(assetFilter)
          .populate('assetType', 'name')
          .populate('ancestors', 'name role')
          .select('name switchedOffAt assetType role ancestors path notes')
          .limit(limit)
          .lean();

        if (assets.length > 0) {
          result.assets = {
            count: assets.length,
            assets: assets.map(a => ({
              name: a.name,
              type: a.assetType?.name,
              line: a.role === 'line' ? a.name : a.ancestors?.find(above => above.role === 'line')?.name,
              ...(a.switchedOffAt && { retired: true }),
              path: a.path,
              notes: a.notes?.slice(0, 100)
            }))
          };
        }
      })()
    );
  }

  // Help article search (app_help context only — line guides are in AssetDocument now)
  if (sources.includes('help_articles')) {
    searches.push(
      (async () => {
        const HelpArticle = require('../models/HelpArticle');
        const AssetDocument = require('../models/AssetDocument');
        const regex = searchRegex(query);

        // Search app_help articles
        const articles = await HelpArticle.find({
          ...(await require('./helpArticleService').whileModuleOn()),
          context: 'app_help',
          isPublished: true,
          $or: [{ title: regex }, { 'steps.title': regex }, { 'steps.description': regex }, { tags: regex }]
        })
          .select('title slug category steps')
          .limit(limit)
          .lean();

        // Also search authored AssetDocuments (merged line guides)
        const authoredDocs = await AssetDocument.find({
          contentType: 'authored',
          deletedAt: null,
          isPublished: true,
          $or: [{ title: regex }, { 'steps.title': regex }, { 'steps.description': regex }, { tags: regex }]
        })
          .select('title category steps')
          .limit(limit)
          .lean();

        const combined = [
          ...articles.map(a => ({
            title: a.title,
            source: 'help',
            category: a.category,
            stepCount: a.steps?.length || 0,
            steps: (a.steps || []).slice(0, 3).map(s => ({
              title: s.title,
              description: s.description?.slice(0, 150)
            }))
          })),
          ...authoredDocs.map(d => ({
            title: d.title,
            source: 'document_control',
            category: d.category,
            stepCount: d.steps?.length || 0,
            steps: (d.steps || []).slice(0, 3).map(s => ({
              title: s.title,
              description: s.description?.slice(0, 150)
            }))
          }))
        ];

        if (combined.length > 0) {
          result.helpArticles = {
            count: combined.length,
            articles: combined
          };
        }
      })()
    );
  }

  await Promise.all(searches);

  // Total results count
  result.totalResults =
    (result.knowledge?.count || 0) +
    (result.similarIssues?.count || 0) +
    (result.assets?.count || 0) +
    (result.helpArticles?.count || 0);

  return result;
}

// ─────────────────────────────────────────────────────────────────────
// TOOL 4: get_statistics — Aggregation across domains
// ─────────────────────────────────────────────────────────────────────

/**
 * The period a statistics question covers: the last `days` days up to now, or with
 * `weeks` the last N whole plant weeks before this one ("last week", "the last 4 full
 * weeks"), so a partly-over week doesn't count as a full one.
 */
function statisticsPeriod({ days: rawDays, weeks }) {
  if (Number.isInteger(weeks) && weeks > 0 && weeks <= 52) {
    const thisWeek = require('../config/timezone.config').startOfPlantWeek();
    const start = thisWeek.clone().subtract(weeks, 'weeks');
    return {
      startDate: start.toDate(),
      endDate: thisWeek.toDate(),
      days: weeks * 7,
      label: `The ${weeks === 1 ? 'last whole week' : `last ${weeks} whole weeks`}: ${start.format('ddd MMM D')} to ${thisWeek.clone().subtract(1, 'day').format('ddd MMM D')} (this week left out)`
    };
  }
  const days = rawDays || 30;
  return { startDate: new Date(Date.now() - days * 24 * 60 * 60 * 1000), endDate: null, days, label: `Last ${days} days` };
}

async function handleGetStatistics(args) {
  const { domain, lineName } = args;
  const period = statisticsPeriod(args);
  const { startDate, days } = period;

  switch (domain) {
    case 'issues': return getIssueStatistics(args, period);
    case 'changeovers': return getChangeoverStatistics(lineName, period);
    case 'training': return getTrainingStatistics();
    case 'safety': return getSafetyStatistics(startDate, days);
    case 'plc_signals': return getPLCSignalStatistics(args);
    case 'pm_suggestions': return getPMSuggestionStatistics();
    default: return { error: `Unknown statistics domain "${domain}". Available: issues, changeovers, pm_suggestions, training, safety, plc_signals` };
  }
}

// The PM tasks the app suggests from root causes that keep coming back, by the same rule
// as the PM Overview page (services/pmSuggestionService.js), so Merlin and the page agree.
const PM_SUGGESTION_ROWS = 10;

async function getPMSuggestionStatistics() {
  if (!(await isModuleOn('pm'))) {
    return { error: '"pm_suggestions" is not available: that module is turned off for this plant.' };
  }
  const { getSuggestions } = require('./pmSuggestionService');
  const s = await getSuggestions();
  return {
    domain: 'pm_suggestions',
    period: `Last ${s.days} days`,
    rule: `A PM task is suggested when one root cause was fixed ${s.minTimes} times or more on one machine in ${s.days} days. A person adds it to a PM area or dismisses it on the PM Overview page; nothing is added by itself.`,
    openSuggestions: {
      count: s.open.length,
      suggestions: s.open.slice(0, PM_SUGGESTION_ROWS).map(o => ({
        line: o.line.name, rootCause: o.rootCause.label, timesFixed: o.times, mostOftenSeenAs: o.problem, suggestedFrequency: o.frequency
      }))
    },
    // What became of the ones a person added: timesNow is filled once the task has run for the whole period
    added: s.added.slice(0, PM_SUGGESTION_ROWS).map(a => ({
      line: a.line.name, rootCause: a.rootCause.label, pmArea: a.area?.name || null, addedAt: a.addedAt,
      timesFixedBefore: a.timesBefore, timesFixedNow: a.timesNow
    })),
    dismissed: s.dismissed
  };
}

// Issue statistics use the same service as the Issue Analytics page, so Merlin
// and the page always give the same numbers. Times are minutes from the issues'
// own timestamps (time to respond, time to fix), never "downtime".
const ISSUE_BREAKDOWN_ROWS = 10;
const compactTimes = t => ({ medianMin: t.median, p90Min: t.p90, timedIssues: t.count });

/**
 * Names the recent plant weeks ("this week (so far)", "last week", "the week before
 * last") for a week of the plant's (given by its first day, YYYY-MM-DD), so Merlin can't mix them up.
 */
function weekName(weekStart) {
  const moment = require('moment-timezone');
  const { getFacilityTimezone, startOfPlantWeek } = require('../config/timezone.config');
  const weeksAgo = startOfPlantWeek().diff(moment.tz(weekStart, getFacilityTimezone()), 'weeks');
  return ['this week (so far)', 'last week', 'the week before last'][weeksAgo];
}

async function getIssueStatistics(args, { startDate, endDate, label }) {
  const { getIssueAnalytics } = require('./issueAnalyticsService');
  const { groupBy: rawGroupBy, lineName, shift } = args;
  const groupBy = rawGroupBy || 'problem';
  const moment = require('moment-timezone');
  const { getFacilityTimezone, startOfPlantWeek } = require('../config/timezone.config');
  const timezone = getFacilityTimezone();
  // Week by week: start on the first day of the plant's first week, so no week is cut short
  const from = groupBy === 'week' ? startOfPlantWeek(startDate).toDate() : startDate;

  let lineId;
  if (lineName) {
    const lines = await resolveLines(lineName);
    if (lines.length === 0) return { message: await noLineMessage(lineName) };
    if (lines.length > 1) {
      return { message: `"${lineName}" matches several machines. Ask which one.`, matches: lines.map(m => m.name) };
    }
    lineId = lines[0]._id.toString();
  }

  let a;
  try {
    a = await getIssueAnalytics({ startDate: from, endDate, lineId, shift });
  } catch (err) {
    if (err instanceof RangeError) return { error: err.message };
    throw err;
  }
  const rows = (list, extra = () => ({})) => list.slice(0, ISSUE_BREAKDOWN_ROWS).map(r => ({
    label: r.label, count: r.count, cumulativePct: r.cumulativePct, fixTime: compactTimes(r.fix), ...extra(r)
  }));

  let breakdown;
  switch (groupBy) {
    // Did it hold? Of each cause's fixes, how many had the same problem back on the same line within a week
    case 'rootCause': breakdown = rows(a.byRootCause, r => ({ cameBackWithinWeek: r.cameBackWithinWeek, tooNewToJudge: r.tooNewToJudge })); break;
    case 'line':
      breakdown = rows(a.byLine, m => ({
        stations: m.stations.filter(st => st.id).slice(0, 5).map(st => ({ station: st.label, count: st.count }))
      }));
      break;
    case 'shift':
      breakdown = a.byShift.map(sh => ({
        label: `${sh.label} (${sh.hours})`, count: sh.count, respondTime: compactTimes(sh.respond), fixTime: compactTimes(sh.fix)
      }));
      break;
    case 'weekday_hour':
      breakdown = [...a.heatmap].sort((x, y) => y.count - x.count).slice(0, ISSUE_BREAKDOWN_ROWS)
        .map(c => ({ weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][c.weekday - 1], hour: c.hour, count: c.count }));
      break;
    case 'week': {
      // Weeks start on Monday in plant time; the current week is only partly over
      breakdown = a.trend.map((w) => {
        const which = weekName(w.week);
        return { weekStarting: w.week, ...(which && { which }), count: w.count, fixTime: compactTimes(w.fix) };
      });
      break;
    }
    default: breakdown = rows(a.byProblem);
  }

  return {
    domain: 'issues',
    period: groupBy === 'week' && !endDate ? `Whole weeks since ${moment.tz(from, timezone).format('ddd MMM D')}` : label,
    shift: shift || 'all',
    timeDefinitions: 'respondTime: reported until someone started work. fixTime: work started until fixed. Minutes, from the times people entered in the app; do not call them downtime.',
    summary: {
      totalIssues: a.summary.issues,
      open: a.summary.open,
      resolved: a.summary.resolved,
      // Issues someone reported a second time while still open; not a fix that failed (byRootCause says that)
      reportedAgainWhileOpenPct: a.summary.repeatPct,
      respondTime: compactTimes(a.summary.respond),
      fixTime: compactTimes(a.summary.fix),
      leftOutOfTimes: a.summary.untimedCount,
      // Part of the fix time, not on top of it: fixTime is the whole time, waits included
      waitingForParts: { issues: a.partsWait.issues, totalMin: a.partsWait.minutes },
      // Fixes closed with the cause "not known yet": left out of the causes, counted here
      causeNotKnownYet: a.notKnownYet?.count || 0,
      fixesThatHeld: { pct: a.summary.held.pct, ofFixesOldEnough: a.summary.held.judged, newerLeftOut: a.summary.held.newer }
    },
    groupedBy: groupBy,
    breakdown,
    topProblems: a.top.slice(0, 5).map(t => ({ problem: t.problem, line: t.line, count: t.count, fixMedianMin: t.fix.median }))
  };
}

async function getChangeoverStatistics(lineName, { startDate, endDate, days, label }) {
  const ChangeoverExecution = require('../models/ChangeoverExecution');

  const matchFilter = {
    status: 'completed',
    actualStart: { $exists: true },
    actualCompletion: { $exists: true, $gte: startDate, ...(endDate && { $lt: endDate }) }
  };

  let lineIds;
  if (lineName) {
    const lines = await resolveLines(lineName);
    if (lines.length === 0) return { message: await noLineMessage(lineName) };
    lineIds = lines.map(m => m._id);
    matchFilter.lineId = { $in: lineIds };
  }

  // The same numbers as the Changeover Dashboard chart: median minutes per week for each changeover type
  const { getChangeoverTimes } = require('./changeoverTimesService');
  const { types } = await getChangeoverTimes({ days, lineIds });

  const stats = await ChangeoverExecution.aggregate([
    { $match: matchFilter },
    { $project: { lineId: 1, durationMs: { $subtract: ['$actualCompletion', '$actualStart'] } } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        avgDurationMs: { $avg: '$durationMs' },
        minDurationMs: { $min: '$durationMs' },
        maxDurationMs: { $max: '$durationMs' }
      }
    }
  ]);

  const s = stats[0] || {};
  return {
    domain: 'changeovers',
    period: label,
    completedCount: s.count || 0,
    avgDurationMinutes: s.avgDurationMs ? Math.round(s.avgDurationMs / 60000) : null,
    minDurationMinutes: s.minDurationMs ? Math.round(s.minDurationMs / 60000) : null,
    maxDurationMinutes: s.maxDurationMs ? Math.round(s.maxDurationMs / 60000) : null,
    byChangeoverType: types.map(t => ({
      ...t,
      weeks: t.weeks.map((w) => {
        const which = weekName(w.week);
        return which ? { ...w, which } : w;
      })
    }))
  };
}

async function getTrainingStatistics() {
  const TrainingAssignment = require('../models/TrainingAssignment');

  const [statusCounts, overdueCount, categoryStats] = await Promise.all([
    TrainingAssignment.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    TrainingAssignment.countDocuments({
      status: { $in: ['assigned', 'in_progress'] },
      dueDate: { $lt: new Date() }
    }),
    TrainingAssignment.aggregate([
      { $lookup: { from: 'trainings', localField: 'training', foreignField: '_id', as: 'trainingDoc' } },
      { $unwind: '$trainingDoc' },
      { $group: { _id: '$trainingDoc.category', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } },
      { $sort: { total: -1 } }
    ])
  ]);

  return {
    domain: 'training',
    statusBreakdown: statusCounts.reduce((acc, s) => { acc[s._id] = s.count; return acc; }, {}),
    overdueCount,
    byCategory: categoryStats.map(c => ({
      category: c._id,
      total: c.total,
      completed: c.completed,
      completionRate: c.total > 0 ? Math.round((c.completed / c.total) * 100) : 0
    }))
  };
}

async function getSafetyStatistics(startDate, days) {
  const SafetyIncident = require('../models/SafetyIncident');

  const [typeCounts, statusCounts, openCount] = await Promise.all([
    SafetyIncident.aggregate([
      { $match: { dateOccurred: { $gte: startDate } } },
      { $unwind: '$incidentTypes' },
      { $group: { _id: '$incidentTypes', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]),
    SafetyIncident.aggregate([
      { $match: { dateOccurred: { $gte: startDate } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    SafetyIncident.countDocuments({ status: { $in: ['reported', 'under_investigation', 'action_required'] } })
  ]);

  return {
    domain: 'safety',
    period: `Last ${days} days`,
    openIncidents: openCount,
    byType: typeCounts.map(t => ({ type: t._id, count: t.count })),
    byStatus: statusCounts.reduce((acc, s) => { acc[s._id] = s.count; return acc; }, {})
  };
}

async function getPLCSignalStatistics(args) {
  const PLCSignal = require('../models/PLCSignal');
  const SignalHistory = require('../models/SignalHistory');

  const { signalName, lineName, hoursBack: rawHours } = args;
  if (!signalName) return { error: 'signalName is required for PLC signal statistics' };

  const signalFilter = { deletedAt: null, name: searchRegex(signalName) };
  if (lineName) {
    const lines = await resolveLines(lineName);
    if (lines.length > 0) signalFilter.lines = { $in: lines.map(m => m._id) };
  }

  const signal = await PLCSignal.findOne(signalFilter).lean();
  if (!signal) return { message: `No signal found matching "${signalName}"` };

  const hoursBack = Math.min(rawHours || 24, 168);
  const from = new Date(Date.now() - hoursBack * 60 * 60 * 1000);
  const stats = await SignalHistory.getStatistics(signal._id, from, new Date());

  return {
    domain: 'plc_signals',
    signal: signal.name,
    dataType: signal.dataType,
    unit: signal.unit,
    period: `Last ${hoursBack} hours`,
    currentValue: signal.currentValue?.value,
    statistics: {
      totalChanges: stats.count,
      minValue: stats.minValue,
      maxValue: stats.maxValue,
      avgValue: stats.avgValue != null ? Math.round(stats.avgValue * 100) / 100 : null,
      trueCount: stats.trueCount,
      falseCount: stats.falseCount,
      goodQuality: stats.goodCount,
      badQuality: stats.badCount,
      firstRecord: stats.firstTimestamp,
      lastRecord: stats.lastTimestamp
    }
  };
}

// ─────────────────────────────────────────────────────────────────────
// CUSTOM HANDLER: setup_sheets — Enriched with resolved parameter names
// ─────────────────────────────────────────────────────────────────────

async function handleSetupSheets(args) {
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 10, 20);
  const which = { limit };

  if (filters.line) {
    const lines = await resolveLines(filters.line);
    if (lines.length === 0) return { collection: 'setup_sheets', count: 0, sheets: [], message: await noLineMessage(filters.line) };
    which.lineIds = lines.map(m => m._id);
  }
  if (filters.tooling) {
    const toolings = await resolveToolings(filters.tooling);
    if (toolings.length === 0) return { collection: 'setup_sheets', count: 0, sheets: [], message: `No tooling found matching "${filters.tooling}"` };
    which.toolingIds = toolings.map(m => m._id);
  }

  // Each sheet's standard, and what is set differently at the line (services/setupSheetService.js)
  const sheets = await require('./setupSheetService').sheetsSaid(which);
  return { collection: 'setup_sheets', count: sheets.length, sheets };
}

// ─────────────────────────────────────────────────────────────────────
// CUSTOM HANDLER: checklist_templates — Grouped by role with flags
// ─────────────────────────────────────────────────────────────────────

async function handleChecklistTemplates(args) {
  // A changeover's checklist is a check of the kind "changeover": its steps in order, each
  // with the minutes it is expected to take and the steps that come first
  const filters = args.filters || {};
  const limit = Math.min(args.limit || 5, 10);
  const plans = (await require('./checkService').plans({ kind: 'changeover' }))
    .filter(plan => !filters.templateName || searchRegex(filters.templateName).test(plan.name)).slice(0, limit);
  if (!plans.length) return { collection: 'checklist_templates', message: 'No changeover checklist found' };
  return {
    collection: 'checklist_templates',
    count: plans.length,
    templates: plans.map((plan) => {
      const steps = plan.fields.filter(field => !field.retired);
      const nameOf = key => steps.find(step => step.key === key)?.name || key;
      return {
        name: plan.name,
        place: plan.place?.name || 'Any line',
        askedBy: plan.when?.event === 'changeover' ? 'every changeover that starts' : 'started by hand',
        expectedMinutes: steps.reduce((sum, step) => sum + (step.minutes || 0), 0) || null,
        steps: steps.map(step => ({
          step: step.name, ...(step.group && { under: step.group }), ...(step.minutes && { expectedMinutes: step.minutes }),
          ...(step.after?.length && { comesAfter: step.after.map(nameOf) })
        }))
      };
    })
  };
}

// ─────────────────────────────────────────────────────────────────────
// DEDICATED HANDLER: get_diagnostic_tree
// ─────────────────────────────────────────────────────────────────────

async function handleGetDiagnosticTree(args) {
  const DiagnosticTree = getModel('DiagnosticTree');
  const { symptom, lineName, treeName } = args;
  const matchedTrees = [];

  if (treeName) {
    // Direct name lookup
    const trees = await DiagnosticTree.find({ name: searchRegex(treeName) })
      .populate('linkedLines', 'name')
      .lean();
    matchedTrees.push(...trees);
  } else {
    // Keyword/symptom matching via triggerKeywords
    if (symptom) {
      const keywords = symptom.toLowerCase().split(/\s+/).filter(w => w.length > 2);
      if (keywords.length > 0) {
        const keywordTrees = await DiagnosticTree.find({
          triggerKeywords: { $in: keywords }
        })
          .populate('linkedLines', 'name')
          .lean();
        matchedTrees.push(...keywordTrees);
      }

      // Fallback: text search on name/description if no keyword matches
      if (matchedTrees.length === 0) {
        const regex = searchRegex(symptom);
        const textTrees = await DiagnosticTree.find({
          $or: [{ name: regex }, { description: regex }]
        })
          .populate('linkedLines', 'name')
          .lean();
        matchedTrees.push(...textTrees);
      }
    }

    // Line filter
    if (lineName) {
      const lines = await resolveLines(lineName);
      if (lines.length > 0) {
        const lineIds = lines.map(m => m._id.toString());
        if (matchedTrees.length > 0) {
          // Filter existing results by line
          const filtered = matchedTrees.filter(t =>
            t.linkedLines?.some(lm => lineIds.includes(lm._id.toString()))
          );
          // Keep originals if filtering removes all (trees may be generic)
          if (filtered.length > 0) {
            matchedTrees.length = 0;
            matchedTrees.push(...filtered);
          }
        } else {
          // Search by line only
          const lineTrees = await DiagnosticTree.find({
            linkedLines: { $in: lines.map(m => m._id) }
          })
            .populate('linkedLines', 'name')
            .lean();
          matchedTrees.push(...lineTrees);
        }
      }
    }

    // No filters — return available tree catalog
    if (!symptom && !lineName) {
      const allTrees = await DiagnosticTree.find({})
        .populate('linkedLines', 'name')
        .select('name key description triggerKeywords linkedLines')
        .lean();
      return {
        message: 'Available diagnostic trees. Specify a symptom or machine to get the full decision tree.',
        count: allTrees.length,
        trees: allTrees.map(t => ({
          name: t.name,
          key: t.key,
          description: t.description?.slice(0, 200),
          triggers: t.triggerKeywords?.slice(0, 10),
          lines: t.linkedLines?.map(m => m.name) || []
        }))
      };
    }
  }

  if (matchedTrees.length === 0) {
    return { message: `No diagnostic trees found matching "${symptom || treeName || lineName}"`, count: 0 };
  }

  // Return formatted text for top match(es) — limit to 2 to stay within token budget
  const treesToFormat = matchedTrees.slice(0, 2);
  const result = {
    count: matchedTrees.length,
    showing: treesToFormat.length,
    trees: []
  };

  for (const tree of treesToFormat) {
    const formattedText = DiagnosticTree.toFormattedText(tree);
    result.trees.push({
      name: tree.name,
      key: tree.key,
      description: tree.description,
      lines: tree.linkedLines?.map(m => m.name) || [],
      nodeCount: tree.nodes?.length || 0,
      decisionTree: formattedText
    });
  }

  if (matchedTrees.length > 2) {
    result.otherMatches = matchedTrees.slice(2).map(t => t.name);
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────
// DEDICATED HANDLER: get_line_parameters
// ─────────────────────────────────────────────────────────────────────

async function handleGetLineParameters(args) {
  const { lineName, parameterName, groupName, includeHistory } = args;
  const limit = Math.min(args.limit || 20, 50);

  const lines = await resolveLines(lineName);
  if (lines.length === 0) return { error: await noLineMessage(lineName) };

  // The line's settings as they stand now: the standard of the sheet it is on, and what was
  // changed at the line (services/setupSheetService.js)
  const said = await require('./setupSheetService').said(lines[0]._id, { name: parameterName, group: groupName, withHistory: includeHistory === true, limit });
  if (groupName && said.count === 0) {
    return { line: said.line, error: `No settings found under a heading matching "${groupName}"`, availableGroups: said.groups };
  }
  const { groups, ...result } = said;
  return { ...result, ...(said.count === 0 && { availableGroups: groups }) };
}

// ─────────────────────────────────────────────────────────────────────
// view_document_page — Render + vision-analyze a document page in chat
// ─────────────────────────────────────────────────────────────────────

async function handleViewDocumentPage(args) {
  const { documentId, pageNumber, question } = args;

  if (!documentId) return { error: 'documentId is required' };
  if (!pageNumber || pageNumber < 1) return { error: 'pageNumber must be a positive integer' };

  const AssetDocument = require('../models/AssetDocument');
  const pageRenderer = require('./documentProcessing/pageRenderer');
  const visionService = require('./documentProcessing/visionDescriptionService');

  // 1. Load the document
  const doc = await AssetDocument.findById(documentId).lean();
  if (!doc) return { error: `Document not found: ${documentId}` };
  if (!doc.file?.url && !doc.file?.cloudinaryUrl) return { error: 'Document has no file URL' };
  if (doc.file?.mimeType && doc.file.mimeType !== 'application/pdf') {
    return { error: 'Page viewing is only supported for PDF documents' };
  }
  if (doc.totalPages && pageNumber > doc.totalPages) {
    return { error: `Page ${pageNumber} does not exist. Document has ${doc.totalPages} pages.` };
  }

  // 2. Check vision availability
  if (!visionService.isAvailable()) {
    return { error: 'Vision processing is not available. A vision-capable model must be configured.' };
  }

  // 3. Download the PDF
  const fileUrl = doc.file.cloudinaryUrl || doc.file.url;
  let pdfBuffer;
  try {
    pdfBuffer = await require('../utils/fileStorage').readStoredFile(fileUrl);
  } catch (error) {
    logger.error('Failed to download document for page viewing', { documentId, error: error.message });
    return { error: `Failed to download document: ${error.message}` };
  }

  // 4. Render the page to PNG
  let imageBuffer;
  try {
    imageBuffer = await pageRenderer.renderPage(pdfBuffer, pageNumber, 2);
  } catch (error) {
    logger.error('Failed to render page', { documentId, pageNumber, error: error.message });
    return { error: `Failed to render page ${pageNumber}: ${error.message}` };
  }

  // 5. Send to vision LLM
  try {
    const description = await visionService.examinePageForChat(imageBuffer, {
      sourceTitle: doc.title || doc.file?.originalName || 'Unknown',
      pageNumber,
      question: question || null
    });

    return {
      documentId,
      documentTitle: doc.title || doc.file?.originalName,
      pageNumber,
      totalPages: doc.totalPages || null,
      description,
      // Include page-ref link so the LLM can cite it
      pageRef: `[Page ${pageNumber} — ${doc.title || 'Document'}](page-ref:${documentId}:${pageNumber})`
    };
  } catch (error) {
    logger.error('Vision examination failed', { documentId, pageNumber, error: error.message });
    return { error: `Vision analysis failed: ${error.message}` };
  }
}

// ─────────────────────────────────────────────────────────────────────
// Exports
// ─────────────────────────────────────────────────────────────────────

module.exports = {
  handleQueryData,
  handleGetLineContext,
  handleSearchEverything,
  noLineMessage,
  handleGetStatistics,
  handleGetDiagnosticTree,
  handleGetLineParameters,
  handleViewDocumentPage,
  resolveLines,
  resolveToolings,
  handleSearchWorkNotes
};
