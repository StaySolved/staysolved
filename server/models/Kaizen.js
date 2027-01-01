// server/models/Kaizen.js

const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('./plugins/softDeletePlugin');
const { KAIZEN_STATUS, VOTE_TYPE } = require('../constants/statusEnums');

const kaizenSchema = new Schema({
  title: {
    type: String,
    required: [true, 'Title is required'],
    maxlength: [100, 'Title cannot exceed 100 characters'],
    trim: true,
  },
  description: {
    type: String,
    required: [true, 'Description is required'],
    maxlength: [1000, 'Description cannot exceed 1000 characters'],
    trim: true,
  },
  impactArea: {
    type: String,
    // The key of one of the plant's impact areas (the list "kaizen_impact_areas", config/lists.js)
    required: [true, 'Impact area is required'],
  },
  expectedOutcome: {
    type: String,
    maxlength: [500, 'Expected outcome cannot exceed 500 characters'],
    trim: true,
  },
  priorityLevel: {
    type: String,
    enum: ['high', 'medium', 'low'],
    default: 'medium',
  },
  votes: {
    like: { type: Number, default: 0 },
    love: { type: Number, default: 0 },
    dislike: { type: Number, default: 0 }
  },
  voters: [{
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    voteType: {
      type: String,
      enum: VOTE_TYPE.values,
      required: true
    },
    votedAt: {
      type: Date,
      default: Date.now
    }
  }],
  totalScore: {
    type: Number,
    default: 0,
  },
  submittedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User ID is required'],
  },
  status: {
    type: String,
    enum: KAIZEN_STATUS.values,
    default: KAIZEN_STATUS.PENDING
  },
  approvedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: Date,
  // Putting it in place is an action hung on the idea (models/Action.js): whose it is, by
  // when, and when it was done. Made as the work starts; done when the idea is marked done.
  action: { type: Schema.Types.ObjectId, ref: 'Action' },
  // What it saved, once it is done: in words, and an amount with its unit where it is known
  // ("40 hours a year", "$1,200 a year"); the kaizen numbers add the amounts up by unit
  saved: {
    what: { type: String, trim: true, maxlength: 300 },
    amount: { type: Number, min: 0, default: null },
    unit: { type: String, trim: true, maxlength: 40, default: '' },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date }
  }
}, {
  timestamps: true
});

// ============= INDEXES =============
// Optimize query performance for common operations
kaizenSchema.index({ submittedBy: 1 });           // Filter by submitter
kaizenSchema.index({ status: 1 });                // Filter by status
kaizenSchema.index({ impactArea: 1 });            // Filter by impact area
kaizenSchema.index({ totalScore: -1 });           // Sort by score (descending)
kaizenSchema.index({ createdAt: -1 });            // Sort by date (newest first)
kaizenSchema.index({ status: 1, createdAt: -1 }); // Combined filter + sort

// ============= PRE-SAVE HOOK =============
// Calculate total score before saving
kaizenSchema.pre('save', function() {
  this.totalScore = this.votes.like + (this.votes.love * 2) - this.votes.dislike;
});

kaizenSchema.plugin(softDelete);

module.exports = mongoose.model('Kaizen', kaizenSchema);