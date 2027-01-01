// server/models/DocumentRead.js
// A person said they read and understood one version of a document
// (services/documentReadService.js). A new revision is a new version: it asks again.

const mongoose = require('mongoose');

if (mongoose.models.DocumentRead) {
  module.exports = mongoose.models.DocumentRead;
  return;
}

const DocumentReadSchema = new mongoose.Schema({
  // The version read
  document: { type: mongoose.Schema.Types.ObjectId, ref: 'AssetDocument', required: true },
  person: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String },
  at: { type: Date, default: Date.now }
});

DocumentReadSchema.index({ document: 1, person: 1 }, { unique: true });

module.exports = mongoose.model('DocumentRead', DocumentReadSchema);
