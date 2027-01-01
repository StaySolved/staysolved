// server/models/DiagnosticTree.js
const mongoose = require('mongoose');

// Embedded schema for individual decision nodes
const nodeSchema = new mongoose.Schema({
  nodeId: {
    type: String,
    required: true
  },
  parentId: {
    type: String,
    default: null
  },
  nodeType: {
    type: String,
    required: true,
    enum: ['question', 'check', 'action', 'root_cause', 'info']
  },
  label: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  options: [{
    label: { type: String, required: true, trim: true },
    targetNodeId: { type: String, default: '' }
  }],
  notes: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  order: {
    type: Number,
    default: 0
  }
}, { _id: false });

const diagnosticTreeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  key: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    match: /^[a-z0-9_]+$/,
    minlength: 2,
    maxlength: 100
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  triggerKeywords: [{
    type: String,
    trim: true,
    lowercase: true
  }],
  linkedLines: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line'
  }],
  // The problems it is for: offered on an issue of one of them (beside its lines and keywords)
  problems: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Problem'
  }],
  // A draft made from a problem's past fixes (services/diagnosisService.js): it is not
  // offered on an issue until someone who manages trees has read it and says it is ready
  draft: { type: Boolean, default: false },
  draftedFrom: {
    problem: { type: mongoose.Schema.Types.ObjectId, ref: 'Problem' },
    line: { type: mongoose.Schema.Types.ObjectId, ref: 'Line' },
    fixes: { type: Number },
    at: { type: Date }
  },
  nodes: [nodeSchema],
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes
diagnosticTreeSchema.index({ triggerKeywords: 1 });
diagnosticTreeSchema.index({ linkedLines: 1 });
diagnosticTreeSchema.index({ problems: 1 });

/**
 * Convert flat nodes array into nested tree structure for client rendering.
 * Returns an array of root nodes, each with a `children` array.
 */
diagnosticTreeSchema.statics.buildTree = function(nodes) {
  if (!nodes || nodes.length === 0) return [];

  const nodeMap = {};
  const roots = [];

  // First pass: index all nodes by nodeId
  nodes.forEach(node => {
    nodeMap[node.nodeId] = { ...node, children: [] };
  });

  // Second pass: link children to parents
  nodes.forEach(node => {
    const current = nodeMap[node.nodeId];
    if (node.parentId && nodeMap[node.parentId]) {
      nodeMap[node.parentId].children.push(current);
    } else {
      roots.push(current);
    }
  });

  // Sort children by order at each level
  const sortChildren = (nodeList) => {
    nodeList.sort((a, b) => (a.order || 0) - (b.order || 0));
    nodeList.forEach(n => {
      if (n.children.length > 0) sortChildren(n.children);
    });
  };
  sortChildren(roots);

  return roots;
};

/**
 * Render the tree as indented text for AI prompt injection.
 * Used by aiService.formatDiagnosticTrees().
 */
diagnosticTreeSchema.statics.toFormattedText = function(tree) {
  const nodes = tree.nodes || [];
  if (nodes.length === 0) return '';

  const nested = this.buildTree(nodes.map(n => (typeof n.toObject === 'function' ? n.toObject() : n)));

  const TYPE_PREFIX = {
    question: 'Q',
    check: 'CHECK',
    action: 'ACTION',
    root_cause: 'ROOT CAUSE',
    info: 'INFO'
  };

  const renderNode = (node, depth = 0) => {
    const indent = '  '.repeat(depth);
    const prefix = TYPE_PREFIX[node.nodeType] || node.nodeType.toUpperCase();
    let text = `${indent}${prefix}: ${node.label}\n`;

    if (node.notes) {
      text += `${indent}  [Note: ${node.notes}]\n`;
    }

    // Render options (branching paths)
    if (node.options && node.options.length > 0) {
      node.options.forEach(opt => {
        text += `${indent}  → ${opt.label}:\n`;
        // If this option points to a child node, that child will be rendered
        // in the children pass below
      });
    }

    // Render children
    if (node.children && node.children.length > 0) {
      node.children.forEach(child => {
        text += renderNode(child, depth + 1);
      });
    }

    return text;
  };

  let output = `DIAGNOSTIC TREE: "${tree.name}"\n`;
  if (tree.description) {
    output += `  Description: ${tree.description}\n`;
  }
  nested.forEach(root => {
    output += renderNode(root, 1);
  });

  return output;
};

// Pre-save: update timestamps
diagnosticTreeSchema.pre('save', function() {
  this.updatedAt = new Date();
});

const DiagnosticTree = mongoose.model('DiagnosticTree', diagnosticTreeSchema);

module.exports = DiagnosticTree;
