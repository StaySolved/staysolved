// services/merlinSchemaMap.js
// Schema Map
// Static registry of every queryable collection with field whitelists,
// permission requirements, fuzzy resolve markers, and soft-delete defaults.
// Used by query_data tool to validate and build safe queries.

// ─────────────────────────────────────────────────────────────────────
// Blocked operators — never allowed in filter values
// ─────────────────────────────────────────────────────────────────────
const BLOCKED_OPERATORS = new Set([
  '$where', '$expr', '$function', '$accumulator',
  '$merge', '$out', '$lookup', '$graphLookup'
]);

// ─────────────────────────────────────────────────────────────────────
// Collection Registry
// ─────────────────────────────────────────────────────────────────────

const COLLECTIONS = {
  issues: {
    model: 'Issue',
    permission: 'VIEW_LINES',
    softDelete: null, // status-managed, no isActive
    queryableFields: {
      // "active" and "open" both mean not fixed yet: open or in progress. People say "open
      // issues" for both; each issue still shows its own status.
      status: {
        type: 'enum',
        values: ['active', 'open', 'in_progress', 'resolved', 'long_term_action'],
        aliases: { active: ['open', 'in_progress'], open: ['open', 'in_progress'] }
      },
      line: { type: 'resolve_line' },
      // A station inside the line's line (an Asset), by name, e.g. "Oven"
      station: { type: 'resolve_station' },
      description: { type: 'keyword' },
      additionalComments: { type: 'keyword' },
      'resolution.rootCause': { type: 'keyword' },
      'resolution.additionalComments': { type: 'keyword' },
      createdAt: { type: 'date' },
      resolvedAt: { type: 'date' },
      'monitoring.isMonitoring': { type: 'boolean' },
      // Work stopped until something comes (partsWait.waits holds each wait's kind, from the
      // plant's kinds of wait, with its start, end, note and when it was expected)
      'partsWait.isWaiting': { type: 'boolean' },
      // Reported during a trial run: the statistics count these apart from the line's
      trial: { type: 'boolean' },
      // A fix marked temporary; still in place while resolution.temporary.madePermanentAt is empty
      'resolution.temporary.isTemporary': { type: 'boolean' },
      isQualityRelated: { type: 'boolean' },
      // What the problem belongs to where a person said it is not the line itself: a station,
      // a tooling, a product, something else in the plant, or a choice of the plant's (the
      // material). Empty: the line. What was running (its run) is never fault.
      'belongsTo.kind': { type: 'enum', values: ['station', 'tooling', 'product', 'asset', 'other'] },
      'belongsTo.name': { type: 'keyword' }
    },
    defaultPopulate: [
      { path: 'line', select: 'name' },
      { path: 'station', select: 'name' },
      { path: 'createdBy', select: 'name' },
      { path: 'resolvedBy', select: 'name' },
      { path: 'activeWorkers.technician', select: 'name' }
    ],
    defaultSelect: 'description additionalComments status line station createdAt resolvedAt resolution activeWorkers monitoring partsWait deferral belongsTo trial isQualityRelated',
    defaultSort: { createdAt: -1 },
    defaultLimit: 10,
    maxLimit: 25,
    formatResult: 'issues'
  },

  lines: {
    model: 'Line',
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      lineName: { type: 'resolve_line_self' }
    },
    defaultPopulate: [],
    // switchedOffAt: the line is retired (off the board, kept in history)
    defaultSelect: 'name deletedAt switchedOffAt',
    defaultSort: { name: 1 },
    defaultLimit: 50,
    maxLimit: 50,
    formatResult: 'lines'
  },

  assets: {
    model: 'Asset',
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      name: { type: 'keyword' },
      criticality: { type: 'enum', values: ['critical', 'high', 'medium', 'low'] },
      purdueLevel: { type: 'number' },
      tags: { type: 'string' }
    },
    defaultPopulate: [
      { path: 'assetType', select: 'name key' },
    ],
    defaultSelect: 'name key role switchedOffAt path assetType away purdueLevel criticality answers notes tags',
    defaultSort: { path: 1 },
    defaultLimit: 20,
    maxLimit: 50,
    formatResult: 'assets'
  },

  tooling: {
    model: 'Tooling',
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      name: { type: 'keyword' },
      associatedLines: { type: 'resolve_line' }
    },
    defaultPopulate: [
      { path: 'associatedLines', select: 'name' },
    ],
    // parents: under a line it is in that line; away: where it is while it is out; switchedOffAt: retired
    defaultSelect: 'name associatedLines parents away switchedOffAt createdAt',
    defaultSort: { name: 1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'tooling'
  },

  products: {
    model: 'Product',
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      productName: { type: 'keyword' },
      associatedToolings: { type: 'resolve_tooling' },
      associatedLines: { type: 'resolve_line' }
    },
    defaultPopulate: [
      { path: 'associatedToolings', select: 'name' },
      { path: 'associatedLines', select: 'name' }
    ],
    defaultSelect: 'productName associatedToolings associatedLines family revision createdAt',
    defaultSort: { productName: 1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'products'
  },

  // What a line is making and made: a run (models/Run.js). products and toolings carry
  // their names as they were. Each issue is stamped with its run (issues.run); what was
  // running is never read as the cause.
  runs: {
    model: 'Run',
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      line: { type: 'resolve_line' },
      state: { type: 'enum', values: ['next', 'open', 'held', 'ended'] },
      number: { type: 'keyword' },
      // A trial run: it puts the open run on hold, and its issues are counted apart
      trial: { type: 'boolean' },
      startedAt: { type: 'date' },
      endedAt: { type: 'date' }
    },
    defaultPopulate: [
      { path: 'line', select: 'name' }
    ],
    defaultSelect: 'line state number products toolings trial startedAt endedAt lots',
    defaultSort: { startedAt: -1 },
    defaultLimit: 10,
    maxLimit: 30,
    formatResult: 'runs'
  },

  changeovers: {
    model: 'ChangeoverExecution',
    permission: 'EXECUTE_SMED',
    softDelete: null,
    queryableFields: {
      lineId: { type: 'resolve_line' },
      // abandoned: started and given up, with a reason (abandonReason); nothing changed on the line
      status: { type: 'enum', values: ['scheduled', 'in_progress', 'completed', 'abandoned'] },
      scheduledStart: { type: 'date' },
      actualCompletion: { type: 'date' }
    },
    defaultPopulate: [
      { path: 'lineId', select: 'name' },
      { path: 'scheduledBy', select: 'name' }
    ],
    defaultSelect: 'changeoverId lineId fromToolings toToolings kind targetMinutes nextRun status scheduledStart actualStart actualCompletion abandonReason',
    defaultSort: { scheduledStart: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'changeovers',
    customHandler: 'changeovers'
  },

  training: {
    model: 'Training',
    permission: 'VIEW_TRAINING',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      category: { type: 'enum', values: ['safety', 'quality', 'operations', 'equipment', 'compliance', 'onboarding', 'other'] },
      isPublished: { type: 'boolean' },
      title: { type: 'keyword' },
      description: { type: 'keyword' }
    },
    defaultPopulate: [],
    defaultSelect: 'title description category estimatedDuration quiz.enabled quiz.passingScore stats isPublished',
    defaultSort: { 'stats.totalAssigned': -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'training'
  },

  training_assignments: {
    model: 'TrainingAssignment',
    permission: 'VIEW_TRAINING',
    softDelete: null,
    queryableFields: {
      status: { type: 'enum', values: ['assigned', 'in_progress', 'completed', 'failed', 'expired', 'waived', 'pending_review'] },
      isMandatory: { type: 'boolean' },
      dueDate: { type: 'date' }
    },
    defaultPopulate: [
      { path: 'training', select: 'title category' },
      { path: 'user', select: 'name' }
    ],
    defaultSelect: 'training user status dueDate isMandatory assignedAt completedAt progress latestAttempt',
    defaultSort: { dueDate: 1 },
    defaultLimit: 15,
    maxLimit: 30,
    formatResult: 'training_assignments',
    customHandler: 'training_compliance'
  },

  // Purchase requests (services/purchaseService.js). Every request, not only a person's own,
  // so whoever buys reads them here; someone who only asks sees theirs on the page
  purchase_requests: {
    model: 'PurchaseRequest',
    permission: 'MANAGE_PURCHASE_REQUESTS',
    softDelete: null,
    queryableFields: {
      state: { type: 'enum', values: ['asked', 'approved', 'refused', 'ordered', 'received', 'cancelled'] },
      kind: { type: 'enum', values: ['items', 'service'] },
      urgency: { type: 'keyword' },
      'items.what': { type: 'keyword' },
      'order.vendor': { type: 'keyword' },
      number: { type: 'keyword' },
      'order.due': { type: 'date' },
      createdAt: { type: 'date' }
    },
    defaultPopulate: [
      { path: 'createdBy', select: 'name' },
      { path: 'for', select: 'name' }
    ],
    defaultSelect: 'number kind items service why urgency for state approval.needed approval.refused order.vendor order.number order.due received.where received.at createdAt',
    defaultSort: { createdAt: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'purchase_requests'
  },

  safety_incidents: {
    model: 'SafetyIncident',
    permission: 'VIEW_SAFETY_INCIDENTS',
    softDelete: null,
    queryableFields: {
      incidentTypes: { type: 'string' },
      status: { type: 'enum', values: ['reported', 'under_investigation', 'action_required', 'monitored', 'closed'] },
      areaDescription: { type: 'keyword' },
      location: { type: 'keyword' },
      dateOccurred: { type: 'date' },
      'investigation.rootCause': { type: 'string' }
    },
    // (a corrective action is an action: what, who owns it, when it is due, where it stands)
    defaultPopulate: [{ path: 'correctiveActions.action', select: 'what owner.name due state' }],
    defaultSelect: 'incidentNumber incidentTypes status dateOccurred areaDescription location description immediateActions investigation.rootCause investigation.findings correctiveActions createdAt',
    defaultSort: { dateOccurred: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'safety_incidents'
  },

  plc_signals: {
    model: 'PLCSignal',
    permission: 'VIEW_PLC_SIGNALS',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      lines: { type: 'resolve_line' },
      group: { type: 'keyword' },
      name: { type: 'keyword' },
      dataType: { type: 'string' }
    },
    defaultPopulate: [
      { path: 'lines', select: 'name' }
    ],
    defaultSelect: 'name group dataType unit currentValue lines monitoring.isEnabled',
    defaultSort: { name: 1 },
    defaultLimit: 20,
    maxLimit: 50,
    formatResult: 'plc_signals',
    customHandler: 'plc_signals'
  },

  pm_tasks: {
    model: null, // PM is a kind of check: read through checkService (custom handler)
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      areaName: { type: 'keyword' },
      status: { type: 'enum', values: ['upcoming', 'overdue', 'in_progress', 'completed'] },
      daysAhead: { type: 'number' }
    },
    defaultPopulate: [],
    defaultSelect: '',
    defaultSort: {},
    defaultLimit: 30,
    maxLimit: 50,
    formatResult: 'pm_tasks',
    customHandler: 'pm_tasks'
  },

  // The plant's people: names, roles and shifts only, never contact details
  people: {
    model: null, // Uses User (custom handler)
    permission: null, // Anyone who can use Merlin may know who works here
    softDelete: null,
    queryableFields: {
      name: { type: 'keyword' },
      role: { type: 'keyword' },
      shift: { type: 'keyword' }
    },
    defaultPopulate: [],
    defaultSelect: '',
    defaultSort: {},
    defaultLimit: 200,
    maxLimit: 200,
    formatResult: 'people',
    customHandler: 'people'
  },

  quality_holds: {
    model: null, // Uses Issue statics (custom handler)
    permission: 'VIEW_QUALITY_DASHBOARD',
    softDelete: null,
    queryableFields: {
      view: { type: 'enum', values: ['summary', 'needs_followup', 'not_on_hold', 'pending_disposition', 'to_check_again'] },
      lineName: { type: 'resolve_line_name' }
    },
    defaultPopulate: [],
    defaultSelect: '',
    defaultSort: {},
    defaultLimit: 10,
    maxLimit: 15,
    formatResult: 'quality_holds',
    customHandler: 'quality_holds'
  },

  sixs_areas: {
    model: null, // A 6S audit is a kind of check: read through checkService (custom handler)
    permission: 'VIEW_LINES',
    softDelete: { field: 'active', activeValue: true },
    queryableFields: {
      name: { type: 'keyword' },
      lastAuditDate: { type: 'date' }
    },
    defaultPopulate: [],
    defaultSelect: 'name description targetScore auditFrequency lastAuditDate',
    defaultSort: { name: 1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'sixs_areas',
    customHandler: 'sixs_audits'
  },

  setup_sheets: {
    model: 'SetupSheet',
    permission: 'VIEW_PARAMETERS',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      line: { type: 'resolve_line' },
      tooling: { type: 'resolve_tooling' }
    },
    defaultPopulate: [
      { path: 'line', select: 'name' },
      { path: 'tooling', select: 'name' }
    ],
    defaultSelect: 'line tooling product answers deviations updatedAt',
    defaultSort: { updatedAt: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'setup_sheets',
    customHandler: 'setup_sheets'
  },

  kaizens: {
    model: 'Kaizen',
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      status: { type: 'enum', values: ['pending', 'approved', 'in_progress', 'rejected'] },
      impactArea: { type: 'string' },
      priorityLevel: { type: 'enum', values: ['high', 'medium', 'low'] },
      title: { type: 'keyword' },
      description: { type: 'keyword' }
    },
    defaultPopulate: [
      { path: 'submittedBy', select: 'name' }
    ],
    // (saved: what it saved once it was done, in words, with an amount and its unit)
    defaultSelect: 'title description impactArea expectedOutcome priorityLevel votes totalScore status submittedBy createdAt saved.what saved.amount saved.unit',
    defaultSort: { totalScore: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'kaizens'
  },

  documents: {
    model: 'AssetDocument',
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      title: { type: 'keyword' },
      category: { type: 'enum', values: ['manual', 'specification', 'troubleshooting', 'maintenance', 'safety', 'training', 'sop', 'pfmea', 'layout', 'policy', 'work_instruction', 'reference', 'other'] },
      processingStatus: { type: 'enum', values: ['pending', 'processing', 'completed', 'failed'] },
      scope: { type: 'enum', values: ['asset', 'knowledge'] },
      contentType: { type: 'enum', values: ['file', 'authored'] },
      tags: { type: 'keyword' },
      'file.originalName': { type: 'keyword' },
      description: { type: 'keyword' },
      createdAt: { type: 'date' }
    },
    defaultPopulate: [
      { path: 'assets', select: 'name' },
      { path: 'uploadedBy', select: 'name' }
    ],
    defaultSelect: 'title description category processingStatus scope contentType chunkCount totalPages tags file.originalName assets uploadedBy classification createdAt',
    defaultSort: { createdAt: -1 },
    defaultLimit: 10,
    maxLimit: 20,
    formatResult: 'documents',
    extraFilters: { isLatestVersion: { $ne: false } }
  },

  help_articles: {
    model: 'HelpArticle',
    permission: 'VIEW_LINES',
    softDelete: null,
    queryableFields: {
      articleType: { type: 'enum', values: ['guide', 'troubleshooting', 'sop', 'maintenance', 'reference'] },
      category: { type: 'string' },
      title: { type: 'keyword' },
      tags: { type: 'string' }
    },
    defaultPopulate: [],
    defaultSelect: 'title slug context articleType category steps overview tags',
    defaultSort: { updatedAt: -1 },
    defaultLimit: 5,
    maxLimit: 10,
    formatResult: 'help_articles',
    extraFilters: { isPublished: true }
  },

  problems: {
    model: 'Problem',
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      problemName: { type: 'keyword' },
      isQualityRelated: { type: 'boolean' }
    },
    defaultPopulate: [
      { path: 'addedBy', select: 'name' }
    ],
    defaultSelect: 'problemName isQualityRelated addedBy createdAt',
    defaultSort: { problemName: 1 },
    defaultLimit: 50,
    maxLimit: 100,
    formatResult: 'problems'
  },

  // One of the plant's lists (config/lists.js): its entries, each with a key and a name
  root_causes: {
    model: 'ListEntry',
    where: { list: 'root_causes' },
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      name: { type: 'keyword' },
      key: { type: 'keyword' },
      description: { type: 'keyword' }
    },
    defaultPopulate: [],
    defaultSelect: 'key name description order',
    defaultSort: { order: 1 },
    defaultLimit: 50,
    maxLimit: 100,
    formatResult: 'root_causes'
  },

  // One of the plant's lists (config/lists.js): its entries, each with a key and a name
  actions_taken: {
    model: 'ListEntry',
    where: { list: 'actions_taken' },
    permission: 'VIEW_LINES',
    softDelete: { field: 'deletedAt', activeValue: null },
    queryableFields: {
      name: { type: 'keyword' },
      key: { type: 'keyword' },
      description: { type: 'keyword' }
    },
    defaultPopulate: [],
    defaultSelect: 'key name description order',
    defaultSort: { order: 1 },
    defaultLimit: 50,
    maxLimit: 100,
    formatResult: 'actions_taken'
  },

  checklist_templates: {
    model: null, // A changeover's checklist is a kind of check: read through checkService (custom handler)
    permission: 'VIEW_CHECKS',
    queryableFields: {
      templateName: { type: 'keyword' }
    },
    defaultLimit: 5,
    maxLimit: 10,
    formatResult: 'checklist_templates',
    customHandler: 'checklist_templates'
  }
};

// ─────────────────────────────────────────────────────────────────────
// Schema Prompt Generator
// ─────────────────────────────────────────────────────────────────────

/**
 * Generate a concise schema description for Merlin's system prompt.
 * Only includes collections the user has permission to access.
 * ~600 tokens output.
 */
function generateSchemaPrompt(userPermissions) {
  const lines = ['AVAILABLE COLLECTIONS for query_data:'];

  for (const [name, schema] of Object.entries(COLLECTIONS)) {
    // Permission check
    if (!userPermissions.includes(schema.permission) && !userPermissions.includes('SUPER_ADMIN')) {
      continue;
    }

    const fields = Object.entries(schema.queryableFields).map(([field, spec]) => {
      if (spec.type === 'enum') return `${field} (${spec.values.join('|')})`;
      if (spec.type === 'resolve_line' || spec.type === 'resolve_line_self') return `${field} (machine name, fuzzy)`;
      if (spec.type === 'resolve_tooling') return `${field} (tooling name, fuzzy)`;
      if (spec.type === 'date') return `${field} (ISO date)`;
      return `${field} (${spec.type})`;
    });

    const custom = schema.customHandler ? ' [custom]' : '';
    lines.push(`  ${name}${custom}: ${fields.join(', ')}`);
  }

  lines.push('');
  lines.push('Use query_data(collection, filters, keyword, sort, limit) for any of these.');
  lines.push('Filters: { fieldName: value } or { fieldName: { "$gte": value } } for dates/ranges.');
  lines.push('Keyword: free text search across text fields in that collection.');

  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────
// Validation Helpers
// ─────────────────────────────────────────────────────────────────────

/**
 * Check if a collection exists in the registry.
 */
function hasCollection(name) {
  return name in COLLECTIONS;
}

/**
 * Get collection schema. Returns null if not found.
 */
function getCollection(name) {
  return COLLECTIONS[name] || null;
}

/**
 * List all collection names.
 */
function listCollections() {
  return Object.keys(COLLECTIONS);
}

/**
 * Validate and sanitize filter values. Rejects blocked operators.
 * Returns sanitized filter or throws.
 */
function sanitizeFilters(filters, schema) {
  if (!filters || typeof filters !== 'object') return {};

  const sanitized = {};

  for (const [key, value] of Object.entries(filters)) {
    // Check for blocked operators in keys
    if (key.startsWith('$')) {
      if (BLOCKED_OPERATORS.has(key)) {
        throw new Error(`Operator ${key} is not allowed`);
      }
      // Allow $or, $and, etc. but validate their contents
      if (Array.isArray(value)) {
        sanitized[key] = value.map(v => sanitizeFilters(v, schema));
      } else {
        sanitized[key] = value;
      }
      continue;
    }

    // Validate field is queryable
    const fieldSpec = schema.queryableFields[key];
    if (!fieldSpec) {
      // Skip silently — don't expose internal field names in errors
      continue;
    }

    // Sanitize nested operator values (e.g. { "$gte": "2024-01-01" })
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const sanitizedValue = {};
      for (const [op, val] of Object.entries(value)) {
        if (BLOCKED_OPERATORS.has(op)) {
          throw new Error(`Operator ${op} is not allowed`);
        }
        sanitizedValue[op] = val;
      }
      sanitized[key] = sanitizedValue;
    } else if (fieldSpec.aliases?.[value]) {
      // A name for several values, e.g. issue status "active"
      sanitized[key] = { $in: fieldSpec.aliases[value] };
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

// Collections that belong to a module, as each module declares them (modules/index.js).
// Merlin can't read them while the module is off; collections not listed are part of the core.
const { COLLECTION_MODULES } = require('../modules');

module.exports = {
  COLLECTIONS,
  COLLECTION_MODULES,
  BLOCKED_OPERATORS,
  generateSchemaPrompt,
  hasCollection,
  getCollection,
  listCollections,
  sanitizeFilters
};
