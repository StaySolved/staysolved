// server/models/AssetType.js
// Configurable asset type definitions for the Asset Tree system
// Admins can define custom types with their own fields, icons, colors, and hierarchy rules

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { FieldSchema } = require('./schemas/field');

// Schema for defining which existing models this type can link to
const AllowedLinkSchema = new mongoose.Schema({
  linkType: {
    type: String,
    required: true,
    enum: ['plcGateway']
  },
  required: {
    type: Boolean,
    default: false
  }
}, { _id: false });

const AssetTypeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Asset type name is required'],
    trim: true,
    minlength: [1, 'Asset type name must be at least 1 character'],
    maxlength: [50, 'Asset type name cannot exceed 50 characters']
  },

  key: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: [/^[a-z0-9_]+$/, 'Key can only contain lowercase letters, numbers, and underscores']
  },

  description: {
    type: String,
    trim: true,
    maxlength: [200, 'Description cannot exceed 200 characters']
  },

  // What the code relies on a node of this type to be: the plant, an area, a line, a station,
  // tooling, or anything else. It is set when the type is made and never changes once nodes
  // use the type; the name above is the plant's (a press, a filler, a kettle are all lines).
  role: {
    type: String,
    required: true,
    enum: ASSET_ROLE.values,
    default: ASSET_ROLE.OTHER
  },

  // Category for organizing types in the UI
  category: {
    type: String,
    required: true,
    enum: ['infrastructure', 'control', 'field_device', 'network', 'production', 'tooling', 'other'],
    default: 'other'
  },

  // Lucide icon name for UI display (e.g., "cpu", "camera", "bot", "server")
  icon: {
    type: String,
    trim: true,
    default: 'box'
  },

  // Hex color for UI badges and tree node styling
  color: {
    type: String,
    trim: true,
    match: [/^#[0-9a-fA-F]{6}$/, 'Color must be a valid hex color (e.g., #3b82f6)'],
    default: '#6b7280'
  },

  // Default Purdue Model level for assets of this type (can be overridden per asset)
  defaultPurdueLevel: {
    type: Number,
    min: 0,
    max: 5,
    default: null
  },

  // The plant's own fields on a thing of this type (services/fieldService.js). What is
  // answered is on the thing itself: Asset.answers
  fields: { type: [FieldSchema], default: [] },

  // For a kind of line: its settings (services/setupSheetService.js), and what a setup
  // sheet of a line of this kind is for: the line alone, or with the tooling in it, the
  // product on it, or both
  settings: { type: [FieldSchema], default: [] },
  sheetBy: {
    tooling: { type: Boolean, default: false },
    product: { type: Boolean, default: false }
  },

  // Which existing model types can assets of this type link to?
  allowedLinks: [AllowedLinkSchema],

  // Controls which base form fields are shown when creating/editing assets of this type
  fieldVisibility: {
    criticality: { type: Boolean, default: true },
    purdueLevel: { type: Boolean, default: false },
    securityZone: { type: Boolean, default: false },
    location: { type: Boolean, default: true }
  },

  // Which asset type keys are allowed as children under this type?
  allowedChildTypes: [{
    type: String,
    trim: true,
    lowercase: true
  }],

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Apply soft delete plugin (adds deletedAt field + query filters)
AssetTypeSchema.plugin(softDeletePlugin);

// ==================== INDEXES ====================
AssetTypeSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
AssetTypeSchema.index({ category: 1 });
AssetTypeSchema.index({ role: 1 });

// ==================== STATICS ====================

// Find all active types, grouped by category
AssetTypeSchema.statics.findByCategory = async function() {
  const types = await this.find({ deletedAt: null })
    .sort('category name')
    .lean();

  const grouped = {};
  types.forEach(type => {
    if (!grouped[type.category]) {
      grouped[type.category] = [];
    }
    grouped[type.category].push(type);
  });

  return grouped;
};

// Get a type by its key
AssetTypeSchema.statics.findByKey = function(key) {
  return this.findOne({ key: key.toLowerCase(), deletedAt: null });
};

// Get all allowed child type documents for a given parent type key
AssetTypeSchema.statics.getAllowedChildTypes = async function(parentTypeKey) {
  const parentType = await this.findOne({ key: parentTypeKey, deletedAt: null });
  if (!parentType || !parentType.allowedChildTypes?.length) return [];

  return this.find({
    key: { $in: parentType.allowedChildTypes },
    deletedAt: null
  }).sort('name').lean();
};

// ==================== JSON CONFIG ====================
AssetTypeSchema.set('toJSON', { virtuals: true });
AssetTypeSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('AssetType', AssetTypeSchema);
