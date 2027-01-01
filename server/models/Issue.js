//server/models/Issue.js - ENHANCED WITH WORKER SESSIONS, WORK NOTES, MONITORING, MULTI-CAUSE RESOLUTION

const mongoose = require('mongoose');
const { AnswerSchema } = require('./schemas/field');
const softDelete = require('./plugins/softDeletePlugin');
const { MAX_ATTACHMENT_SIZE } = require('../constants/fileLimits');
const { ISSUE_STATUS, BELONGS_TO } = require('../constants/statusEnums');
const { holdsPermission } = require('../config/permissions');

const IssueSchema = new mongoose.Schema({
  // The problem reported, by id: what analytics, "seen before" and renames go by. The
  // description below is its name, kept for display and search (services/issueRefs.js)
  problem: { type: mongoose.Schema.Types.ObjectId, ref: 'Problem' },
  // The kind of call this is, as it was when it was sent (models/CallKind.js): a problem,
  // or one of the plant's other kinds. A call that is not a problem names no problem, and
  // its description is the kind's name.
  kind: {
    id: { type: mongoose.Schema.Types.ObjectId, ref: 'CallKind' },
    name: { type: String },
    names: { type: Map, of: String, default: undefined },
    icon: { type: String },
    asksFix: { type: Boolean },
    countedOnly: { type: Boolean },
    forQuality: { type: Boolean }
  },
  // A problem that was not in the plant's list when it was reported ("something else"): the
  // person's own words, or none where a photo says it. It names no problem until whoever
  // keeps the list makes it one (routes/problemManagement.js); `namedAt` says that happened.
  unlisted: {
    words: { type: String, trim: true, maxlength: 300 },
    at: { type: Date },
    namedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    namedAt: { type: Date }
  },
  // What the person said the line is doing: stopped, or running but badly. Asked, never
  // required, and it can be said again as it changes. It sets the order of the lines on
  // the board. No page adds up the time a line was said to be stopped, and nothing calls
  // it downtime: nobody measured it.
  lineState: { type: String, enum: ['stopped', 'running_badly', null], default: null },
  // The keys of the reports that made it or added to it (utils/clientKey.js): a report a
  // tablet held and sent twice counts once
  clientKeys: { type: [String], default: undefined, index: true },
  // "Seen, coming": who has seen the call and said so, before anyone starts on it
  seen: [{
    _id: false,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String },
    at: { type: Date, default: Date.now }
  }],
  // "I'm off it" with nobody left on it: the call went back to waiting then. Work had
  // started once, so the time it first started (inProgressAt) is kept.
  backToWaitingAt: { type: Date },
  // Said on the report, and changed after by the person who sent it or by whoever may change
  // reports: it sets the order of the calls on a line. Never read as time lost.
  urgent: { type: Boolean, default: false },
  // Who the call asks for, where it asks: one of the plant's trades, or a person, each
  // named as it was then. Nobody is told by this alone; who is told is the plant's rules.
  asksFor: {
    trade: {
      item: { type: mongoose.Schema.Types.ObjectId, ref: 'Trade' },
      name: { type: String },
      names: { type: Map, of: String, default: undefined }
    },
    person: {
      item: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String }
    }
  },
  // False for a call that is not a problem. Everything that counts problems, their causes
  // and their fixes leaves those out (isProblem: { $ne: false }), as it does a trial run's.
  isProblem: { type: Boolean, default: true },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  // The shift it was reported in and the date that shift started, fixed when reported
  //: changing the plant's shifts later doesn't move old issues. The
  // key is the shift's own (it never changes); the name is what the shift was called then,
  // so a shift the plant has since removed can still be named.
  shiftKey: { type: String },
  shiftName: { type: String },
  shiftDate: { type: String },
  // The crew the plant's patterns say was on (services/crewService.js), with its name as it
  // was. It is the calendar's answer: it does not know who was covering from another crew.
  // None where no crew, or more than one, was on that shift.
  crew: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Crew' },
    name: { type: String },
    names: { type: Map, of: String, default: undefined }
  },
  
  // EXISTING: Additional comments field (optional - backward compatible)
  additionalComments: { 
    type: String, 
    trim: true, 
    maxlength: 1000,
    default: '' 
  },
  
  // What the report answered to the plant's own fields on the report form (services/formService.js)
  answers: { type: [AnswerSchema], default: [] },

  // EXISTING: Image attachments (optional - backward compatible)
  attachments: [{
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    url: { type: String, required: true },
    cloudinaryId: { type: String, required: true },
    mimetype: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  }],

  // Enhanced worker tracking - simplified to working/not working
  activeWorkers: [{
    technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    workStatus: {
      type: String,
      enum: ['working'],
      default: 'working'
    },
    startedAt: { type: Date, default: Date.now },
    lastStatusChange: { type: Date, default: Date.now }
  }],
  
  // EXISTING FIELDS (unchanged for backward compatibility)
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now },
  status: { type: String, enum: ISSUE_STATUS.values, default: ISSUE_STATUS.OPEN },
  inProgressBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  inProgressAt: { type: Date },
  resolvedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  resolvedAt: { type: Date },
  line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line' },

  // What the problem belongs to, where a person said it is not the line itself: one of the
  // line's stations, a tooling, a product, another thing in the plant's tree, or a choice of
  // the plant's that is not a thing (services/belongsToService.js). Asked when it is resolved
  // or deferred, never when it is reported, and kept with its name as it was. Empty: it
  // belongs to its line. (An issue used to carry the toolings that were in the line when it
  // was reported: that is on its run, and was never fault.)
  belongsTo: {
    kind: { type: String, enum: [...BELONGS_TO.values, null], default: null },
    item: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, trim: true, maxlength: 100, default: '' },
    names: { type: Map, of: String, default: undefined }
  },
  // The run that was open on the line when this was reported (models/Run.js): what the line
  // was making. It is never read as a cause.
  run: { type: mongoose.Schema.Types.ObjectId, ref: 'Run', default: null },
  // Reported during a trial run: counted apart from the line's issues (issueAnalyticsService).
  // Kept in step with the run by services/runService.js.
  trial: { type: Boolean, default: false },
  // Optional station: an Asset directly under the line's Line asset (services/stationService.js)
  station: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
  resolution: {
    // NOTE: rootCause and actionsTaken are validated dynamically against RootCause and ActionTaken collections
    // See validationRules.js - validateDynamicRootCause() and validateDynamicActionsTaken()
    rootCause: {
      type: String,
      trim: true,
      // A problem is closed with its cause; a call of a kind that asks for no fix is not
      required: function() {
        return this.status === 'resolved' && this.isProblem !== false;
      }
    },
    actionsTaken: [{
      type: String,
      trim: true
    }],
    additionalComments: {
      type: String,
      maxlength: 500,
      trim: true
    },
    // What the fix answered to the plant's own fields on the resolve form (services/formService.js)
    answers: { type: [AnswerSchema], default: undefined },
    // Resolution attachments - images uploaded when resolving an issue
    resolutionAttachments: [{
      filename: { type: String, required: true },
      originalName: { type: String, required: true },
      url: { type: String, required: true },
      cloudinaryId: { type: String, required: true },
      mimetype: { type: String, required: true },
      size: { type: Number, required: true },
      uploadedAt: { type: Date, default: Date.now },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
    }],
    // A fix that was recorded wrong can be corrected (correctFix below). Each entry is the
    // fix as it stood BEFORE one correction, oldest first, with who corrected it, when and
    // why, so nothing is quietly rewritten. resolvedAt and resolvedBy never change.
    corrections: [{
      _id: false,
      rootCause: { type: String, trim: true },
      actionsTaken: [{ type: String, trim: true }],
      additionalComments: { type: String, trim: true },
      correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      correctedAt: { type: Date, default: Date.now },
      reason: { type: String, trim: true, maxlength: 200, required: true }
    }],
    // A fix the technician says is temporary (a zip tie that gets the line running at
    // 3 a.m.). It shows on the board, the Shift Report and the line's history until someone
    // marks it made permanent, so the next shifts know it is still there.
    temporary: {
      isTemporary: { type: Boolean, default: false },
      // What the proper fix needs, in the technician's words
      needs: { type: String, trim: true, maxlength: 200 },
      madePermanentAt: { type: Date, default: null },
      madePermanentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      // The later fix of the same problem that made it permanent, when that is how it ended
      madePermanentByIssue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue', default: null }
    }
  },
  
  // EXISTING: Simple edit tracking (optional - backward compatible)
  lastEditedBy: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User',
    default: null 
  },
  lastEditedAt: { 
    type: Date,
    default: null 
  },
  editCount: {
    type: Number,
    default: 0
  },

  // LONG-TERM ACTION: Deferral tracking
  // Set aside for a long-term action: why, by whom and when, and the action that says what
  // is to be done, whose it is and by when (models/Action.js: the planned action and its date
  // are stored there, once). Earlier times it was set aside are in `history`.
  deferral: {
    // One of the plant's reasons (an entry of the list "long_term_reasons"), and its label as it read
    reason: { type: mongoose.Schema.Types.ObjectId, ref: 'ListEntry' },
    reasonLabel: { type: String, trim: true, maxlength: 100 },
    action: { type: mongoose.Schema.Types.ObjectId, ref: 'Action' },
    deferredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    deferredAt: { type: Date },
    history: [{
      reason: { type: mongoose.Schema.Types.ObjectId, ref: 'ListEntry' },
      reasonLabel: String,
      action: { type: mongoose.Schema.Types.ObjectId, ref: 'Action' },
      deferredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      deferredAt: Date,
      resumedAt: Date,
      resumedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }]
  },

  // QUALITY HOLD: Track quality-related issues and product containment
  // A quality problem, as reported. Its hold is a record of its own (models/Hold.js),
  // carried on an answer as `qualityHold` (the virtual below; services/holdService.js)
  isQualityRelated: { type: Boolean, default: false },

  // ==================== WORK NOTES / ACTIVITY LOG ====================
  // Timestamped notes added by technicians during troubleshooting.
  // System auto-generates notes for status changes, worker joins/detaches.
  workNotes: [{
    text: { type: String, required: true, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
    photo: {
      filename: String,
      originalName: String,
      url: String,
      cloudinaryId: String,
      mimetype: String,
      size: Number
    },
    isSystemGenerated: { type: Boolean, default: false },
    // An automatic note's message and values: screens build the sentence
    // in the reader's language from these; text keeps the English for older readers and search
    messageKey: { type: String },
    params: { type: mongoose.Schema.Types.Mixed },
    eventType: {
      type: String,
      enum: ['status_change', 'deferred', 'resumed', 'resolved', 'monitoring_started', 'monitoring_confirmed', 'monitoring_ineffective', 'manual', 'recurrence', 'fix_corrected', 'made_permanent', 'waiting_parts', 'parts_arrived', 'handed_on', 'named', 'seen', 'moved', 'diagnosis'],
      default: 'manual'
    }
  }],

  // ==================== RECURRENCE TRACKING ====================
  // When a duplicate issue is reported on the same line+description(+tooling/products),
  // instead of blocking, a recurrence entry is logged here.
  recurrences: [{
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reportedAt: { type: Date, default: Date.now },
    notes: { type: String, required: true, trim: true, maxlength: 1000 },
    attachments: [{
      filename: { type: String, required: true },
      originalName: { type: String, required: true },
      url: { type: String, required: true },
      cloudinaryId: { type: String, required: true },
      mimetype: { type: String, required: true },
      size: { type: Number, required: true },
      uploadedAt: { type: Date, default: Date.now }
    }],
    // What this report answered to the plant's own fields on the report form
    answers: { type: [AnswerSchema], default: undefined }
  }],

  // ==================== RAG VECTOR EMBEDDING ====================
  // Its embedding for similar-issue search lives in models/IssueEmbedding.js

  // ==================== AI ANALYSIS ====================
  // Auto-generated on issue creation and re-analyzed on every context change
  // (work notes, edits, monitoring, deferral, etc.). Visible to all users.
  aiAnalysis: {
    suggestedRootCauses: [{
      key: String,
      label: String,
      confidence: Number
    }],
    suggestedActions: [{
      key: String,
      label: String,
      confidence: Number
    }],
    summary: { type: String, trim: true, maxlength: 500 },
    patternAlert: {
      isRecurring: { type: Boolean, default: false },
      rootCause: String,
      count: Number,
      timeframe: String
    },
    analyzedAt: Date,
    changeType: String  // 'created', 'work_note', 'edited', 'monitoring', etc.
  },

  // ==================== MONITORING SUB-STATE ====================
  // Sub-state on in_progress: tech applied a fix and is waiting to confirm.
  // Does NOT add a new status enum — issue.status stays 'in_progress'.
  // Waiting for parts: a state of an issue someone is working on (like monitoring), not a
  // status of its own, so nothing that reads statuses changes. It can happen more than once
  // on an issue; each wait keeps its start and end, so the charts can say how much of the
  // time to fix was waiting. Only "parts" for now; kind is there so
  // other waits (a contractor, an approval) can be added.
  // Diagnostic trees walked on this call (services/diagnosisService.js): what was asked and
  // what was answered, as the tree said it then, and where the walk ended
  diagnoses: [{
    tree: { type: mongoose.Schema.Types.ObjectId, ref: 'DiagnosticTree' },
    treeName: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, trim: true },
    startedAt: { type: Date },
    endedAt: { type: Date },
    steps: [{
      _id: false,
      nodeId: { type: String },
      nodeType: { type: String },
      label: { type: String },
      answer: { type: String },
      at: { type: Date }
    }],
    // The last step, once the walk is finished: often a root cause or an action
    outcome: { nodeType: { type: String }, label: { type: String } }
  }],
  partsWait: {
    isWaiting: { type: Boolean, default: false },
    waits: [{
      _id: false,
      // What it waits for: an entry of the plant's list of kinds of wait (config/lists.js)
      kind: { type: String, default: 'parts' },
      note: { type: String, trim: true, maxlength: 200 },
      // When the person expects it to end, where they said
      expectedAt: { type: Date, default: null },
      startedAt: { type: Date, required: true },
      startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      endedAt: { type: Date, default: null },
      endedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
    }]
  },

  monitoring: {
    isMonitoring: { type: Boolean, default: false },
    fixApplied: { type: String, trim: true, maxlength: 500 },
    appliedAt: { type: Date },
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    expectedConfirmationTime: { type: Date },
    fixPhotos: [{
      filename: String,
      originalName: String,
      url: String,
      cloudinaryId: String,
      mimetype: String,
      size: Number,
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }]
  }
}, {
  // Two people acting on one issue at once: the second save is refused (409) instead of
  // quietly undoing the first
  optimisticConcurrency: true
});

// EXISTING INDEXES (unchanged)
IssueSchema.index({ status: 1, createdAt: 1, line: 1 });
IssueSchema.index({ createdBy: 1, createdAt: -1 }); // For edit permissions and a person's own reports
IssueSchema.index({ 'recurrences.reportedBy': 1, 'recurrences.reportedAt': -1 }, { sparse: true }); // a person's reports added to an open issue
IssueSchema.index({ station: 1 }, { sparse: true }); // For grouping issues by station
IssueSchema.index({ run: 1 }, { sparse: true });
IssueSchema.index({ lastEditedAt: 1 }); // For edit tracking

// NEW INDEXES (for enhanced functionality)
IssueSchema.index({ 'activeWorkers.technician': 1 }); // For worker queries

// QUALITY HOLD INDEXES
IssueSchema.index({ isQualityRelated: 1, status: 1 });
// An issue's hold, read with it where a query asks (holdService.ON_ISSUE)
IssueSchema.virtual('qualityHold', { ref: 'Hold', localField: '_id', foreignField: 'issue', justOne: true });

// WORK NOTES & MONITORING INDEXES
IssueSchema.index({ 'workNotes.createdAt': -1 }); // For chronological timeline queries
IssueSchema.index({ 'monitoring.isMonitoring': 1, status: 1 }); // For monitoring filter
IssueSchema.index({ 'monitoring.expectedConfirmationTime': 1 }); // For overdue monitoring queries
// Issues waiting for parts right now (few)
IssueSchema.index({ 'partsWait.isWaiting': 1 }, { partialFilterExpression: { 'partsWait.isWaiting': true } });

// Recurrence / duplicate check: line + description + tooling + status
IssueSchema.index({ line: 1, description: 1, status: 1 });
IssueSchema.index({ problem: 1, line: 1 });

// Products by id next to their names: whenever the names on a quality
// hold or its dispositions change, the ids follow. Inserts that skip hooks (the simulator)
// set them themselves; services/issueRefs.js fills in older issues.
IssueSchema.pre('save', function stampShift() {
  if (!this.isNew || this.shiftDate) return;
  const { key, name, date } = require('../config/timezone.config').shiftAt(this.createdAt || new Date());
  this.shiftKey = key || undefined;
  this.shiftName = name || undefined;
  this.shiftDate = date;
});

IssueSchema.pre('save', async function stampCrew() {
  if (!this.isNew || this.crew?.item) return;
  const crew = await require('../services/crewService').stampFor(this.createdAt || new Date());
  if (crew) this.crew = crew;
});

// Time ranges: a line's history and the shift report (line and
// date), analytics and user stats (date), and fixes over a period (resolved, by date)
IssueSchema.index({ line: 1, createdAt: -1 });
IssueSchema.index({ createdAt: 1 });
IssueSchema.index({ shiftDate: 1, shiftKey: 1 });
IssueSchema.index({ status: 1, resolvedAt: -1 });
// Temporary fixes still in place (few, and asked for by every board refresh)
IssueSchema.index({ 'resolution.temporary.isTemporary': 1, line: 1 }, { partialFilterExpression: { 'resolution.temporary.isTemporary': true } });

/**
 * Whether a person may change or remove this report: their own while it is not resolved
 * (CANCEL_OWN_REPORTS), or anyone's (EDIT_REPORTS).
 * @param {{ id: string, permissions: string[] }} user
 */
IssueSchema.methods.canUserEdit = function(user) {
  if (!user) return false;
  if (holdsPermission(user.permissions, 'EDIT_REPORTS')) return true;
  return this.createdBy.toString() === user.id && this.status !== 'resolved' && holdsPermission(user.permissions, 'CANCEL_OWN_REPORTS');
};

// EXISTING: Method to safely update issue with edit tracking
IssueSchema.methods.updateWithTracking = function(updateData, userId) {
  const hasChanges = this.description !== updateData.description || 
                    this.additionalComments !== (updateData.additionalComments || '');
  
  if (hasChanges) {
    this.lastEditedBy = userId;
    this.lastEditedAt = new Date();
    this.editCount = (this.editCount || 0) + 1;
  }
  
  // Update fields
  if (updateData.description !== undefined) {
    this.description = updateData.description;
  }
  if (updateData.additionalComments !== undefined) {
    this.additionalComments = updateData.additionalComments;
  }
  
  return this;
};

// EXISTING: Method to add attachment
IssueSchema.methods.addAttachment = function(fileData, userId) {
  this.attachments.push({
    filename: fileData.filename,
    originalName: fileData.originalname,
    url: fileData.path, // Cloudinary returns URL in path field
    cloudinaryId: fileData.filename, // Store for deletion
    mimetype: fileData.mimetype,
    size: fileData.size,
    uploadedBy: userId
  });
  return this;
};

// NEW: Method to add resolution attachment
IssueSchema.methods.addResolutionAttachment = function(fileData, userId) {
  if (!this.resolution.resolutionAttachments) {
    this.resolution.resolutionAttachments = [];
  }
  this.resolution.resolutionAttachments.push({
    filename: fileData.filename,
    originalName: fileData.originalname,
    url: fileData.path, // Cloudinary returns URL in path field
    cloudinaryId: fileData.filename, // Store for deletion
    mimetype: fileData.mimetype,
    size: fileData.size,
    uploadedBy: userId
  });
  return this;
};

// NEW: Method to remove resolution attachment
IssueSchema.methods.removeResolutionAttachment = function(filename) {
  if (this.resolution.resolutionAttachments) {
    this.resolution.resolutionAttachments = this.resolution.resolutionAttachments.filter(
      att => att.filename !== filename
    );
  }
  return this;
};

// Check if user has contributed work notes to this issue
IssueSchema.methods.hasUserContributed = function(userId) {
  return this.workNotes?.some(note =>
    note.createdBy && note.createdBy.toString() === userId.toString() && !note.isSystemGenerated
  ) || false;
};

// Resolved, an issue closes the actions it was set aside with (services/actionService.js)
IssueSchema.pre('save', function() {
  this.$locals.resolvedNow = this.isModified('status') && this.status === 'resolved';
  // (not a call that was closed as it was sent: nobody worked on it)
  this.$locals.startedNow = this.isModified('status') && this.status === 'in_progress';
  this.$locals.fixedNow = this.$locals.resolvedNow && !this.isNew && this.isProblem !== false;
  // A call just reported joins an open problem-solving record of its problem, or opens a closed one again
  this.$locals.reportedNow = this.isNew;
});
IssueSchema.post('save', async function(doc) {
  if (doc.$locals.resolvedNow) await require('../services/actionService').issueResolved(doc);
  if (doc.$locals.reportedNow) await require('../services/problemCaseService').callReported(doc);
  // The checks the plant asks for before work starts on a call, and after a fix
  const event = doc.$locals.startedNow ? 'before_work' : doc.$locals.fixedNow ? 'after_fix' : null;
  if (event) {
    const who = event === 'before_work' ? [...(doc.inProgressBy || [])].pop() : [...(doc.resolvedBy || [])].pop();
    await require('../services/checkService').onEvent(event, { line: doc.line, issue: doc._id, says: doc.description, by: who });
  }
});

// ==================== LONG-TERM ACTION METHODS ====================

/** The deferral that stands goes into the history (it was resumed, reopened or set aside anew) */
IssueSchema.methods.archiveDeferral = function(userId) {
  const history = this.deferral?.history || [];
  if (this.deferral?.deferredAt) {
    history.push({
      reason: this.deferral.reason,
      reasonLabel: this.deferral.reasonLabel,
      action: this.deferral.action,
      deferredBy: this.deferral.deferredBy,
      deferredAt: this.deferral.deferredAt,
      resumedAt: new Date(),
      resumedBy: userId
    });
  }
  this.deferral = { history };
};

// Defer issue to long-term action status: { reason, reasonLabel, action }
IssueSchema.methods.deferIssue = function(deferralData, userId) {
  // Can only defer from in_progress status
  if (this.status !== 'in_progress') {
    throw new Error('Can only defer issues that are in progress');
  }
  this.archiveDeferral(userId);
  this.deferral = {
    reason: deferralData.reason,
    reasonLabel: deferralData.reasonLabel,
    action: deferralData.action,
    deferredBy: userId,
    deferredAt: new Date(),
    history: this.deferral.history
  };
  this.activeWorkers = [];
  this.status = 'long_term_action';
  return this;
};

// Resume work on a deferred issue
IssueSchema.methods.resumeIssue = function(userId) {
  if (this.status !== 'long_term_action') {
    throw new Error('Can only resume issues that are in long-term action status');
  }
  this.archiveDeferral(userId);
  this.status = 'in_progress';
  if (!this.inProgressBy.includes(userId)) {
    this.inProgressBy.push(userId);
  }
  this.inProgressAt = new Date();
  return this;
};

// Reopen a deferred issue back to open status (without assigning worker)
IssueSchema.methods.reopenDeferredIssue = function(userId) {
  if (this.status !== 'long_term_action') {
    throw new Error('Can only reopen issues that are in long-term action status');
  }
  this.archiveDeferral(userId);
  this.status = 'open';
  return this;
};

// Check if user can defer this issue
IssueSchema.methods.canUserDefer = function(userId, userPermissions = []) {
  // Must be in progress
  if (this.status !== 'in_progress') return false;

  // The person worked on it (a note of theirs is on it), or may act on other people's reports
  const hasContributed = this.hasUserContributed(userId);
  const hasManagePermission = holdsPermission(userPermissions, 'EDIT_REPORTS');

  return hasContributed || hasManagePermission;
};

// ==================== END LONG-TERM ACTION METHODS ====================

// ==================== WORK NOTES METHODS ====================

// Add a work note (manual or system-generated)
IssueSchema.methods.addWorkNote = function(text, userId, { photo = null, isSystemGenerated = false, eventType = 'manual', messageKey, params } = {}) {
  const note = {
    text,
    createdBy: userId,
    isSystemGenerated,
    eventType,
    createdAt: new Date()
  };
  if (messageKey) {
    note.messageKey = messageKey;
    note.params = params || {};
  }

  if (photo) {
    note.photo = {
      filename: photo.filename,
      originalName: photo.originalname,
      url: photo.path,
      cloudinaryId: photo.filename,
      mimetype: photo.mimetype,
      size: photo.size
    };
  }

  if (!this.workNotes) this.workNotes = [];
  this.workNotes.push(note);
  return this;
};

// Auto-generate system note when status changes
IssueSchema.methods.addStatusChangeNote = function(previousStatus, newStatus, userId) {
  const labels = { open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', long_term_action: 'Long-Term Action' };
  const text = `Status changed from ${labels[previousStatus] || previousStatus} to ${labels[newStatus] || newStatus}`;
  return this.addWorkNote(text, userId, {
    isSystemGenerated: true, eventType: 'status_change',
    messageKey: 'statusChangedFrom', params: { from: previousStatus, to: newStatus }
  });
};


// ==================== END WORK NOTES METHODS ====================

// ==================== MONITORING METHODS ====================

// Start monitoring mode — tech applied a fix and is waiting to confirm
IssueSchema.methods.startMonitoring = function(fixApplied, userId, expectedMinutes = 30, fixPhotos = []) {
  if (this.status !== 'in_progress') {
    throw new Error('Can only start monitoring from in_progress status');
  }

  this.monitoring = {
    isMonitoring: true,
    fixApplied,
    appliedBy: userId,
    appliedAt: new Date(),
    expectedConfirmationTime: new Date(Date.now() + expectedMinutes * 60 * 1000),
    fixPhotos: fixPhotos.map(photo => ({
      filename: photo.filename,
      originalName: photo.originalname,
      url: photo.path,
      cloudinaryId: photo.filename,
      mimetype: photo.mimetype,
      size: photo.size,
      uploadedBy: userId
    }))
  };

  // Status stays in_progress, workers stay assigned
  this.addWorkNote(`Fix applied, monitoring: ${fixApplied}`, userId, { isSystemGenerated: true, eventType: 'monitoring_started', messageKey: 'monitoringStarted', params: { fix: fixApplied } });
  return this;
};

// Confirm monitoring — fix worked
IssueSchema.methods.confirmMonitoring = function(userId) {
  if (!this.monitoring?.isMonitoring) {
    throw new Error('Issue is not in monitoring mode');
  }
  this.monitoring.isMonitoring = false;
  this.addWorkNote('Monitoring confirmed — fix was effective', userId, { isSystemGenerated: true, eventType: 'monitoring_confirmed', messageKey: 'monitoringConfirmed' });
  return this;
};

// Mark monitoring as ineffective — return to active work
IssueSchema.methods.markMonitoringIneffective = function(reason, userId) {
  if (!this.monitoring?.isMonitoring) {
    throw new Error('Issue is not in monitoring mode');
  }
  this.monitoring.isMonitoring = false;
  this.addWorkNote(`Fix was ineffective: ${reason}`, userId, { isSystemGenerated: true, eventType: 'monitoring_ineffective', messageKey: 'ineffective', params: { reason } });
  return this;
};

// ==================== END MONITORING METHODS ====================

// ==================== WAITING FOR PARTS ====================

/** The wait that is open now, if any */
IssueSchema.methods.openPartsWait = function() {
  return (this.partsWait?.waits || []).find(w => !w.endedAt) || null;
};

/**
 * Work has stopped until something comes: parts, or another of the plant's kinds of wait.
 * @param {string} note - what exactly (optional)
 * @param {{ kind?: string, kindName?: string, expectedAt?: Date }} [what] - the kind's key and
 *   its name (for the note), and when it is expected to end
 */
IssueSchema.methods.startPartsWait = function(note, userId, { kind = 'parts', kindName = null, expectedAt = null } = {}) {
  if (this.status !== 'in_progress') throw new Error('Only an issue someone is working on can wait');
  if (this.partsWait?.isWaiting) throw new Error('This issue is already waiting');
  if (!this.partsWait) this.partsWait = { isWaiting: false, waits: [] };
  this.partsWait.isWaiting = true;
  this.partsWait.waits.push({ kind, note: note || undefined, expectedAt: expectedAt || null, startedAt: new Date(), startedBy: userId });
  if (kind === 'parts') {
    this.addWorkNote(note ? `Waiting for parts: ${note}` : 'Waiting for parts', userId, {
      isSystemGenerated: true, eventType: 'waiting_parts', messageKey: note ? 'waitingForPartsNote' : 'waitingForParts', params: note ? { note } : {}
    });
  } else {
    const name = kindName || kind;
    this.addWorkNote(note ? `Waiting for ${name}: ${note}` : `Waiting for ${name}`, userId, {
      isSystemGenerated: true, eventType: 'waiting_parts', messageKey: note ? 'waitingForNote' : 'waitingFor', params: note ? { kind: name, note } : { kind: name }
    });
  }
  return this;
};

/** The parts are here: work carries on */
IssueSchema.methods.endPartsWait = function(userId) {
  const open = this.openPartsWait();
  if (!this.partsWait?.isWaiting || !open) throw new Error('This issue is not waiting');
  open.endedAt = new Date();
  open.endedBy = userId;
  this.partsWait.isWaiting = false;
  if ((open.kind || 'parts') === 'parts') this.addWorkNote('Parts are here', userId, { isSystemGenerated: true, eventType: 'parts_arrived', messageKey: 'partsArrived' });
  else this.addWorkNote('The wait is over', userId, { isSystemGenerated: true, eventType: 'parts_arrived', messageKey: 'waitOver' });
  return this;
};

/** Issues waiting for parts right now, longest wait first. @param {Object} [match] - more filters */
IssueSchema.statics.waitingForParts = function(match = {}) {
  return this.find({ ...match, status: 'in_progress', 'partsWait.isWaiting': true }).sort({ 'partsWait.waits.startedAt': 1 });
};

// An issue that is resolved or set aside is no longer waiting: close the wait where it stands,
// whichever route changed the status
IssueSchema.pre('save', function closePartsWait() {
  if (this.status === 'in_progress' || !this.partsWait?.isWaiting) return;
  const open = (this.partsWait.waits || []).find(w => !w.endedAt);
  if (open) open.endedAt = new Date();
  this.partsWait.isWaiting = false;
});

// ==================== END WAITING FOR PARTS ====================

// ==================== CORRECTING A FIX ====================

// Who may correct a recorded fix: the people who fixed it, and anyone who can manage lines
// (the same rule as setting an issue aside)
IssueSchema.methods.canUserCorrectFix = function(userId, userPermissions = []) {
  if (this.status !== 'resolved') return false;
  return (this.resolvedBy || []).some(id => String(id?._id || id) === String(userId))
    || holdsPermission(userPermissions, 'CORRECT_FIXES');
};

/**
 * Replace the recorded fix and keep the one it replaces. The time it was fixed and the
 * people who fixed it stay: a correction changes what the record says, not what happened when.
 * @param {{ rootCause: string, actionsTaken: string[], additionalComments?: string }} fix
 * @param {string} reason - why it is being corrected (kept with the earlier version)
 * @returns {{ causeChanged: boolean, previousRootCause: string }}
 */
IssueSchema.methods.correctFix = function(fix, reason, userId) {
  if (this.status !== 'resolved') {
    throw new Error('Only a resolved issue has a fix to correct');
  }
  const before = this.resolution || {};
  const previousRootCause = before.rootCause || '';
  this.resolution.corrections.push({
    rootCause: previousRootCause,
    actionsTaken: [...(before.actionsTaken || [])],
    additionalComments: before.additionalComments || '',
    correctedBy: userId,
    correctedAt: new Date(),
    reason
  });
  this.resolution.rootCause = fix.rootCause;
  this.resolution.actionsTaken = fix.actionsTaken;
  this.resolution.additionalComments = fix.additionalComments || '';
  return { causeChanged: previousRootCause !== fix.rootCause, previousRootCause };
};

// ==================== END CORRECTING A FIX ====================

// ==================== TEMPORARY FIXES ====================

/** The filter for temporary fixes that nobody has made permanent yet */
const TEMPORARY_FIX_IN_PLACE = {
  status: 'resolved',
  'resolution.temporary.isTemporary': true,
  'resolution.temporary.madePermanentAt': null
};

/** Temporary fixes still in place, oldest first. @param {Object} [match] - more filters (a line, a problem) */
IssueSchema.statics.temporaryFixesInPlace = function(match = {}) {
  return this.find({ ...match, ...TEMPORARY_FIX_IN_PLACE }).sort({ resolvedAt: 1 });
};

/** How many temporary fixes are in place on each line: Map of line id to count */
IssueSchema.statics.temporaryFixCounts = async function(lineIds) {
  const rows = await this.aggregate([
    { $match: { line: { $in: lineIds }, ...TEMPORARY_FIX_IN_PLACE } },
    { $group: { _id: '$line', count: { $sum: 1 } } }
  ]);
  return new Map(rows.map(r => [String(r._id), r.count]));
};

/**
 * The temporary fix on this issue has been made permanent.
 * @param {string} userId - who says so
 * @param {string} [byIssueId] - the later fix of the same problem that did it
 */
IssueSchema.methods.markFixPermanent = function(userId, byIssueId = null) {
  const temporary = this.resolution?.temporary;
  if (this.status !== 'resolved' || !temporary?.isTemporary || temporary.madePermanentAt) {
    throw new Error('No temporary fix is in place on this issue');
  }
  temporary.madePermanentAt = new Date();
  temporary.madePermanentBy = userId;
  temporary.madePermanentByIssue = byIssueId;
  this.addWorkNote('Temporary fix made permanent', userId, { isSystemGenerated: true, eventType: 'made_permanent', messageKey: 'madePermanent' });
  return this;
};

// ==================== END TEMPORARY FIXES ====================

// ==================== RECURRENCE METHODS ====================

// Add a recurrence entry and auto-reopen if deferred
IssueSchema.methods.addRecurrence = function(reporterData, userId) {
  if (!this.recurrences) this.recurrences = [];

  const recurrence = {
    reportedBy: userId,
    reportedAt: new Date(),
    notes: reporterData.notes,
    attachments: reporterData.attachments || [],
    ...(reporterData.answers?.length ? { answers: reporterData.answers } : {})
  };

  this.recurrences.push(recurrence);

  // Auto-reopen if in long_term_action status
  const wasDeferred = this.status === 'long_term_action';
  if (wasDeferred) {
    // It came back: the deferral goes into the history (its action stays open)
    this.archiveDeferral(userId);

    // Set back to open
    this.status = 'open';
  }

  return { recurrence, wasReopened: wasDeferred };
};

// ==================== END RECURRENCE METHODS ====================

// EXISTING: Virtual for checking if issue has been edited
IssueSchema.virtual('hasBeenEdited').get(function() {
  return this.lastEditedAt !== null;
});

// EXISTING: Virtual for attachment count
IssueSchema.virtual('attachmentCount').get(function() {
  return this.attachments ? this.attachments.length : 0;
});

// NEW: Virtual for resolution attachment count
IssueSchema.virtual('resolutionAttachmentCount').get(function() {
  return this.resolution?.resolutionAttachments ? this.resolution.resolutionAttachments.length : 0;
});

// NEW: Virtual for active worker count
IssueSchema.virtual('activeWorkerCount').get(function() {
  return this.activeWorkers ? this.activeWorkers.length : 0;
});

// NEW: Virtual for total worker count
IssueSchema.virtual('totalWorkerCount').get(function() {
  return this.activeWorkers ? this.activeWorkers.length : 0;
});

// EXISTING: Virtual for formatted edit info
IssueSchema.virtual('editInfo').get(function() {
  if (!this.hasBeenEdited) return null;
  
  return {
    editedBy: this.lastEditedBy,
    editedAt: this.lastEditedAt,
    editCount: this.editCount || 0
  };
});

// RECURRENCE: Virtual for recurrence count
IssueSchema.virtual('recurrenceCount').get(function() {
  return this.recurrences ? this.recurrences.length : 0;
});

// WORK NOTES: Virtual for note count
IssueSchema.virtual('workNotesCount').get(function() {
  return this.workNotes ? this.workNotes.length : 0;
});

// MONITORING: Virtual for is currently monitoring
IssueSchema.virtual('isInMonitoring').get(function() {
  return this.monitoring?.isMonitoring === true;
});

// MONITORING: Virtual for monitoring overdue
IssueSchema.virtual('isMonitoringOverdue').get(function() {
  if (!this.monitoring?.isMonitoring || !this.monitoring.expectedConfirmationTime) return false;
  return new Date() > new Date(this.monitoring.expectedConfirmationTime);
});

// EXISTING: Ensure virtual fields are serialized (updated to include new virtuals)
IssueSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    // Don't expose internal paths
    delete ret.__v;
    // Ensure backward-compatible defaults for new fields
    if (!ret.workNotes) ret.workNotes = [];
    if (!ret.recurrences) ret.recurrences = [];
    if (!ret.monitoring) ret.monitoring = { isMonitoring: false };
    return ret;
  }
});
IssueSchema.set('toObject', { virtuals: true });

// EXISTING: Static method to find editable issues for a user
IssueSchema.statics.findEditableByUser = function(userId, userPermissions = []) {
  const query = {
    status: { $ne: 'resolved' }, // Can't edit resolved issues
    $or: [
      { createdBy: userId }, // User's own issues
    ]
  };
  
  // If user has admin permissions, they can edit all issues
  if (holdsPermission(userPermissions, 'MANAGE_LINES')) {
    delete query.$or;
    delete query.createdBy;
  }
  
  return this.find(query);
};

// EXISTING: Static method to get recent edits for audit purposes
IssueSchema.statics.getRecentEdits = function(days = 7) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  
  return this.find({
    lastEditedAt: { $gte: cutoffDate }
  })
  .populate('lastEditedBy', 'name email')
  .populate('createdBy', 'name email')
  .populate('line', 'name')
  .sort({ lastEditedAt: -1 });
};

// NEW: Static method to get work distribution analytics
IssueSchema.statics.getWorkDistribution = async function() {
  try {
    const distribution = await this.aggregate([
      {
        $match: {
          status: 'in_progress'
        }
      },
      {
        $unwind: '$activeWorkers'
      },
      {
        $group: {
          _id: '$activeWorkers.technician',
          activeIssues: { $sum: 1 },
          workingIssues: {
            $sum: {
              $cond: [{ $eq: ['$activeWorkers.workStatus', 'working'] }, 1, 0]
            }
          },

        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'technician'
        }
      },
      {
        $unwind: '$technician'
      },
      {
        $project: {
          _id: 1,
          name: '$technician.name',
          email: '$technician.email',
          activeIssues: 1,
          workingIssues: 1
        }
      },
      {
        $sort: { activeIssues: -1 }
      }
    ]);

    return distribution;
  } catch (error) {
    throw new Error(`Work distribution query failed: ${error.message}`);
  }
};

// EXISTING: Pre-save middleware to validate attachments
IssueSchema.pre('save', function() {
  // Validate attachment count
  if (this.attachments && this.attachments.length > 5) {
    const error = new Error('Maximum 5 attachments allowed per issue');
    error.name = 'ValidationError';
    throw error;
  }
  
  // Validate attachment file sizes (5MB each)
  if (this.attachments) {
    const oversizedFiles = this.attachments.filter(att => att.size > MAX_ATTACHMENT_SIZE);
    if (oversizedFiles.length > 0) {
      const error = new Error('Attachment file size cannot exceed 10MB');
      error.name = 'ValidationError';
      throw error;
    }
  }
  
  // Validate resolution attachment count
  if (this.resolution?.resolutionAttachments && this.resolution.resolutionAttachments.length > 5) {
    const error = new Error('Maximum 5 attachments allowed for resolution');
    error.name = 'ValidationError';
    throw error;
  }
  
  // Validate resolution attachment file sizes (5MB each)
  if (this.resolution?.resolutionAttachments) {
    const oversizedFiles = this.resolution.resolutionAttachments.filter(att => att.size > MAX_ATTACHMENT_SIZE);
    if (oversizedFiles.length > 0) {
      const error = new Error('Resolution attachment file size cannot exceed 10MB');
      error.name = 'ValidationError';
      throw error;
    }
  }

});

// ──────────────────────────────────────────────────────────────────────
// Post-save: auto-generate embedding when an issue is resolved.
// Fire-and-forget — failures are logged but never block the save or throw.
// Uses updateOne internally to avoid re-triggering this hook.
// ──────────────────────────────────────────────────────────────────────
IssueSchema.post('save', function (doc) {
  // Resolved: embed it (skipped when its text is unchanged); otherwise only its status is
  // updated on an existing embedding (models/IssueEmbedding.js)

  // Lazy-require to avoid circular dependency at module load
  setImmediate(async () => {
    try {
      const embeddingService = require('../services/embeddingService');
      await embeddingService.embedIssue(doc);
    } catch (error) {
      // Swallow — embedding is non-critical
      const { logger } = require('../utils/errorHandler');
      logger.error('Post-save embedding failed', {
        issueId: doc._id?.toString(),
        error: error.message
      });
    }
  });
});

IssueSchema.plugin(softDelete);

module.exports = mongoose.model('Issue', IssueSchema);