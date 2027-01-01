// models/Hold.js
// A hold: suspect product set aside until someone says what happens to
// it. It is its own record. Most start from a quality problem reported on a line (`issue`);
// one can start with no issue and no line (stock, a supplier's material, a customer
// complaint). services/holdService.js is the one place that writes it.
//
// Reported, a quality problem makes a hold that is only asked for (holdInfoCompleted false).
// Quality answers it: product is on hold (where, how much, the tag), or it is not, with why.
// A hold is then dispositioned, product by product, which releases it.
//
// The fields keep the names they had as a part of the issue (Issue.qualityHold): an issue's
// answer carries its hold under that name.

const mongoose = require('mongoose');

// (check: a failed check opened it, services/checkService.js)
const SOURCES = ['issue', 'stock', 'supplier', 'customer', 'check', 'other'];

const HoldSchema = new mongoose.Schema({
  // The issue it came from, where it came from one
  issue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue', default: null },
  // The line it is about, where there is one
  line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line', default: null },
  source: { type: String, enum: SOURCES, default: 'issue' },
  // What is held and why, in words: for a hold with no issue (an issue says it itself)
  title: { type: String, trim: true, maxlength: 300 },

  // Track if hold info has been completed by quality personnel
  holdInfoCompleted: { type: Boolean, default: false },
  holdInfoCompletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  holdInfoCompletedAt: { type: Date },

  // Affected Tooling & Products (from line's associated toolings)
  affectedTooling: { type: mongoose.Schema.Types.ObjectId, ref: 'Tooling' },
  affectedProductNames: [{ type: String, trim: true }],
  // The same products by id (services/issueRefs.js); the names above are kept for display
  affectedProducts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],

  // Clean Point - last known good production point
  cleanPointIdentified: { 
    type: String, 
    enum: ['yes', 'no', 'not_applicable']
  },
  cleanPointDescription: { type: String, trim: true, maxlength: 500 },

  // Hold Status
  productOnHold: { 
    type: String, 
    enum: ['yes', 'no', 'not_applicable']
  },
  notOnHoldReason: { type: String, trim: true, maxlength: 500 },

  // How much is on hold, in one of the plant's units (config/lists.js: units). The
  // dispositions add up to it.
  quantity: {
    amount: { type: Number, min: 0, default: null },
    unit: { type: String, default: null }
  },
  // Where it is: one place or several, each with its lot and how much is there
  places: [{
    _id: false,
    where: { type: String, trim: true, maxlength: 200, required: true },
    lot: { type: String, trim: true, maxlength: 100, default: '' },
    amount: { type: Number, min: 0, default: null }
  }],

  // Hold Details (when productOnHold === 'yes')
  holdDetails: {
    holdTagNumber: { type: String, trim: true, maxlength: 100 },
    location: { type: String, trim: true, maxlength: 200 },
    estimatedQuantity: { type: String, trim: true, maxlength: 100 },
    holdPlacedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    holdPlacedAt: { type: Date }
  },

  // Quality Track Resolution (separate from technical resolution)
  // LEGACY: Issue-level disposition (kept for backward compatibility)
  disposition: {
    status: {
      type: String,
      // 'pending', 'mixed' (a split), or the key of one of the plant's dispositions (config/lists.js)
      default: 'pending'
    },
    quantityDispositioned: { type: String, trim: true, maxlength: 100 },
    notes: { type: String, trim: true, maxlength: 1000 },
    dispositionedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    dispositionedAt: { type: Date }
  },

  // NEW: Product-level disposition tracking for accurate per-product accounting
  // When populated, this takes precedence over issue-level disposition for analytics
  productDispositions: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, required: true, trim: true },
    dispositions: [{
      status: {
        type: String,
        // The key of one of the plant's dispositions
        required: true
      },
      quantity: { type: Number, required: true, min: 1 },
      notes: { type: String, trim: true, maxlength: 500 },
      // Released under a concession: its limit, and until when where it ends
      concession: {
        limit: { type: String, trim: true, maxlength: 300 },
        until: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }
      },
      dispositionedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      dispositionedAt: { type: Date, default: Date.now }
    }]
  }],

  // Product sorted or reworked is checked again before it counts as released: a step for
  // each, done when the person who checks it says how much was good and what happens to
  // the rest (services/holdService.js, recheck)
  rechecks: [{
    productName: { type: String, trim: true, default: '' },
    // The disposition that made it a step (one meaning sorted or reworked)
    status: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
    done: { type: Boolean, default: false },
    good: { type: Number, min: 0 },
    bad: { type: Number, min: 0 },
    // What happens to what was still bad: one of the plant's dispositions
    badStatus: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date }
  }],

  // Quality Manager can close the entire issue during disposition
  qualityClosure: {
    closed: { type: Boolean, default: false },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    closedAt: { type: Date },
    closeReason: {
      type: String,
      enum: ['resolved_by_tech', 'false_alarm', 'no_action_needed', 'other']
    },
    closeNotes: { type: String, trim: true, maxlength: 500 }
  }
}, { timestamps: true });

HoldSchema.index({ issue: 1 }, { unique: true, partialFilterExpression: { issue: { $type: 'objectId' } } });
HoldSchema.index({ holdInfoCompleted: 1, productOnHold: 1 });
HoldSchema.index({ 'disposition.status': 1 });
HoldSchema.index({ line: 1 });
HoldSchema.index({ 'rechecks.done': 1 });

// Products are kept by id beside their names (services/issueRefs.js keeps the names in step)
HoldSchema.pre('save', async function fillProductIds() {
  const names = [
    ...(this.isModified('affectedProductNames') ? this.affectedProductNames || [] : []),
    ...(this.productDispositions || []).filter(d => !d.product).map(d => d.productName)
  ];
  if (!names.length) return;
  const products = await mongoose.model('Product').find({ productName: { $in: [...new Set(names)] } }).select('productName').lean();
  const byName = new Map(products.map(p => [p.productName, p._id]));
  if (this.isModified('affectedProductNames')) {
    this.affectedProducts = (this.affectedProductNames || []).map(n => byName.get(n)).filter(Boolean);
  }
  (this.productDispositions || []).forEach((d) => { if (!d.product && byName.has(d.productName)) d.product = byName.get(d.productName); });
});

module.exports = mongoose.model('Hold', HoldSchema);
module.exports.SOURCES = SOURCES;
