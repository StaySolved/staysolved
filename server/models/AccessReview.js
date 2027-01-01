// server/models/AccessReview.js
// Periodic access review tracking with electronic signature support.
// Auditors require evidence that user access is reviewed regularly.

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { ACCESS_REVIEW_STATUS, ACCESS_REVIEW_DECISION } = require('../constants/statusEnums');

const AccessReviewSchema = new mongoose.Schema({
  // Review period identifier (e.g., "Q1 2026", "2026 Annual")
  reviewPeriod: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },

  // Status of this individual review
  status: {
    type: String,
    enum: ACCESS_REVIEW_STATUS.values,
    default: ACCESS_REVIEW_STATUS.PENDING,
    index: true
  },

  // What is reviewed: a person (a display account and someone with no sign-in among them), a
  // token that reads the plant's records as a person (the connector, the numbers out, a wall
  // display's link), or a registered tablet (services/accessReviewService.js)
  subject: {
    kind: { type: String, enum: ['person', 'token', 'tablet'], default: 'person' },
    item: { type: mongoose.Schema.Types.ObjectId, required: true }
  },
  // The person, where it is one
  reviewedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  // What the review names: the person's name, or the token's or tablet's
  reviewedUserName: {
    type: String,
    required: true,
    trim: true
  },

  // Snapshot of user's access at review time (denormalized for immutability)
  accessSnapshot: {
    primaryRole: {
      name: String,
      key: String
    },
    additionalRoles: [{
      _id: false,
      name: String,
      key: String
    }],
    permissionCount: Number,
    twoFactorEnabled: Boolean,
    lastLoginAt: Date,
    accountCreated: Date,
    // A person on record who cannot sign in, and a wall display's account
    noSignIn: Boolean,
    displayAccount: Boolean,
    // A token: its kind, the person it acts as, when it was last used
    tokenKind: String,
    actsAs: String,
    lastUsedAt: Date,
    // A tablet: where it stands, when it was last seen
    place: String,
    lastSeenAt: Date
  },

  // Reviewer decision
  decision: {
    type: String,
    enum: ACCESS_REVIEW_DECISION.values,
    default: ACCESS_REVIEW_DECISION.PENDING
  },
  reviewerNotes: {
    type: String,
    trim: true,
    maxlength: 500
  },

  // Who performed the review
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  reviewedByName: {
    type: String,
    trim: true,
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  },

  // Electronic signature (a reviewer signs each access decision)
  signature: {
    signedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    signedByName: String,
    signedAt: Date,
    twoFactorVerified: Boolean
  },

  // Revocation tracking (populated when decision=revoke and sign-off completes)
  revocationExecutedAt: {
    type: Date,
    default: null
  },
  revocationDetails: {
    rolesRemoved: [{
      _id: false,
      name: String,
      key: String
    }],
    permissionCountRemoved: Number,
    executedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },

  // Due date for this review
  dueDate: {
    type: Date,
    required: true,
    index: true
  }
}, {
  timestamps: true
});

AccessReviewSchema.plugin(softDeletePlugin);

// One review of each thing per period
AccessReviewSchema.index(
  { reviewPeriod: 1, 'subject.kind': 1, 'subject.item': 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
AccessReviewSchema.index({ reviewedUser: 1, createdAt: -1 });

module.exports = mongoose.model('AccessReview', AccessReviewSchema);
