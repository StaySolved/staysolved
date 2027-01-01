//server/models/Product.js

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');
const { AnswerSchema } = require('./schemas/field');

const ProductSchema = new mongoose.Schema({
  productName: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 50
  },
  // What goes with what is stored once (services/whatRuns.js). A product's lines are picked
  // on the product itself; the toolings that make it are optional: many lines run none.
  associatedToolings: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tooling'
  }],
  associatedLines: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line'
  }],
  // The family it sits in, if any (models/ProductFamily.js)
  family: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProductFamily',
    default: null
  },
  // Where it is in its life: one of the plant's stages (models/Stage.js). None said: released.
  stage: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Stage',
    default: null
  },
  // Its revision as the plant writes it ("C", "2026-03"); stamped on a run
  revision: {
    type: String,
    trim: true,
    maxlength: 30,
    default: ''
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },

  // The answers to the plant's own fields on the product form (services/formService.js)
  answers: { type: [AnswerSchema], default: [] },

  // Its limits, each stored here once (services/limitService.js): a weight, a length, a
  // bake colour. A check's reading that watches one takes its limits from the product that
  // is running and holds no copy.
  limits: {
    type: [{
      _id: false,
      key: { type: String, required: true, match: /^[a-z0-9_]{1,60}$/ },
      name: { type: String, required: true, trim: true, maxlength: 80 },
      unit: { type: String, trim: true, maxlength: 20, default: '' },
      min: { type: Number },
      max: { type: Number },
      warnMin: { type: Number },
      warnMax: { type: Number }
    }],
    default: []
  },

  // Information classification (security and records)
  classification: {
    type: String,
    enum: CLASSIFICATION_LEVELS,
    default: 'internal',
    index: true
  },
  classifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  classifiedAt: {
    type: Date,
    default: null
  }
});

// Soft delete support (never hard-deleted)
// A product can be retired (switchedOffAt): it leaves every list people pick from, and the
// holds and reports that name it keep it. It can be brought back.
ProductSchema.plugin(softDeletePlugin, { switchOff: true });

/** Only what is in use: Product.find().inUse() for anything a person is offered to pick */
ProductSchema.query.inUse = function() {
  return this.where({ switchedOffAt: null });
};

// Partial unique index: only enforces uniqueness among non-deleted products
ProductSchema.index({ productName: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
ProductSchema.index({ associatedLines: 1 });
ProductSchema.index({ associatedToolings: 1 });
ProductSchema.index({ family: 1 }, { sparse: true });

// Names in other languages
ProductSchema.plugin(namesPlugin);

module.exports = mongoose.model('Product', ProductSchema);