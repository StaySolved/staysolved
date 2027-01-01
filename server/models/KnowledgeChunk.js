const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');

const KnowledgeChunkSchema = new mongoose.Schema({
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AssetDocument',
    required: true,
    index: true
  },

  asset: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Asset',
    default: null,
    index: true
  },

  text: {
    type: String,
    required: true
  },

  chunkIndex: {
    type: Number,
    required: true
  },
  totalChunks: {
    type: Number,
    required: true
  },

  // Page tracking (v2 pipeline — null for legacy v1 chunks)
  pageNumber: {
    type: Number,
    default: null
  },
  pageNumbers: {
    type: [Number],
    default: []
  },

  // Content type classification
  chunkType: {
    type: String,
    enum: ['text', 'table', 'image_description', 'mixed'],
    default: 'text'
  },

  // Nearest section/subsection heading for context
  sectionHeading: {
    type: String,
    default: null
  },

  // Markdown-formatted table data (for table chunks)
  tableData: {
    type: String,
    default: null
  },

  // Pipeline version that produced this chunk (1=legacy, 2=page-aware)
  processingVersion: {
    type: Number,
    default: 1
  },

  // Denormalized source metadata for prompt context
  sourceTitle: String,
  sourceCategory: String,
  assetName: String,
  assetPath: String,

  // All assets linked to this document (mirrors AssetDocument.assets for RAG queries)
  linkedAssets: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Asset'
  }],
  linkedAssetNames: [{
    type: String
  }],

  // Vector embedding (1536 dims, same model as issues)
  embedding: {
    type: [Number],
    select: false
  },

}, {
  timestamps: true
});

// Apply soft-delete plugin (adds deletedAt, deletedBy, isActive virtual)
KnowledgeChunkSchema.plugin(softDeletePlugin);

KnowledgeChunkSchema.index({ document: 1, chunkIndex: 1 });
KnowledgeChunkSchema.index({ document: 1, pageNumber: 1 });
KnowledgeChunkSchema.index({ asset: 1, deletedAt: 1 });
KnowledgeChunkSchema.index({ linkedAssets: 1, deletedAt: 1 });

module.exports = mongoose.model('KnowledgeChunk', KnowledgeChunkSchema);
