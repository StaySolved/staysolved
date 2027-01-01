// models/MerlinUsage.js - Token usage and cost tracking for Merlin AI

const mongoose = require('mongoose');

const MerlinUsageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MerlinConversation'
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  agentId: {
    type: String  // 'orchestrator', 'data_agent', 'analysis_agent', etc.
  },
  model: {
    type: String,
    required: true
  },
  provider: {
    type: String,
    enum: ['openai', 'anthropic', 'google', 'local'],
    required: true
  },
  purpose: {
    type: String,
    enum: ['chat', 'analysis', 'summarization', 'embedding', 'routing', 'resolution', 'document_processing'],
    default: 'chat'
  },
  promptTokens: {
    type: Number,
    default: 0
  },
  completionTokens: {
    type: Number,
    default: 0
  },
  totalTokens: {
    type: Number,
    default: 0
  },
  estimatedCost: {
    type: Number,
    default: 0  // USD
  },
  durationMs: {
    type: Number
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

// Indexes for aggregation queries
MerlinUsageSchema.index({ timestamp: -1 });
MerlinUsageSchema.index({ userId: 1, timestamp: -1 });
MerlinUsageSchema.index({ conversationId: 1 });
MerlinUsageSchema.index({ model: 1, timestamp: -1 });

module.exports = mongoose.model('MerlinUsage', MerlinUsageSchema);
