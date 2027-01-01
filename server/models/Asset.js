// server/models/Asset.js
// A node of the plant's tree: the plant, its areas, its lines, their stations, and any other
// asset (a compressor, a PLC, a robot). What the code relies on a node to be is its role,
// which is its type's role. A line is a node like the others with more to it (models/Line.js),
// kept in this same collection: there is one record for a line, and the tree holds it.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const namesPlugin = require('./plugins/namesPlugin');
const { AnswerSchema } = require('./schemas/field');
const { ASSET_ROLE, ASSET_CRITICALITY } = require('../constants/statusEnums');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');
const {
  sharedAssetFields,
  createAssetPreSaveHook,
  createAssetGetDescendantsMethod,
  createAssetGetChildrenMethod,
  createAssetBuildTreeStatic
} = require('./shared/assetSchemaUtils');

const AssetSchema = new mongoose.Schema({
  // Spread all shared hierarchy fields (name, key, description, parents, path, ancestors, depth, order, etc.)
  ...sharedAssetFields,

  // ==================== ASSET TYPE ====================
  assetType: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AssetType',
    required: [true, 'Asset type is required'],
    index: true
  },

  // What the code relies on this node to be: its type's role, copied here when the node is
  // made (a type's role never changes once nodes use it). It also says which model reads the
  // node: a node of role "line" is a Line (models/Line.js).
  role: {
    type: String,
    enum: ASSET_ROLE.values,
    required: true,
    index: true
  },

  // ==================== LINKED ENTITIES ====================
  // Optional links to existing models (based on AssetType.allowedLinks)

  // Out of its place: a tooling that is in no line, a motor out for rewind, a gauge at the
  // lab. The plant names the statuses (models/AwayStatus.js). Empty while it is where it
  // belongs. For a tooling, being in a line or out of it is told by where it sits in the
  // tree (models/Tooling.js), and this says where it is while it is out.
  away: {
    status: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AwayStatus',
      default: null
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ''
    },
    dueBack: {
      type: Date,
      default: null
    },
    since: {
      type: Date,
      default: null
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },

  linkedPLCGateway: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PLCGateway',
    default: null
  },

  // ==================== CLASSIFICATION ====================
  // Purdue Model level (overrides AssetType.defaultPurdueLevel if set)
  purdueLevel: {
    type: Number,
    min: 0,
    max: 5,
    default: null
  },

  // Network security zone name
  securityZone: {
    type: String,
    trim: true,
    maxlength: [50, 'Security zone cannot exceed 50 characters']
  },

  // How critical it is, as the plant classifies it
  criticality: {
    type: String,
    enum: ASSET_CRITICALITY.values,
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

  // ==================== THE PLANT'S OWN FIELDS ====================
  // The answers to its type's fields (AssetType.fields), written by services/fieldService.js
  answers: { type: [AnswerSchema], default: [] },

  // ==================== ORGANIZATION ====================
  tags: [{
    type: String,
    trim: true,
    maxlength: 50
  }],

  // Physical location information
  location: {
    building: {
      type: String,
      trim: true,
      maxlength: 100
    },
    floor: {
      type: String,
      trim: true,
      maxlength: 50
    },
    zone: {
      type: String,
      trim: true,
      maxlength: 100
    },
    coordinates: {
      type: String,
      trim: true,
      maxlength: 100 // e.g., "Row 3, Bay 12"
    }
  },

  // ==================== NOTES ====================
  notes: {
    type: String,
    trim: true,
    maxlength: [1000, 'Notes cannot exceed 1000 characters']
  }
}, {
  timestamps: true,
  discriminatorKey: 'role'
});

// ==================== SET SELF-REFERENCES ====================
// Parents and ancestors must reference the Asset model itself
AssetSchema.path('parents').embeddedSchemaType.options.ref = 'Asset';
AssetSchema.path('ancestors').embeddedSchemaType.options.ref = 'Asset';

// ==================== PLUGIN ====================
// A node can be retired (switchedOffAt): it stays in the tree and in every record that names
// it, and leaves the board and the lists people pick from. It can be brought back
// (services/treeService.js). A typed status that nothing acted on stood here before.
AssetSchema.plugin(softDeletePlugin, { switchOff: true });

/** Only what is in use: Line.find().inUse() for anything a person is offered to pick */
AssetSchema.query.inUse = function() {
  return this.where({ switchedOffAt: null });
};

// ==================== INDEXES ====================
AssetSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
AssetSchema.index({ parents: 1, order: 1 });
// path index is already declared via `index: true` in sharedAssetFields
AssetSchema.index({ depth: 1 });
AssetSchema.index({ assetType: 1, deletedAt: 1 });
AssetSchema.index({ purdueLevel: 1 });
AssetSchema.index({ criticality: 1 });
AssetSchema.index({ tags: 1 });
AssetSchema.index({ linkedPLCGateway: 1 }, { sparse: true });

// ==================== VIRTUALS ====================
AssetSchema.virtual('isRoot').get(function() {
  return !this.parents || this.parents.length === 0;
});

AssetSchema.virtual('hasLinkedEntity').get(function() {
  return !!this.linkedPLCGateway;
});

// ==================== HIERARCHY METHODS ====================
// A node's role is its type's. It is read once, when the node is made.
AssetSchema.pre('validate', async function() {
  if (!this.isNew && !this.isModified('assetType')) return;
  const type = this.assetType && await mongoose.model('AssetType').findById(this.assetType).select('role name').lean();
  if (!type) return; // "Asset type is required" says the rest
  if (this.isNew && !this.role) this.role = type.role;
  if (this.role !== type.role) {
    this.invalidate('assetType', this.isNew
      ? `A node of the type "${type.name}" is a ${type.role}, not a ${this.role}`
      : `A ${this.role} cannot become a ${type.role}: pick a type of the same role`);
  }
});

// Pre-save hook: auto-computes path, ancestors, depth from parent
AssetSchema.pre('save', createAssetPreSaveHook());

// Instance methods
AssetSchema.methods.getDescendants = createAssetGetDescendantsMethod();
AssetSchema.methods.getChildren = createAssetGetChildrenMethod();

// Static methods
AssetSchema.statics.buildTree = createAssetBuildTreeStatic();

// ==================== ADDITIONAL STATICS ====================

// Find all assets of a specific type
AssetSchema.statics.findByType = function(assetTypeId) {
  return this.find({
    assetType: assetTypeId,
    deletedAt: null
  }).populate('assetType', 'name key icon color').sort('name');
};

/**
 * The model that makes a node of this role: Line for a line, Tooling for a tooling, this
 * one for the rest. Making either through the plain model would leave out what it starts with.
 */
AssetSchema.statics.forRole = function(role) {
  // (read here, not at the top: each of the two is built on this model)
  if (role === ASSET_ROLE.LINE) return require('./Line');
  if (role === ASSET_ROLE.TOOLING) return require('./Tooling');
  return this;
};

// Find all assets linked to a specific PLC gateway
AssetSchema.statics.findByLinkedPLCGateway = function(gatewayId) {
  return this.find({
    linkedPLCGateway: gatewayId,
    deletedAt: null
  }).populate('assetType', 'name key icon color');
};

// Get asset counts grouped by type
AssetSchema.statics.getCountsByType = async function() {
  return this.aggregate([
    { $match: { deletedAt: null } },
    {
      $group: {
        _id: '$assetType',
        count: { $sum: 1 }
      }
    }
  ]);
};

// Get asset counts grouped by Purdue level
AssetSchema.statics.getCountsByPurdueLevel = async function() {
  return this.aggregate([
    { $match: { deletedAt: null, purdueLevel: { $ne: null } } },
    {
      $group: {
        _id: '$purdueLevel',
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);
};

// Get asset counts grouped by criticality
AssetSchema.statics.getCountsByCriticality = async function() {
  return this.aggregate([
    { $match: { deletedAt: null, criticality: { $ne: null } } },
    {
      $group: {
        _id: '$criticality',
        count: { $sum: 1 }
      }
    }
  ]);
};

// Get comprehensive stats summary
AssetSchema.statics.getStatsSummary = async function() {
  const [byType, byPurdue, byCriticality, total] = await Promise.all([
    this.getCountsByType(),
    this.getCountsByPurdueLevel(),
    this.getCountsByCriticality(),
    this.countDocuments({ deletedAt: null })
  ]);

  return {
    total,
    byType,
    byPurdueLevel: byPurdue,
    byCriticality
  };
};

// ==================== JSON CONFIG ====================
AssetSchema.set('toJSON', { virtuals: true });
AssetSchema.set('toObject', { virtuals: true });

// Names in other languages
AssetSchema.plugin(namesPlugin);

module.exports = mongoose.model('Asset', AssetSchema);
