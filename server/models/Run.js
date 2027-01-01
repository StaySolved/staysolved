// server/models/Run.js
// A run: what a line is making, since when. It has an optional number (a job, a batch, a lot,
// a work order) and names one product, several (a family mould, a two-lane filler) or none
// and only a number (a job shop). It keeps the toolings that were in the line: copied from
// the plant's tree when it starts and whenever they change, never the other way round.
//
// A run is next (planned), open, held (a trial run is on the line: this one carries on when
// the trial ends) or ended. One run is open on a line at a time, and one is on hold. A line needs no run and nothing waits for one. Each issue is stamped
// with the run that was open when it was reported (Issue.run); it is never read as a cause.
// The only writer is services/runService.js.

const mongoose = require('mongoose');
const { RUN_STATE } = require('../constants/statusEnums');

const RunSchema = new mongoose.Schema({
  line: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line',
    required: true
  },
  state: {
    type: String,
    enum: RUN_STATE.values,
    required: true
  },
  // The job, batch, lot or work order, as the plant writes it
  number: {
    type: String,
    trim: true,
    maxlength: 50,
    default: ''
  },
  // What it makes: each product with its name and revision as they were when it started
  products: [{
    _id: false,
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    // Its names in other languages, as they were (models/plugins/namesPlugin.js)
    names: { type: Map, of: String, default: undefined },
    revision: { type: String, default: '' }
  }],
  // The toolings in the line during it, as the tree said
  toolings: [{
    _id: false,
    tooling: { type: mongoose.Schema.Types.ObjectId, ref: 'Tooling', required: true },
    name: { type: String, required: true },
    names: { type: Map, of: String, default: undefined }
  }],
  // A trial run: of something still being introduced, or to try something. It puts the open
  // run on hold, and its issues are counted apart from the line's (Issue.trial).
  trial: {
    type: Boolean,
    default: false
  },
  // Since when it is on hold for a trial run; empty unless it is held
  heldAt: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // Started while the line's first piece waited to be accepted, where the plant's rule asks
  // why (config/rules.js firstPieceReason): that check and what the person said
  beforeFirstPiece: {
    type: new mongoose.Schema({
      check: { type: mongoose.Schema.Types.ObjectId, ref: 'Check', required: true },
      name: { type: String, required: true },
      reason: { type: String, required: true, trim: true, maxlength: 300 }
    }, { _id: false }),
    default: undefined
  },
  endedAt: { type: Date, default: null },
  endedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  plannedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // A new coil, a new material lot: noted as it changes
  lots: [{
    _id: false,
    at: { type: Date, required: true },
    note: { type: String, required: true, trim: true, maxlength: 200 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  }],
  // What it said before each correction, with who corrected it and why
  corrections: [{
    _id: false,
    at: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    before: { type: mongoose.Schema.Types.Mixed, required: true }
  }]
}, { timestamps: true });

// One open run on a line at a time; and one that is next
RunSchema.index({ line: 1 }, { unique: true, partialFilterExpression: { state: RUN_STATE.OPEN }, name: 'one_open_run_per_line' });
// One run on hold per line (its own key pattern: the same one twice needs a newer MongoDB)
RunSchema.index({ line: 1, state: 1 }, { unique: true, partialFilterExpression: { state: RUN_STATE.HELD }, name: 'one_held_run_per_line' });
RunSchema.index({ line: 1, state: 1, startedAt: -1 });
RunSchema.index({ 'products.product': 1 });

// A run that opens asks for the checks the plant wants at the start of a run (services/checkService.js)
RunSchema.pre('save', function() {
  this.$locals.openedNow = (this.isNew || this.isModified('state')) && this.state === RUN_STATE.OPEN;
});
RunSchema.post('save', async function(doc) {
  if (doc.$locals.openedNow) {
    await require('../services/checkService').onEvent('run_start', { line: doc.line, run: doc._id, says: doc.number || (doc.products || []).map(product => product.name).join(', '), by: doc.startedBy });
  }
});

module.exports = mongoose.model('Run', RunSchema);
