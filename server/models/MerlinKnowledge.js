// server/models/MerlinKnowledge.js
// What a plant wrote for Merlin to know: short texts an administrator edits in the app, each
// for the roles it names. Unlike AssetDocuments (cut into chunks and searched), an entry is
// meant to be read in full: they go with every question (config/promptTemplates.js).
//
// The model is called 'PulseKnowledge' and its collection 'pulseknowledges', not after
// this file: renaming it would need a migration.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');

// Prevent model recompilation in development (hot-reload)
if (mongoose.models.PulseKnowledge) {
  module.exports = mongoose.models.PulseKnowledge;
  return;
}

const MerlinKnowledgeSchema = new mongoose.Schema({
  key: {
    type: String,
    required: [true, 'Knowledge entry key is required'],
    trim: true,
    lowercase: true,
    match: [/^[a-z0-9_]+$/, 'Key can only contain lowercase letters, numbers, and underscores'],
    minlength: [2, 'Key must be at least 2 characters long'],
    maxlength: [50, 'Key cannot exceed 50 characters']
  },
  title: {
    type: String,
    required: [true, 'Title is required'],
    trim: true,
    minlength: [1, 'Title must be at least 1 character long'],
    maxlength: [100, 'Title cannot exceed 100 characters']
  },
  content: {
    type: String,
    required: [true, 'Content is required'],
    maxlength: [10000, 'Content cannot exceed 10000 characters']
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    enum: {
      values: ['operations', 'organization', 'diagnostics', 'guidelines'],
      message: '{VALUE} is not a valid category'
    }
  },
  // Role keys that receive this entry. Empty array = all roles.
  includeFor: [{
    type: String,
    trim: true
  }],
  order: {
    type: Number,
    default: 0
  },
  lastEditedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Apply soft delete plugin (adds deletedAt field + query filters)
// An entry can also be switched off (the eye button): Merlin no longer reads it, and it
// stays in the settings list where it can be switched on again.
MerlinKnowledgeSchema.plugin(softDeletePlugin, { switchOff: true });

// Indexes
MerlinKnowledgeSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
MerlinKnowledgeSchema.index({ deletedAt: 1, order: 1 });
MerlinKnowledgeSchema.index({ category: 1 });

// Update updatedAt on save
MerlinKnowledgeSchema.pre('save', function() {
  this.updatedAt = new Date();
});

module.exports = mongoose.model('PulseKnowledge', MerlinKnowledgeSchema);
