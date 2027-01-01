//server/models/ChangeoverExecution.js

const mongoose = require('mongoose');
const TimezoneService = require('../utils/timezoneService');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { CHANGEOVER_STATUS } = require('../constants/statusEnums');

// A tooling as a changeover keeps it
const toolingKept = {
  _id: false,
  tooling: { type: mongoose.Schema.Types.ObjectId, ref: 'Tooling', required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  names: { type: Map, of: String, default: undefined }
};

const ChangeoverExecutionSchema = new mongoose.Schema({
  changeoverId: {
    type: String,
    required: true,
    unique: true
  },
  
  // Core changeover data
  lineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line',
    required: true
  },
  // What it came from and what it goes to: the toolings themselves, each with its name as it
  // was, in each language (a run keeps them the same way, models/Run.js). "From" is what the
  // plant's tree had in the line: read when it is scheduled and again when it starts. Both
  // can be empty: a line set up for the first time comes from nothing.
  fromToolings: [toolingKept],
  toToolings: [toolingKept],

  // Its kind, as it was when the changeover was scheduled: the plant's name for it, and
  // whether it happens inside a run or between two (models/ChangeoverKind.js)
  kind: {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'ChangeoverKind', default: null },
    name: { type: String, trim: true, maxlength: 50, default: '' },
    names: { type: Map, of: String, default: undefined },
    inside: { type: Boolean, default: false }
  },
  // How long it should take, in minutes (from its kind, or said for this one); none: no target
  targetMinutes: { type: Number, min: 1, default: null },

  // A changeover to the next run and the runs on either side of it (models/Run.js). What the
  // line makes next is said when it is scheduled, if it is said at all: products, a number,
  // or both, kept as a run keeps them. The run it ended when it started, and the run it
  // started when it was completed, are noted as they happen.
  nextRun: {
    number: { type: String, trim: true, maxlength: 50, default: '' },
    products: [{
      _id: false,
      product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
      name: { type: String, required: true },
      names: { type: Map, of: String, default: undefined },
      revision: { type: String, default: '' }
    }],
    trial: { type: Boolean, default: false }
  },
  fromRun: { type: mongoose.Schema.Types.ObjectId, ref: 'Run', default: null },
  toRun: { type: mongoose.Schema.Types.ObjectId, ref: 'Run', default: null },

  // Scheduled, in progress, then completed or abandoned
  status: {
    type: String,
    enum: CHANGEOVER_STATUS.values,
    default: CHANGEOVER_STATUS.SCHEDULED,
    index: true
  },
  
  // Time tracking for analytics
  scheduledStart: {
    type: Date,
    required: true
  },
  actualStart: {
    type: Date
  },
  actualCompletion: {
    type: Date
  },
  

  
  // Audit trail
  scheduledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  startedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  completedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Abandoned: started and given up, with who, when and why
  abandonedAt: { type: Date, default: null },
  abandonedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  abandonReason: { type: String, trim: true, maxlength: 300, default: '' },

  // Optional notes
  notes: {
    type: String,
    trim: true,
    maxlength: 1000
  },

}, {
  timestamps: true
});

// Indexes for performance
ChangeoverExecutionSchema.index({ lineId: 1, status: 1 });
ChangeoverExecutionSchema.index({ scheduledStart: 1 });
ChangeoverExecutionSchema.index({ status: 1, scheduledStart: 1 });

// Virtual for duration calculation
ChangeoverExecutionSchema.virtual('actualDuration').get(function() {
  if (this.actualStart && this.actualCompletion) {
    // Use TimezoneService for proper duration calculation
    const durationInMs = this.actualCompletion.getTime() - this.actualStart.getTime();
    return Math.round(durationInMs / (1000 * 60)); // Minutes
  }
  return null;
});

// Virtual for scheduled duration
ChangeoverExecutionSchema.virtual('timeUntilScheduled').get(function() {
  if (this.scheduledStart && this.status === CHANGEOVER_STATUS.SCHEDULED) {
    const now = TimezoneService.nowUTC();
    const diff = this.scheduledStart.getTime() - now.getTime();
    return Math.round(diff / (1000 * 60)); // Minutes (can be negative if overdue)
  }
  return null;
});

// Virtual for status color
ChangeoverExecutionSchema.virtual('statusColor').get(function() {
  switch (this.status) {
    case CHANGEOVER_STATUS.SCHEDULED: return '#F59E0B'; // Amber
    case CHANGEOVER_STATUS.IN_PROGRESS: return '#3B82F6'; // Blue
    case CHANGEOVER_STATUS.COMPLETED: return '#10B981'; // Green
    default: return '#6B7280'; // Gray
  }
});

// STATIC METHODS

// Find active changeovers for a line
ChangeoverExecutionSchema.statics.findActiveForLine = function(lineId) {
  return this.find({
    lineId,
    status: { $in: [CHANGEOVER_STATUS.SCHEDULED, CHANGEOVER_STATUS.IN_PROGRESS] }
  }).sort({ scheduledStart: 1 });
};



// How far back the dashboard's median time reaches (the plant's numbers use the same)
const MEDIAN_DAYS = 28;

// Get dashboard stats
ChangeoverExecutionSchema.statics.getDashboardStats = async function() {
  // Use TimezoneService to get proper day boundaries in facility timezone
  const today = TimezoneService.getStartOfDay();
  const tomorrow = TimezoneService.getEndOfDay();

  const [
    totalScheduled,
    inProgress,
    completedToday,
    overdueCount,
    median
  ] = await Promise.all([
    this.countDocuments({ status: CHANGEOVER_STATUS.SCHEDULED }),
    this.countDocuments({ status: CHANGEOVER_STATUS.IN_PROGRESS }),
    this.countDocuments({
      status: CHANGEOVER_STATUS.COMPLETED,
      actualCompletion: { $gte: today, $lt: tomorrow }
    }),
    this.countDocuments({
      status: CHANGEOVER_STATUS.SCHEDULED,
      scheduledStart: { $lt: TimezoneService.nowUTC() }
    }),
    // The median, as every other time in the app, over the plant's numbers' 28 days (one
    // long changeover pulled an average up; the dashboard said "Avg Duration" beside medians)
    require('../services/changeoverTimesService').medianMinutes({ days: MEDIAN_DAYS })
  ]);

  return {
    totalScheduled,
    inProgress,
    completedToday,
    overdueCount,
    medianDuration: median.medianMin,
    medianDays: MEDIAN_DAYS
  };
};

// INSTANCE METHODS

// Start changeover execution
ChangeoverExecutionSchema.methods.startExecution = function(userId) {
  if (this.status !== CHANGEOVER_STATUS.SCHEDULED) {
    throw new Error(`Cannot start changeover with status: ${this.status}`);
  }

  this.status = CHANGEOVER_STATUS.IN_PROGRESS;
  this.actualStart = TimezoneService.nowUTC();
  this.startedBy = userId;
  
  return this.save();
};

// Complete changeover execution
ChangeoverExecutionSchema.methods.completeExecution = function(userId, { allowFromScheduled = false } = {}) {
  if (this.status === CHANGEOVER_STATUS.SCHEDULED && allowFromScheduled) {
    // Super admin override: auto-transition from scheduled → in_progress → completed
    this.actualStart = TimezoneService.nowUTC();
    this.startedBy = userId;
  } else if (this.status !== CHANGEOVER_STATUS.IN_PROGRESS) {
    throw new Error(`Cannot complete changeover with status: ${this.status}`);
  }

  this.status = CHANGEOVER_STATUS.COMPLETED;
  this.actualCompletion = TimezoneService.nowUTC();
  this.completedBy = userId;

  return this.save();
};

// Check if changeover is overdue
ChangeoverExecutionSchema.methods.isOverdue = function() {
  return this.status === CHANGEOVER_STATUS.SCHEDULED && this.scheduledStart < TimezoneService.nowUTC();
};

/**
 * The names of the toolings a changeover keeps, in one line: "Die A, Die B", or '' for none.
 * For a record read plain (lean) too: ChangeoverExecution.toolingNames(changeover.toToolings)
 */
ChangeoverExecutionSchema.statics.toolingNames = list => (list || []).map(kept => kept.name).join(', ');

/** Whether a changeover says what the line makes after it: a product, a number, or both */
ChangeoverExecutionSchema.statics.saysWhatIsNext = changeover => Boolean(changeover?.nextRun && (changeover.nextRun.number || changeover.nextRun.products?.length));


// Apply soft-delete plugin (adds deletedAt, deletedBy, isActive virtual)
ChangeoverExecutionSchema.plugin(softDeletePlugin);

// Ensure virtual fields are serialized
ChangeoverExecutionSchema.set('toJSON', { virtuals: true });
ChangeoverExecutionSchema.set('toObject', { virtuals: true });

// A changeover that starts asks for the checks the plant wants with one (services/checkService.js)
ChangeoverExecutionSchema.pre('save', function() {
  this.$locals.startedNow = this.isModified('status') && this.status === CHANGEOVER_STATUS.IN_PROGRESS;
});
ChangeoverExecutionSchema.post('save', async function(doc) {
  if (doc.$locals.startedNow) {
    await require('../services/checkService').onEvent('changeover', { line: doc.lineId, changeover: doc._id, changeoverKind: doc.kind?.item || null, says: doc.changeoverId || '', by: doc.startedBy });
  }
});

module.exports = mongoose.model('ChangeoverExecution', ChangeoverExecutionSchema);
