// server/models/shared/assetSchemaUtils.js
// Shared schema fields and methods for Asset model hierarchy
// Adapted from groupSchemaUtils.js with 8-level depth support and asset-specific fields

const mongoose = require('mongoose');

// Common schema fields for the Asset model hierarchy
// Note: parents and ancestors refs must be set by the consuming model after spreading
const sharedAssetFields = {
  name: {
    type: String,
    required: [true, 'Asset name is required'],
    trim: true,
    minlength: [1, 'Asset name must be at least 1 character'],
    maxlength: [100, 'Asset name cannot exceed 100 characters']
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
    maxlength: [500, 'Description cannot exceed 500 characters']
  },

  parents: [{
    type: mongoose.Schema.Types.ObjectId
    // ref set by the Asset model
  }],

  // Dot-separated path for efficient tree operations (e.g., "plant_floor.area_1.cell_1.bm_01")
  path: {
    type: String,
    index: true
  },

  // All ancestor IDs for quick ancestry checks
  ancestors: [{
    type: mongoose.Schema.Types.ObjectId
    // ref set by the Asset model
  }],

  // Depth from root (0 = root, max 7 for 8 levels)
  depth: {
    type: Number,
    default: 0,
    min: 0,
    max: 7
  },

  // Ordering within sibling assets
  order: {
    type: Number,
    default: 0
  },

  // UI state preference
  defaultExpanded: {
    type: Boolean,
    default: true
  },

  // Icon override (usually comes from AssetType, but can be overridden per asset)
  icon: {
    type: String,
    trim: true
  },

  // Audit trail
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  // Note: soft-delete fields (deletedAt, deletedBy) are added by softDeletePlugin
  // applied at the model level, not in shared fields
};

/**
 * The model of the whole tree. A line is a kind of node with a model of its own (models/Line.js);
 * its parent is an area and its children are stations, so what is above and below a node is
 * always asked of the tree, not of the node's own kind.
 */
const treeOf = doc => (doc.constructor.baseModelName ? doc.db.model(doc.constructor.baseModelName) : doc.constructor);

/**
 * Creates a pre-save hook that computes path, ancestors, and depth from parent.
 * Includes circular reference detection and max depth (8 levels, depth 0-7) validation.
 */
function createAssetPreSaveHook() {
  return async function() {
    if (this.isNew || this.isModified('parents')) {
      const primaryParent = this.parents?.[0] || null;
      if (!primaryParent) {
        // ROOT NODE
        this.path = this.key;
        this.ancestors = [];
        this.depth = 0;
      } else {
        // CHILD NODE — path/ancestors/depth computed from first parent
        const parent = await treeOf(this).findById(primaryParent);
        if (!parent) {
          throw new Error('Parent asset not found');
        }

        // Circular reference detection
        if (parent.ancestors.includes(this._id)) {
          throw new Error('Circular reference detected in asset hierarchy');
        }

        // Max 8 levels check (depth 0-7)
        if (parent.depth >= 7) {
          throw new Error('Maximum nesting depth (8 levels) exceeded');
        }

        // Auto-compute path by appending key to parent path
        this.path = `${parent.path}.${this.key}`;

        // Copy parent's ancestors and add parent itself
        this.ancestors = [...parent.ancestors, parent._id];

        // Increment depth
        this.depth = parent.depth + 1;
      }
    }

  };
}

/**
 * Creates a getDescendants instance method.
 * Uses regex on path field for efficient descendant queries.
 * Always filters by deletedAt: null.
 */
function createAssetGetDescendantsMethod() {
  return async function() {
    const query = {
      path: new RegExp(`^${this.path}\\.`),
      deletedAt: null
    };

    return await treeOf(this).find(query).sort('path');
  };
}

/**
 * Creates a getChildren instance method.
 * Returns direct children sorted by order.
 */
function createAssetGetChildrenMethod() {
  return async function() {
    return await treeOf(this).find({
      parents: this._id,
      deletedAt: null
    }).sort('order name');
  };
}

/**
 * Creates a buildTree static method.
 * Two-pass algorithm: create node map, then connect parent-child relationships.
 * @param {Object} options - Optional filters (e.g., { assetType: typeId })
 */
function createAssetBuildTreeStatic() {
  return async function(options = {}) {
    const query = { deletedAt: null };

    // Apply optional filters
    if (options.assetType) {
      query.assetType = options.assetType;
    }
    if (options.purdueLevel !== undefined) {
      query.purdueLevel = options.purdueLevel;
    }

    const assets = await this.find(query)
      .populate('assetType', 'name key icon color category defaultPurdueLevel allowedChildTypes')
      .sort('depth order name')
      .lean();

    const nodeMap = new Map();
    const tree = [];

    // First pass: create all nodes with empty children array
    assets.forEach(asset => {
      nodeMap.set(asset._id.toString(), {
        ...asset,
        children: []
      });
    });

    // Second pass: connect each asset to its primary parent (parents[0])
    assets.forEach(asset => {
      const node = nodeMap.get(asset._id.toString());
      const primaryParentId = asset.parents?.[0];
      if (primaryParentId) {
        const parent = nodeMap.get(primaryParentId.toString());
        if (parent) {
          parent.children.push(node);
        }
      } else {
        // Root nodes go directly to tree array
        tree.push(node);
      }
    });

    // Third pass: clone full subtree under additional parents (parents[1..n])
    // Helper: recursively clone a node and its children with virtual IDs
    function cloneSubtree(node, prefix, isRoot) {
      const clone = {
        ...node,
        _virtualId: `${prefix}_${node._id.toString()}`,
        children: node.children.map(child => cloneSubtree(child, prefix, false))
      };
      if (isRoot) clone._isLinked = true;
      return clone;
    }

    assets.forEach(asset => {
      if (asset.parents && asset.parents.length > 1) {
        const originalNode = nodeMap.get(asset._id.toString());
        // Skip parents[0] (already connected in pass 2), clone for the rest
        asset.parents.slice(1).forEach(additionalParentId => {
          const parentNode = nodeMap.get(additionalParentId.toString());
          if (parentNode) {
            parentNode.children.push(cloneSubtree(originalNode, additionalParentId.toString(), true));
          }
        });
      }
    });

    return tree;
  };
}

/**
 * Updates path, ancestors, and depth for all descendants of an asset.
 * Used after moving an asset to a new parent.
 * @param {Object} asset - The asset that was moved (after save)
 */
async function updateDescendantPaths(asset) {
  // The whole tree: a line's own model reads lines only, and what is under a line is not one
  const Asset = treeOf(asset);
  const descendants = await Asset.find({
    ancestors: asset._id,
    deletedAt: null
  }).sort('depth');

  for (const descendant of descendants) {
    // Recompute by finding the primary parent (parents[0])
    const parent = await Asset.findById(descendant.parents?.[0]);
    if (parent) {
      descendant.path = `${parent.path}.${descendant.key}`;
      descendant.ancestors = [...parent.ancestors, parent._id];
      descendant.depth = parent.depth + 1;
      await descendant.save({ validateBeforeSave: false });
    }
  }
}

module.exports = {
  sharedAssetFields,
  createAssetPreSaveHook,
  createAssetGetDescendantsMethod,
  createAssetGetChildrenMethod,
  createAssetBuildTreeStatic,
  updateDescendantPaths
};
