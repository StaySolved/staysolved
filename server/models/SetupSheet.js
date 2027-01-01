// server/models/SetupSheet.js
// A setup sheet: the standard settings of one line and, where the line's kind says so, of
// one tooling in it and one product on it. Its values are answers to the
// settings of the line's kind (AssetType.settings; services/fieldService.js). A value
// changed at the line is a deviation: it sits here beside the standard until it is set
// back, its run ends, or someone who keeps the standard makes it the standard.
// Read and written by services/setupSheetService.js only; every change is a SheetChange.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { AnswerSchema } = require('./schemas/field');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

// What is set at the line now, where it is not the standard: an answer, with why, the
// standard it replaced as it read then, and the run it was made on
const DeviationSchema = new mongoose.Schema({
  ...AnswerSchema.obj,
  standard: { type: mongoose.Schema.Types.Mixed, default: null },
  reason: { type: String, required: true, trim: true, maxlength: 300 },
  run: { type: mongoose.Schema.Types.ObjectId, ref: 'Run', default: null }
}, { _id: false });

const SetupSheetSchema = new mongoose.Schema({
  line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line', required: true },
  // Null where the line's kind does not keep a sheet per tooling, or per product
  tooling: { type: mongoose.Schema.Types.ObjectId, ref: 'Tooling', default: null },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },

  // The standard
  answers: { type: [AnswerSchema], default: [] },
  // What is set differently at the line now
  deviations: { type: [DeviationSchema], default: [] },

  // Information classification (config/classificationConfig.js)
  classification: { type: String, enum: CLASSIFICATION_LEVELS, default: 'internal', index: true },
  classifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  classifiedAt: { type: Date, default: null },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

SetupSheetSchema.plugin(softDeletePlugin);

// One sheet per line, tooling and product
SetupSheetSchema.index({ line: 1, tooling: 1, product: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

module.exports = mongoose.model('SetupSheet', SetupSheetSchema);
