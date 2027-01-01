// server/models/PurchaseRequest.js
// A purchase request: several items, or a service with a day
// it comes back by; an estimated price; approved where the plant's rules ask for it; ordered
// and received by whoever buys. It can be asked for on a wait for parts (`issue` and the
// wait's start), and say what it is for in the tree, so what was bought shows in a line's
// history. services/purchaseService.js is the one writer.

const mongoose = require('mongoose');
const softDelete = require('./plugins/softDeletePlugin');

// asked: waits for approval. approved: to order (where nobody need approve, it starts here).
// ordered, received: the buyer's. refused and cancelled end it.
const STATES = ['asked', 'approved', 'refused', 'ordered', 'received', 'cancelled'];

const itemSchema = new mongoose.Schema({
  what: { type: String, required: true, trim: true, maxlength: 200 },
  quantity: { type: Number, required: true, min: 0.01 },
  // A key of the plant's list "units" (config/lists.js)
  unit: { type: String, trim: true, default: '' },
  // Each, as the person who asked guessed it; the request's estimate is the items' sum
  price: { type: Number, min: 0, default: null },
  partNumber: { type: String, trim: true, maxlength: 100, default: '' }
}, { _id: true });

const purchaseRequestSchema = new mongoose.Schema({
  number: { type: String, unique: true },
  // Things to buy, or a service (a rewind, a vendor's repair, a contractor's visit)
  kind: { type: String, enum: ['items', 'service'], default: 'items' },
  items: { type: [itemSchema], default: [] },
  // A service: what is done, its estimated price, and the day it is due back
  service: {
    what: { type: String, trim: true, maxlength: 300 },
    price: { type: Number, min: 0, default: null },
    backBy: { type: Date, default: null }
  },
  why: { type: String, trim: true, maxlength: 1000, default: '' },
  // A key of the plant's list "purchase_urgency"
  urgency: { type: String, trim: true, default: '' },
  // What it is for: a line, a station or anything in the tree (its history shows it)
  for: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
  // Asked for on a wait: the issue, and when the wait started (an issue has one open wait at a time)
  issue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue', default: null },
  waitStartedAt: { type: Date, default: null },

  state: { type: String, enum: STATES, default: 'asked', index: true },
  // Approval, where the plant's rules asked for it. `afterBuying`: bought first for a stopped
  // line, approved afterwards
  approval: {
    needed: { type: Boolean, default: false },
    why: { type: String, default: '' },
    afterBuying: { type: Boolean, default: false },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: null },
    refused: { type: String, trim: true, maxlength: 500, default: '' }
  },
  order: {
    vendor: { type: String, trim: true, maxlength: 200, default: '' },
    number: { type: String, trim: true, maxlength: 100, default: '' },
    due: { type: Date, default: null },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: null }
  },
  received: {
    // Where it was put, so whoever waits knows where to find it
    where: { type: String, trim: true, maxlength: 200, default: '' },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: null }
  },
  cancelled: {
    why: { type: String, trim: true, maxlength: 500, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: null }
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }
}, { timestamps: true });

purchaseRequestSchema.index({ state: 1, createdAt: -1 });
purchaseRequestSchema.index({ issue: 1 });
purchaseRequestSchema.index({ for: 1, state: 1 });

/** The estimate: the items' prices times their quantities, or the service's price; null where none is given */
purchaseRequestSchema.statics.estimateOf = function estimateOf(request) {
  if (request.kind === 'service') return request.service?.price ?? null;
  const priced = (request.items || []).filter(item => item.price != null);
  if (!priced.length) return null;
  return Math.round(priced.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
};

// The number: PR, the year and month, and the next in that month (PR202611-0007). Taken from
// the highest so far, so a deleted request never lets a number be given twice.
purchaseRequestSchema.pre('save', async function number() {
  if (!this.isNew || this.number) return;
  const now = new Date();
  const prefix = `PR${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-`;
  const last = await this.constructor.findOne({ number: new RegExp(`^${prefix}`) }).setOptions({ includeDeleted: true })
    .sort({ number: -1 }).select('number').lean();
  const following = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  this.number = `${prefix}${String(following).padStart(4, '0')}`;
});

purchaseRequestSchema.plugin(softDelete);

const PurchaseRequest = mongoose.model('PurchaseRequest', purchaseRequestSchema);
PurchaseRequest.STATES = STATES;

module.exports = PurchaseRequest;
