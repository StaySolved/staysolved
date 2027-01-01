// models/Role.js

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { STARTER_ROLES } = require('../modules/starterRoles');

const RoleSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  key: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  duties: {
    type: String,
    trim: true,
    default: ''
  },
  permissions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Permission'
  }],
  // Role-based hierarchy: which role does this role report to?
  reportsTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
    default: null
  },
  isSystem: {
    type: Boolean,
    default: false
  },
  // The starter role it was made from (modules/starterRoles.js), if any. When a module is
  // switched on, its permissions are offered to the roles made from the starters it names.
  starter: {
    type: String,
    enum: [...Object.keys(STARTER_ROLES), null],
    default: null
  },
  // The page people with this role land on when they sign in (a path a module declares,
  // such as "/checks"). None: the board, or the first page they may open.
  startPage: {
    type: String,
    trim: true,
    maxlength: 100,
    default: ''
  },
  // Roles that require two-factor authentication
  requiresTwoFactor: {
    type: Boolean,
    default: false
  },

}, {
  timestamps: true
});

// Apply soft delete plugin (adds deletedAt field + query filters)
RoleSchema.plugin(softDeletePlugin);

// Indexes
RoleSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
RoleSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
RoleSchema.index({ reportsTo: 1 });

/**
 * Get the approval chain for this role (all roles up the hierarchy)
 * @returns {Array} Array of role objects from immediate supervisor to top
 */
RoleSchema.methods.getApprovalChain = async function() {
  const chain = [];
  let currentRole = this;
  const visited = new Set(); // Prevent infinite loops

  while (currentRole.reportsTo && !visited.has(currentRole._id.toString())) {
    visited.add(currentRole._id.toString());
    const supervisorRole = await mongoose.model('Role').findById(currentRole.reportsTo);
    if (supervisorRole && !supervisorRole.deletedAt) {
      chain.push(supervisorRole);
      currentRole = supervisorRole;
    } else {
      break;
    }
  }

  return chain;
};

module.exports = mongoose.model('Role', RoleSchema);
