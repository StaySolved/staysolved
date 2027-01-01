// models/IssueEmbedding.js
// A resolved issue's embedding for vector search (similar past fixes), kept apart from the
// issue: 1,536 numbers are about 20 KB, which every read of the issues
// collection carried, and on plain MongoDB nothing could search them. Written only where
// Atlas Vector Search is available, and only when the issue's text changed (textHash).

const mongoose = require('mongoose');

const IssueEmbeddingSchema = new mongoose.Schema({
  issue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue', required: true, unique: true },
  // The issue's status, for the vector index's filter (only resolved issues are searched)
  status: { type: String, required: true },
  embedding: { type: [Number], required: true },
  // sha256 of the text that was embedded: unchanged text needs no new embedding (no AI call)
  textHash: { type: String }
}, { timestamps: true });

IssueEmbeddingSchema.index({ status: 1 });

module.exports = mongoose.models.IssueEmbedding || mongoose.model('IssueEmbedding', IssueEmbeddingSchema);
