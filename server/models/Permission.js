// models/Permission.js
// A permission as the database holds it. The app's own permissions are declared by their
// modules (modules/<key>.js) and written here as the server starts (services/setupService.js).
const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { PERMISSION_GROUPS } = require('../modules');

const PermissionSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  key: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  // The group the role form lists it under
  category: {
    type: String,
    required: true,
    enum: PERMISSION_GROUPS
  },
  // The module it belongs to: the role form offers it while that module is on
  module: {
    type: String,
    default: 'core'
  },
  // The version that brought it to a plant that was already running. A new permission is
  // given to no role, so the role page says which ones nobody holds yet. Null on a
  // permission the install began with.
  addedInVersion: {
    type: String,
    default: null
  },
  isSystem: {
    type: Boolean,
    default: false // System permissions cannot be deleted
  }
}, {
  timestamps: true
});

// Apply soft delete plugin (adds deletedAt field + query filters)
PermissionSchema.plugin(softDeletePlugin);

// Indexes
PermissionSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
PermissionSchema.index({ category: 1 });
PermissionSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

module.exports = mongoose.model('Permission', PermissionSchema);
