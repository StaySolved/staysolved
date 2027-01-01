// models/MerlinMessage.js - Individual message in a Merlin conversation

const mongoose = require('mongoose');

const AgentInvokedSchema = new mongoose.Schema({
  agentId: String,
  model: String,
  tokens: Number,
  durationMs: Number,
  summary: String
}, { _id: false });

const MerlinMessageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MerlinConversation',
    required: true
  },
  role: {
    type: String,
    enum: ['user', 'assistant', 'system'],
    required: true
  },
  content: {
    type: String,
    required: true
  },
  agentMetadata: {
    orchestratorDecision: String,
    agentsInvoked: [AgentInvokedSchema],
    totalTokens: Number,
    totalCost: Number
  },
  toolResults: [{
    toolName: String,
    args: mongoose.Schema.Types.Mixed,
    summary: String,
    type: { type: String }
  }],
  proposals: [mongoose.Schema.Types.Mixed],
  isSummarized: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Index for efficient message retrieval within a conversation
MerlinMessageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('MerlinMessage', MerlinMessageSchema);
