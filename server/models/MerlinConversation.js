// models/MerlinConversation.js - Conversation session for Merlin AI chat

const mongoose = require('mongoose');
const { MERLIN_CONVERSATION_STATUS } = require('../constants/statusEnums');

const ActiveTopicSchema = new mongoose.Schema({
  topic: { type: String, required: true },
  status: {
    type: String,
    enum: ['investigating', 'resolved', 'monitoring'],
    default: 'investigating'
  },
  firstMentioned: { type: Date, default: Date.now },
  lastUpdated: { type: Date, default: Date.now },
  relatedIssueIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Issue' }]
}, { _id: false });

const MerlinConversationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    default: 'New Conversation'
  },
  status: {
    type: String,
    enum: MERLIN_CONVERSATION_STATUS.values,
    default: MERLIN_CONVERSATION_STATUS.ACTIVE
  },
  runningSummary: {
    type: String,
    default: ''
  },
  activeTopics: [ActiveTopicSchema],
  focusedLines: [String],
  messageCount: {
    type: Number,
    default: 0
  },
  lastMessageAt: {
    type: Date,
    default: Date.now
  },
  totalTokens: {
    type: Number,
    default: 0
  },
  totalCost: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Indexes for efficient querying
MerlinConversationSchema.index({ userId: 1, status: 1, updatedAt: -1 });
MerlinConversationSchema.index({ userId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('MerlinConversation', MerlinConversationSchema);
