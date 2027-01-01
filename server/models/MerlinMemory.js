// server/models/MerlinMemory.js
// Episodic Memory
//
// Stores notable events, patterns, learnings, and observations that Merlin
// accumulates over time through conversations. These are NOT conversation logs —
// they are distilled insights, like what a veteran remembers from years on the floor.
//
// Each memory has a semantic embedding for similarity-based recall.
// Memories can be recalled by the CognitiveAgent when relevant to a conversation.
//
// Examples:
// - "Line 2 has had 3 wrapper misfeeds this month, all after a die change"
// - "Nora (technician) usually works on Line 2 and is very experienced with wrapper issues"
// - "The last time the oven temperature ran low on Line 3, the cookies came out underbaked for the rest of the shift"
// - "Switching to a new pallet of film rolls caused film breaks on Line 1 for 2 shifts"

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');

// Prevent model recompilation in development (hot-reload)
if (mongoose.models.MerlinMemory) {
  module.exports = mongoose.models.MerlinMemory;
  return;
}

const MerlinMemorySchema = new mongoose.Schema({
  // What type of memory this is
  type: {
    type: String,
    required: true,
    enum: {
      values: ['event', 'pattern', 'learning', 'observation'],
      message: '{VALUE} is not a valid memory type'
    },
    index: true
  },

  // The memory content — what Merlin "remembers"
  content: {
    type: String,
    required: [true, 'Memory content is required'],
    maxlength: [2000, 'Memory content cannot exceed 2000 characters']
  },

  // Short summary for display/indexing
  summary: {
    type: String,
    maxlength: [200, 'Summary cannot exceed 200 characters']
  },

  // Context: what was this memory about?
  context: {
    // Line(s) involved
    lines: [{
      type: String,
      trim: true
    }],
    // Tooling(s) involved
    toolings: [{
      type: String,
      trim: true
    }],
    // Topic category
    topic: {
      type: String,
      enum: ['troubleshooting', 'quality', 'changeover', 'maintenance', 'safety',
             'production', 'material', 'personnel', 'process', 'equipment', 'general'],
      default: 'general'
    },
    // Related issue IDs (if memory came from issue analysis)
    relatedIssues: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Issue'
    }],
    // The conversation that triggered this memory
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MerlinConversation'
    }
  },

  // Who/what created this memory
  source: {
    type: String,
    enum: ['cognitive_agent', 'pattern_detection', 'user_feedback', 'system'],
    default: 'cognitive_agent'
  },

  // Importance (1-5): affects recall priority and decay rate
  importance: {
    type: Number,
    default: 3,
    min: 1,
    max: 5
  },

  // How many times this memory has been recalled
  accessCount: {
    type: Number,
    default: 0
  },

  // When this memory was last recalled (for decay calculation)
  lastAccessedAt: {
    type: Date,
    default: null
  },

  // Semantic embedding for similarity-based recall (1536 dims, text-embedding-3-small)
  embedding: {
    type: [Number],
    select: false  // Don't load embeddings in normal queries
  },

  // Soft expiry — memories can age out
  expiresAt: {
    type: Date,
    default: null  // null = never expires
  }
}, {
  timestamps: true  // createdAt, updatedAt
});

// Apply soft delete plugin
MerlinMemorySchema.plugin(softDeletePlugin);

// Indexes for efficient querying
MerlinMemorySchema.index({ type: 1, deletedAt: 1 });
MerlinMemorySchema.index({ 'context.lines': 1, deletedAt: 1 });
MerlinMemorySchema.index({ 'context.topic': 1, deletedAt: 1 });
MerlinMemorySchema.index({ importance: -1, lastAccessedAt: -1 });
MerlinMemorySchema.index({ createdAt: -1 });
MerlinMemorySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL index

// NOTE: A MongoDB Atlas Vector Search index named 'memory_vector_index' must be
// created on this collection for semantic recall to work. Configuration:
// {
//   "fields": [{
//     "type": "vector",
//     "path": "embedding",
//     "numDimensions": 1536,
//     "similarity": "cosine"
//   }, {
//     "type": "filter",
//     "path": "deletedAt"
//   }, {
//     "type": "filter",
//     "path": "context.lines"
//   }, {
//     "type": "filter",
//     "path": "context.topic"
//   }]
// }

/**
 * Record an access (recall) of this memory.
 * Updates accessCount and lastAccessedAt.
 */
MerlinMemorySchema.methods.recordAccess = function () {
  this.accessCount += 1;
  this.lastAccessedAt = new Date();
  return this.save();
};

/**
 * Compute a relevance score combining vector similarity and importance/recency.
 * @param {number} vectorScore - Cosine similarity from vector search (0-1)
 * @returns {number} Weighted relevance score (0-1)
 */
MerlinMemorySchema.methods.computeRelevance = function (vectorScore) {
  // 60% semantic similarity, 20% importance, 20% recency
  const importanceScore = this.importance / 5;

  const daysSinceCreation = (Date.now() - this.createdAt.getTime()) / (1000 * 60 * 60 * 24);
  const recencyScore = Math.max(0, 1 - (daysSinceCreation / 90)); // Decays over 90 days

  return (vectorScore * 0.6) + (importanceScore * 0.2) + (recencyScore * 0.2);
};

module.exports = mongoose.model('MerlinMemory', MerlinMemorySchema);
