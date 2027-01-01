const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { DOCUMENT_PROCESSING_STATUS, DOCUMENT_REVIEW_STATUS, DOCUMENT_SCOPE, DOCUMENT_CONTENT_TYPE, DOCUMENT_CATEGORY, PAGE_CLASSIFICATION_TYPE } = require('../constants/statusEnums');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

const AssetDocumentSchema = new mongoose.Schema({
  // Legacy single-asset ref (kept for backward compat — use `assets` array instead)
  asset: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Asset',
    default: null,
    index: true
  },

  // All assets this document is linked to (flat list, no owner concept)
  assets: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Asset'
  }],

  // Discriminator: 'asset' = tied to an asset (Asset Tree), 'knowledge' = general Merlin knowledge doc
  scope: {
    type: String,
    enum: DOCUMENT_SCOPE.values,
    default: DOCUMENT_SCOPE.ASSET
  },

  title: {
    type: String,
    required: [true, 'Document title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  category: {
    type: String,
    enum: DOCUMENT_CATEGORY.values,
    default: DOCUMENT_CATEGORY.MANUAL
  },

  file: {
    filename: String,
    originalName: String,
    url: String,
    mimeType: String,
    size: Number,
    cloudinaryId: String,
    cloudinaryUrl: String,
    uploadedAt: Date
  },

  processingStatus: {
    type: String,
    enum: DOCUMENT_PROCESSING_STATUS.values,
    default: DOCUMENT_PROCESSING_STATUS.PENDING
  },
  processingError: String,
  extractedTextLength: { type: Number, default: 0 },
  chunkCount: { type: Number, default: 0 },

  // Page-aware processing fields (v2 pipeline)
  totalPages: { type: Number, default: 0 },
  processingVersion: { type: Number, default: 1 },
  pageClassification: [{
    _id: false,
    page: Number,
    type: { type: String, enum: PAGE_CLASSIFICATION_TYPE.values }
  }],
  processingMetrics: {
    extractionMethod: String,
    processingTimeMs: Number,
    diagramPages: Number,
    tablePages: Number,
    textPages: Number,
    // Scanned pages whose text came from OCR
    ocrPages: Number
  },
  processingProgress: {
    currentPage: Number,
    totalPages: Number,
    stage: String
  },

  // Review / expiry tracking
  reviewDate: {
    type: Date,
    default: null
  },
  reviewStatus: {
    type: String,
    enum: [...DOCUMENT_REVIEW_STATUS.values, null],
    default: null
  },

  // Versioning
  parentDocument: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AssetDocument',
    default: null
  },
  isLatestVersion: {
    type: Boolean,
    default: true
  },
  // A revision that waits for someone else to approve it (the plant's rule approveDocuments):
  // the version before stays the one in use until then (services/documentReadService.js)
  approval: {
    waiting: { type: Boolean, default: false },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: null }
  },
  // The roles whose people must read it and say so; each new revision asks them again
  mustRead: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],

  // Authored document fields (contentType: 'authored')
  contentType: {
    type: String,
    enum: DOCUMENT_CONTENT_TYPE.values,
    default: DOCUMENT_CONTENT_TYPE.FILE
  },
  overview: { type: String, trim: true },
  steps: [{
    title: { type: String, required: true, maxlength: 200, trim: true },
    description: { type: String, required: true, trim: true },
    screenshot: {
      url: String,
      cloudinaryId: String,
      alt: String
    },
    order: { type: Number, default: 0 }
  }],
  additionalContent: { type: String, trim: true },
  lineIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line'
  }],
  isPublished: { type: Boolean, default: true },
  migratedFrom: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'HelpArticle',
    default: null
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
  },

  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  version: { type: Number, default: 1 },
  tags: [{ type: String, trim: true, maxlength: 50 }]
}, {
  timestamps: true
});

// Apply soft-delete plugin (adds deletedAt, deletedBy, isActive virtual)
AssetDocumentSchema.plugin(softDeletePlugin);

AssetDocumentSchema.index({ asset: 1, deletedAt: 1 });
AssetDocumentSchema.index({ assets: 1, deletedAt: 1 });
AssetDocumentSchema.index({ scope: 1, deletedAt: 1 });
AssetDocumentSchema.index({ processingStatus: 1 });
AssetDocumentSchema.index({ parentDocument: 1, version: -1 });
AssetDocumentSchema.index({ reviewDate: 1, deletedAt: 1, isLatestVersion: 1 });
AssetDocumentSchema.index({ contentType: 1, deletedAt: 1 });
AssetDocumentSchema.index({ lineIds: 1, deletedAt: 1 });

AssetDocumentSchema.pre('save', function() {
  // Authored docs have no file to process
  if (this.contentType === 'authored' && this.isNew) {
    this.processingStatus = 'completed';
  }
  // Backward compat: if `asset` is set but `assets` is empty, backfill
  if (this.asset && (!this.assets || this.assets.length === 0)) {
    this.assets = [this.asset];
  }
  // Compute reviewStatus from reviewDate
  if (this.reviewDate) {
    const now = new Date();
    const daysUntilDue = (this.reviewDate - now) / (1000 * 60 * 60 * 24);
    if (daysUntilDue < 0) {
      this.reviewStatus = 'overdue';
    } else if (daysUntilDue <= 30) {
      this.reviewStatus = 'due_soon';
    } else {
      this.reviewStatus = 'current';
    }
  } else {
    this.reviewStatus = null;
  }
});

AssetDocumentSchema.set('toJSON', { virtuals: true });
AssetDocumentSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('AssetDocument', AssetDocumentSchema);
